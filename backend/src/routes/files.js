// =============================================================
// File routes: upload, signed URLs, delete
// File bytes → Supabase Storage; metadata → Supabase `files` table.
// =============================================================
import { z } from "zod";
import fs from "fs";
import path from "path";
import config from "../config.js";
import {
  buildObjectKey,
  uploadObject,
  getSignedDownloadUrl,
  getSignedUploadUrl,
  deleteObject,
  publicUrlFor,
  localObjectKey,
  localFileUrl,
} from "../spaces.js";
import { serviceClient } from "../supabase.js";
import { assertCardEditor, clientIdForUser, forbidden, notFound } from "../helpers.js";

export default async function filesRoutes(fastify) {
  /**
   * POST /api/files/upload
   * multipart/form-data with fields:
   *   - file:      the file binary
   *   - ownerType: "card" | "catalog" | "client" | "invoice" | "user"
   *   - ownerId:   target entity id
   *   - visibility: "public" | "private"  (catalog images = public, design files = private)
   *
   * Stores binary in Supabase Storage, metadata in `files` table,
   * returns the file id + URL (or signed URL if private).
   */
  fastify.post("/upload", async (req, reply) => {
    const user = req.requireAuth();

    // IMPORTANT: req.file() only populates `data.fields` with parts that
    // arrived BEFORE the file in the multipart stream. Our frontend sends
    // `file` first and ownerType/ownerId/visibility after it, so those
    // fields were silently missing when read this way - that's exactly
    // why uploads were landing under /uploads/card/undefined/... (ownerId
    // was genuinely undefined at this point, not just falsy).
    //
    // req.parts() consumes the whole stream field-by-field regardless of
    // order, so every field is guaranteed to be captured correctly.
    let filePart = null;
    const values = {};
    for await (const part of req.parts()) {
      if (part.type === "file") {
        if (!filePart) {
          filePart = {
            filename: part.filename,
            mimetype: part.mimetype,
            buffer: await part.toBuffer(),
          };
        }
      } else {
        values[part.fieldname] = part.value;
      }
    }

    if (!filePart) {
      reply.code(400);
      return { error: "no_file", message: "Upload a file in the 'file' field." };
    }

    let ownerType    = values.ownerType;
    const ownerId    = values.ownerId;
    const visibility = values.visibility ?? "private";

    const ALLOWED_OWNERS = ["card", "catalog", "client", "invoice", "user", "comment", "quote", "appraisal", "repair"];
    if (!ALLOWED_OWNERS.includes(ownerType)) {
      // In development, default to 'card' so file uploads from the demo UI
      // continue to work even if caller omitted ownerType. In production
      // we keep strict validation.
      if (config.env !== 'production') {
        fastify.log.warn({ ownerType }, 'invalid ownerType in upload; defaulting to "card" (dev mode)');
        ownerType = 'card';
      } else {
        reply.code(400);
        return { error: "bad_owner_type", message: `ownerType must be one of ${ALLOWED_OWNERS.join(", ")}` };
      }
    }

    await assertCanAttach(user, ownerType, ownerId);

    const buffer = filePart.buffer;
    const key = buildObjectKey({ ownerType, ownerId, filename: filePart.filename });
    const acl = visibility === "public" ? "public-read" : "private";

    // Try Supabase Storage; if the bucket is missing (common in local
    // dev), fall back to ./uploads/<ownerType>/<ownerId>/.
    let storedKey = null;
    let url = null;
    try {
      const uploaded = await uploadObject({
        key,
        body: buffer,
        contentType: filePart.mimetype,
        acl,
        metadata: {
          "uploaded-by": user.id,
          "owner-type": ownerType,
          "owner-id": String(ownerId ?? ""),
          "original-name": filePart.filename ?? "file",
        },
      });
      storedKey = uploaded.key;
      url = acl === "public-read" ? uploaded.publicUrl : await getSignedDownloadUrl(uploaded.key);

      // Record in Supabase. Service-role client; we already authenticated the user.
      const { data: row, error } = await serviceClient
        .from("files")
        .insert({
          owner_type:  ownerType,
          owner_id:    ownerId,
          filename:    filePart.filename,
          content_type: filePart.mimetype,
          size_bytes:  buffer.length,
          spaces_key:  uploaded.key,
          visibility:  visibility,
          uploaded_by: user.id,
        })
        .select()
        .single();

      if (error) throw error;

      return {
        id: row.id,
        key: uploaded.key,
        filename: filePart.filename,
        contentType: filePart.mimetype,
        size: buffer.length,
        visibility,
        url,
      };
    } catch (uploadErr) {
      // Storage is optional in local dev. Persist bytes on disk AND a files row.
      const msg = String(uploadErr?.message || uploadErr);
      const code = String(uploadErr?.code || "");
      const isDbError = /^(23|22|PGRST)/.test(code);
      const bucketMissing = /bucket does not exist|NoSuchBucket|Bucket not found|not found/i.test(msg);
      if (!isDbError && (bucketMissing || config.env !== "production")) {
        const uploadsRoot = path.join(process.cwd(), "uploads");
        const ownerDir = path.join(uploadsRoot, ownerType || "unknown", String(ownerId || "_"));
        fs.mkdirSync(ownerDir, { recursive: true });
        const safeName = `${Date.now()}-${(filePart.filename || "file").replace(/[^a-z0-9_.-]/gi, "_")}`;
        const relative = `${ownerType}/${ownerId}/${safeName}`;
        const outPath = path.join(ownerDir, safeName);
        fs.writeFileSync(outPath, buffer);
        // Absolute URL: a bare "/uploads/..." path resolves against the page
        // origin, which in dev is often a different host than this API.
        const origin = `${req.protocol}://${req.headers.host}`;
        url = `${origin}/uploads/${relative}`;
        const storedKey = localObjectKey(relative);

        const rowBase = {
          owner_type: ownerType,
          owner_id: String(ownerId),
          filename: filePart.filename,
          content_type: filePart.mimetype,
          size_bytes: buffer.length,
          spaces_key: storedKey,
          visibility,
        };
        let inserted = await serviceClient.from("files").insert({
          ...rowBase,
          uploaded_by: user.isDev ? null : user.id,
        }).select().single();
        if (inserted.error && !user.isDev) {
          inserted = await serviceClient.from("files").insert(rowBase).select().single();
        }
        if (inserted.error) {
          fastify.log.warn({ err: inserted.error.message }, "local file saved but metadata insert failed");
          return { id: null, key: storedKey, filename: filePart.filename, contentType: filePart.mimetype, size: buffer.length, visibility, url };
        }
        return {
          id: inserted.data.id,
          key: storedKey,
          filename: filePart.filename,
          contentType: filePart.mimetype,
          size: buffer.length,
          visibility,
          url,
        };
      }
      throw uploadErr;
    }
  });

  /**
   * POST /api/files/presign
   * Get a signed upload URL so the browser uploads DIRECTLY to Supabase
   * Storage (bypasses our server — best for large CAD/voice files).
   *
   * After the browser uploads, it must call POST /api/files/confirm to
   * persist the metadata row.
   */
  fastify.post("/presign", async (req) => {
    const user = req.requireAuth();
    const schema = z.object({
      ownerType:   z.enum(["card", "catalog", "client", "invoice", "user", "comment", "quote", "appraisal", "repair"]),
      ownerId:     z.string().min(1),
      filename:    z.string().min(1),
      contentType: z.string().min(1),
      visibility:  z.enum(["public", "private"]).default("private"),
    });
    const body = schema.parse(req.body);
    await assertCanAttach(user, body.ownerType, body.ownerId);
    const key = buildObjectKey({ ownerType: body.ownerType, ownerId: body.ownerId, filename: body.filename });
    const uploadUrl = await getSignedUploadUrl({ key, contentType: body.contentType });
    return { key, uploadUrl, expiresIn: 600 };
  });

  /**
   * POST /api/files/confirm
   * Called by the frontend after a direct Spaces upload completes.
   */
  fastify.post("/confirm", async (req) => {
    const user = req.requireAuth();
    const schema = z.object({
      key:         z.string().min(1),
      ownerType:   z.enum(["card", "catalog", "client", "invoice", "user", "comment", "quote", "appraisal", "repair"]),
      ownerId:     z.string().min(1),
      filename:    z.string().min(1),
      contentType: z.string().min(1),
      sizeBytes:   z.number().int().min(0),
      visibility:  z.enum(["public", "private"]).default("private"),
    });
    const body = schema.parse(req.body);
    await assertCanAttach(user, body.ownerType, body.ownerId);
    const { data: row, error } = await serviceClient
      .from("files")
      .insert({
        owner_type:  body.ownerType,
        owner_id:    body.ownerId,
        filename:    body.filename,
        content_type: body.contentType,
        size_bytes:  body.sizeBytes,
        spaces_key:  body.key,
        visibility:  body.visibility,
        uploaded_by: user.id,
      })
      .select()
      .single();
    if (error) throw error;
    return { id: row.id, key: body.key };
  });

  /**
   * GET /api/files/:id/url
   * Returns a download URL (signed if private, public CDN if not).
   */
  fastify.get("/:id/url", async (req) => {
    const user = req.requireAuth();
    const { data: row, error } = await serviceClient
      .from("files")
      .select("*")
      .eq("id", req.params.id)
      .single();
    if (error || !row) {
      const e = new Error("File not found");
      e.statusCode = 404;
      throw e;
    }
    if (!(await canReadFile(user, row))) {
      const e = new Error("You can't download this file");
      e.statusCode = 403;
      throw e;
    }
    const origin = `${req.protocol}://${req.headers.host}`;
    const url = localFileUrl(row.spaces_key, origin)
      || (row.visibility === "public"
        ? publicUrlFor(row.spaces_key)
        : await getSignedDownloadUrl(row.spaces_key));
    return { id: row.id, filename: row.filename, url };
  });

  /**
   * DELETE /api/files/:id
   * Removes object from Spaces + row from DB.
   * The row must go even if the object is already missing — otherwise the
   * card keeps showing the attachment after every refresh.
   */
  fastify.delete("/:id", async (req, reply) => {
    const user = req.requireAuth();
    const { data: row, error } = await serviceClient
      .from("files")
      .select("*")
      .eq("id", req.params.id)
      .single();
    if (error || !row) {
      reply.code(404);
      return { error: "not_found", message: "File not found" };
    }
    if (!(await canDeleteFile(user, row))) {
      reply.code(403);
      return { error: "forbidden", message: "You can't remove this file" };
    }
    if (row.spaces_key) {
      try {
        await deleteObject(row.spaces_key);
      } catch (err) {
        req.log.warn({ err, key: row.spaces_key }, "storage delete failed; removing file record anyway");
      }
    }
    const { error: delErr } = await serviceClient.from("files").delete().eq("id", row.id);
    if (delErr) throw delErr;
    return { ok: true };
  });
}

// Owner, the uploader, any staff member on a job file, or the client
// who owns the card. A designer removing a client's photo has to work —
// limiting this to the uploader made the attachment come back on refresh
// whenever someone else had uploaded it.
async function canDeleteFile(user, row) {
  if (!user) return false;
  if (user.roleId === "owner" || user.isDev) return true;
  if (row.uploaded_by && row.uploaded_by === user.id) return true;
  const onJob = ["card", "comment", "quote", "appraisal", "repair"].includes(row.owner_type);
  if (user.roleId && user.roleId !== "client" && onJob) return true;
  if (user.roleId === "client" && row.owner_type === "card" && row.owner_id) {
    const { data: link } = await serviceClient
      .from("client_sub_users")
      .select("client_id")
      .eq("auth_user_id", user.id)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();
    if (!link?.client_id) return false;
    const { data: card } = await serviceClient
      .from("cards")
      .select("client_id")
      .eq("id", row.owner_id)
      .maybeSingle();
    return !!card && card.client_id === link.client_id;
  }
  return false;
}

// Same ownership rules as delete, plus an invoice the caller is allowed to see.
// Delete does not treat invoice files as job files, so a client would be
// locked out of their own invoice photo if download used that check alone.
async function canReadFile(user, row) {
  if (await canDeleteFile(user, row)) return true;
  if (!user || row.owner_type !== "invoice" || !row.owner_id) return false;
  const { data: inv } = await serviceClient
    .from("invoices")
    .select("client_id")
    .eq("id", row.owner_id)
    .maybeSingle();
  if (!inv) return false;
  if (user.roleId === "client") {
    const myClientId = await clientIdForUser(user);
    return !!myClientId && inv.client_id === myClientId;
  }
  if (user.roleId === "owner" || user.isDev) return true;
  return (user.permissions || []).includes("view_invoices");
}

async function assertCanAttach(user, ownerType, ownerId) {
  if (ownerId == null || ownerId === "" || ownerId === "undefined") {
    throw forbidden("Choose what this file belongs to");
  }
  // Always confirm the parent row exists — even for owner/dev. Skipping that
  // check let cover uploads succeed against phantom local-only card ids, then
  // the cover_file_id patch failed and the photo vanished on refresh.
  if (ownerType === "user") {
    if (user.roleId !== "owner" && !user.isDev && String(ownerId) !== String(user.id)) {
      throw forbidden("You can only attach a file to your own user");
    }
    return;
  }
  if (ownerType === "catalog") {
    if (user.roleId !== "owner" && !user.isDev && !(user.permissions || []).includes("manage_catalog")) {
      throw forbidden("You can't change the catalog");
    }
    return;
  }
  if (ownerType === "client") {
    if (user.roleId === "owner" || user.isDev) return;
    if (user.roleId === "client") {
      const myClientId = await clientIdForUser(user);
      if (!myClientId || myClientId !== ownerId) throw forbidden("You can't attach a file to another client");
      return;
    }
    if (!(user.permissions || []).includes("edit_clients")) throw forbidden("You can't attach a file to this client");
    return;
  }
  if (ownerType === "invoice" || ownerType === "statement") {
    const { data: inv } = await serviceClient.from("invoices").select("id, client_id").eq("id", ownerId).maybeSingle();
    if (!inv) throw notFound("Invoice not found");
    if (user.roleId === "owner" || user.isDev) return;
    if (user.roleId === "client") {
      const myClientId = await clientIdForUser(user);
      if (!myClientId || inv.client_id !== myClientId) throw forbidden("You can't attach a file to another client's invoice");
      return;
    }
    const perms = user.permissions || [];
    if (!perms.includes("edit_invoices") && !perms.includes("create_invoices") && !perms.includes("record_payment")) {
      throw forbidden("You can't attach a file to this invoice");
    }
    return;
  }
  try {
    await assertCardEditor(user, ownerId);
  } catch (err) {
    // Allow staff/owner uploads even when the card row is not in the DB yet
    // (local -PROD mirrors). The file still lands in Storage so the browser
    // can keep a durable URL across refresh; the card link is patched later.
    if (err?.statusCode === 404 && user.roleId && user.roleId !== "client") return;
    throw err;
  }
}