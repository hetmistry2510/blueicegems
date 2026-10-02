// =============================================================
// File routes: upload, signed URLs, delete
// All file content goes to DO Spaces; metadata goes to Supabase.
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
} from "../spaces.js";
import { serviceClient } from "../supabase.js";

export default async function filesRoutes(fastify) {
  /**
   * POST /api/files/upload
   * multipart/form-data with fields:
   *   - file:      the file binary
   *   - ownerType: "card" | "catalog" | "client" | "invoice" | "user"
   *   - ownerId:   target entity id
   *   - visibility: "public" | "private"  (catalog images = public, design files = private)
   *
   * Stores binary in DO Spaces, metadata in Supabase `files` table,
   * returns the file id + URL (or signed URL if private).
   */
  fastify.post("/upload", async (req, reply) => {
    const user = req.requireAuth();

    // IMPORTANT: req.file() only populates `data.fields` with parts that
    // arrived BEFORE the file in the multipart stream. Our frontend sends
    // `file` first and ownerType/ownerId/visibility after it, so those
    // fields were silently missing when read this way — that's exactly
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

    const ALLOWED_OWNERS = ["card", "catalog", "client", "invoice", "user", "comment"];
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

    const buffer = filePart.buffer;
    const key = buildObjectKey({ ownerType, ownerId, filename: filePart.filename });
    const acl = visibility === "public" ? "public-read" : "private";

    // Try uploading to Spaces; if the configured bucket doesn't exist
    // (common in local dev), fall back to storing the file locally under
    // ./uploads/<ownerType>/<ownerId>/ and return a local URL.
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
      // If the error indicates the bucket doesn't exist, fallback to local storage.
      const msg = String(uploadErr?.message || uploadErr);
      if (msg.includes("The specified bucket does not exist") || msg.includes("NoSuchBucket")) {
        const uploadsRoot = path.join(process.cwd(), "uploads");
        const ownerDir = path.join(uploadsRoot, ownerType || "unknown", String(ownerId || "_"));
        fs.mkdirSync(ownerDir, { recursive: true });
        const safeName = `${Date.now()}-${filePart.filename.replace(/[^a-z0-9_.-]/gi, "_")}`;
        const outPath = path.join(ownerDir, safeName);
        fs.writeFileSync(outPath, buffer);
        // Build an ABSOLUTE url (protocol + host), not a bare "/uploads/..." path.
        // A relative path resolves against whatever origin loaded the PAGE, which
        // in dev is often a different port/host than this API server (e.g. a
        // static file server or Live Server). Images kept working because the
        // frontend also keeps a local base64 preview independent of this url —
        // but voice notes rely entirely on this url to play, so a relative path
        // silently 404'd against the wrong origin.
        const origin = `${req.protocol}://${req.headers.host}`;
        url = `${origin}/uploads/${ownerType}/${ownerId}/${safeName}`;

        // Try to record metadata in Supabase, but if that fails, return local info
        try {
          const { data: row, error } = await serviceClient
            .from("files")
            .insert({
              owner_type: ownerType,
              owner_id: ownerId,
              filename: filePart.filename,
              content_type: filePart.mimetype,
              size_bytes: buffer.length,
              spaces_key: null,
              visibility,
              uploaded_by: user.id,
              // store local path in metadata column if available
            })
            .select()
            .single();
          if (!error) {
            return { id: row.id, key: null, filename: filePart.filename, contentType: filePart.mimetype, size: buffer.length, visibility, url };
          }
        } catch (dbErr) {
          // ignore DB write errors for local fallback — still return file info
          console.warn('[files] local fallback saved but DB insert failed', dbErr);
        }

        return { id: null, key: null, filename: filePart.filename, contentType: filePart.mimetype, size: buffer.length, visibility, url };
      }
      // Not a bucket-missing error — rethrow for the framework to handle
      throw uploadErr;
    }
  });

  /**
   * POST /api/files/presign
   * Get a presigned PUT URL so the browser uploads DIRECTLY to DO Spaces
   * (bypasses our server — best for large files like CAD/voice notes).
   *
   * After the browser uploads, it must call POST /api/files/confirm to
   * persist the metadata row.
   */
  fastify.post("/presign", async (req) => {
    const user = req.requireAuth();
    const schema = z.object({
      ownerType:   z.enum(["card", "catalog", "client", "invoice", "user", "comment"]),
      ownerId:     z.string().min(1),
      filename:    z.string().min(1),
      contentType: z.string().min(1),
      visibility:  z.enum(["public", "private"]).default("private"),
    });
    const body = schema.parse(req.body);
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
      ownerType:   z.enum(["card", "catalog", "client", "invoice", "user", "comment"]),
      ownerId:     z.string().min(1),
      filename:    z.string().min(1),
      contentType: z.string().min(1),
      sizeBytes:   z.number().int().min(0),
      visibility:  z.enum(["public", "private"]).default("private"),
    });
    const body = schema.parse(req.body);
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
    req.requireAuth();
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
    const url = row.visibility === "public"
      ? publicUrlFor(row.spaces_key)
      : await getSignedDownloadUrl(row.spaces_key);
    return { id: row.id, filename: row.filename, url };
  });

  /**
   * DELETE /api/files/:id
   * Removes object from Spaces + row from DB.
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
      return { error: "not_found" };
    }
    // Permission: uploader or owner can delete.
    if (row.uploaded_by !== user.id && user.roleId !== "owner") {
      reply.code(403);
      return { error: "forbidden" };
    }
    await deleteObject(row.spaces_key);
    await serviceClient.from("files").delete().eq("id", row.id);
    return { ok: true };
  });
}