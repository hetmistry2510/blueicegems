// =============================================================
// Client routes - list, get, create, update
// Privacy: non-Owner viewers get the code-only view (redacted name/email/phone).
// =============================================================
import { z } from "zod";
import { serviceClient, userClient } from "../supabase.js";
import { clientIdForUser } from "../helpers.js";

function redact(client, viewerRole) {
  if (viewerRole === "owner") return client;
  // Strip PII; keep the code + tier + balance counters
  const { name, email, phone, contact, city, sub_users, metadata, ...rest } = client;
  return { ...rest, name: client.code, redacted: true };
}

function initialsOf(name) {
  return (name || "?").split(/\s+/).filter(Boolean).map(w => w[0]).join("").slice(0, 2).toUpperCase() || "CL";
}

function httpError(statusCode, message, code) {
  const e = new Error(message);
  e.statusCode = statusCode;
  e.code = code || "bad_request";
  return e;
}

/** Create or update the Supabase login tied to this client. Password never stored on the client row. */
async function provisionClientLogin({ clientId, email, password, displayName, previousEmail }) {
  const loginEmail = String(email || "").trim().toLowerCase();
  if (!loginEmail) throw httpError(400, "Email is required for a client login.");

  const { data: links } = await serviceClient
    .from("client_sub_users")
    .select("id, email, auth_user_id, role")
    .eq("client_id", clientId)
    .not("auth_user_id", "is", null);
  const prev = (previousEmail || "").trim().toLowerCase();
  const link = (links || []).find(l => (l.email || "").toLowerCase() === loginEmail)
    || (links || []).find(l => prev && (l.email || "").toLowerCase() === prev)
    || (links || []).find(l => l.role === "full_access")
    || null;

  if (link?.auth_user_id) {
    const authPatch = {};
    if (password) authPatch.password = password;
    if ((link.email || "").toLowerCase() !== loginEmail) {
      authPatch.email = loginEmail;
      authPatch.email_confirm = true;
    }
    if (Object.keys(authPatch).length) {
      const { error } = await serviceClient.auth.admin.updateUserById(link.auth_user_id, authPatch);
      if (error) throw httpError(400, error.message || "Could not update the client login.");
    }
    await serviceClient.from("profiles").update({
      email: loginEmail,
      name: displayName,
      role_id: "client",
      initials: initialsOf(displayName),
    }).eq("id", link.auth_user_id);
    await serviceClient.from("client_sub_users").update({
      email: loginEmail,
      name: displayName,
      is_active: true,
    }).eq("id", link.id);
    return link.auth_user_id;
  }

  if (!password) return null;

  const { data: profiles } = await serviceClient.from("profiles").select("id, email");
  const taken = (profiles || []).find(p => (p.email || "").toLowerCase() === loginEmail);
  if (taken) throw httpError(409, "That email already has a login. Use a different email.", "conflict");

  const { data: created, error } = await serviceClient.auth.admin.createUser({
    email: loginEmail,
    password,
    email_confirm: true,
    user_metadata: { name: displayName, role_id: "client" },
  });
  if (error || !created?.user) {
    const msg = /already|registered|exists/i.test(error?.message || "")
      ? "That email already has a login. Use a different email."
      : (error?.message || "Could not create the client login.");
    throw httpError(409, msg, "conflict");
  }

  const { error: profileErr } = await serviceClient.from("profiles").update({
    email: loginEmail,
    name: displayName,
    role_id: "client",
    initials: initialsOf(displayName),
  }).eq("id", created.user.id);
  if (profileErr) {
    await serviceClient.auth.admin.deleteUser(created.user.id);
    throw profileErr;
  }

  const { error: linkErr } = await serviceClient.from("client_sub_users").insert({
    client_id: clientId,
    auth_user_id: created.user.id,
    name: displayName,
    email: loginEmail,
    role: "full_access",
    is_active: true,
  });
  if (linkErr) {
    await serviceClient.auth.admin.deleteUser(created.user.id);
    throw linkErr;
  }
  return created.user.id;
}

function normalizeTier(tier) {
  if (!tier) return "retail";
  const s = String(tier).trim().toLowerCase();
  if (s === "ws-a" || s === "wholesale-a" || s.startsWith("wholesale-a")) return "ws-a";
  if (s === "ws-b" || s === "wholesale-b" || s.startsWith("wholesale-b")) return "ws-b";
  if (s === "vip") return "vip";
  if (s === "retail") return "retail";
  return "retail";
}

export default async function clientsRoutes(fastify) {
  /** GET /api/clients - list all */
  fastify.get("/", async (req) => {
    const user = req.requireAuth();
    if (user.roleId === "client") {
      const myId = await clientIdForUser(user);
      if (!myId) return { clients: [] };
      const { data, error } = await serviceClient
        .from("clients")
        .select("id, code, name, contact, email, phone, city, tier, credit_limit, outstanding, terms, status, since, metadata")
        .eq("id", myId);
      if (error) throw error;
      return { clients: data || [] };
    }
    const supabase = userClient(user.token);
    const { data, error } = await supabase
      .from("clients")
      .select("id, code, name, contact, email, phone, city, tier, credit_limit, outstanding, terms, status, since, metadata")
      .order("code");
    if (error) throw error;
    return { clients: data.map(c => redact(c, user.roleId)) };
  });

  /** GET /api/clients/:id - full profile (Owner sees PII, others get code-only) */
  fastify.get("/:id", async (req) => {
    const user = req.requireAuth();
    if (user.roleId === "client") {
      const myId = await clientIdForUser(user);
      if (!myId || req.params.id !== myId) {
        const e = new Error("Client not found");
        e.statusCode = 404;
        throw e;
      }
    }
    const supabase = userClient(user.token);
    const { data, error } = await supabase
      .from("clients")
      .select("*, sub_users:client_sub_users(*)")
      .eq("id", req.params.id)
      .single();
    if (error || !data) {
      const e = new Error("Client not found");
      e.statusCode = 404;
      throw e;
    }
    if (user.roleId === "client") return data;
    return redact(data, user.roleId);
  });

  /** POST /api/clients - owner only */
  fastify.post("/", async (req) => {
    const user = req.requireOwner();
    const schema = z.object({
      name: z.string().min(1),
      contact: z.string().min(1),
      email: z.string().email(),
      phone: z.string().optional(),
      city: z.string().optional(),
      tier: z.string().default("retail"),
      credit_limit: z.number().nonnegative().default(0),
      terms: z.string().default("Advance only"),
      password: z.string().min(6, "Password must be at least 6 characters").max(72),
    });
    const body = schema.parse(req.body);
    const password = body.password;
    delete body.password;
    body.email = body.email.trim().toLowerCase();
    body.tier = normalizeTier(body.tier);

    // Generate next CL-### code
    const { data: existing } = await serviceClient
      .from("clients").select("code").order("code", { ascending: false }).limit(1);
    const lastNum = existing?.[0]?.code ? parseInt(existing[0].code.split("-")[1] ?? "0", 10) : 0;
    const code = `CL-${String(lastNum + 1).padStart(3, "0")}`;

    const { data: row, error } = await serviceClient
      .from("clients")
      .insert({ ...body, code, status: "active", outstanding: 0 })
      .select()
      .single();
    if (error) throw error;

    try {
      await provisionClientLogin({
        clientId: row.id,
        email: row.email,
        password,
        displayName: row.contact || row.name,
      });
    } catch (loginErr) {
      await serviceClient.from("clients").delete().eq("id", row.id);
      throw loginErr;
    }

    await serviceClient.from("audit_log").insert({
      actor_id: user.id,
      action: "client_created",
      entity_type: "client",
      entity_id: row.id,
      meta: { code, name: row.name, loginEmail: row.email },
    });

    return row;
  });

  /** PATCH /api/clients/:id - owner only */
  fastify.patch("/:id", async (req) => {
    const user = req.requireOwner();
    const schema = z.object({
      name: z.string().optional(),
      contact: z.string().optional(),
      email: z.string().email().optional(),
      phone: z.string().optional(),
      city: z.string().optional(),
      tier: z.string().optional(),
      credit_limit: z.number().nonnegative().optional(),
      terms: z.string().optional(),
      status: z.enum(["active", "credit-hold", "suspended"]).optional(),
      address_line: z.string().optional(),
      state: z.string().max(2).optional(),
      postal_code: z.string().optional(),
      password: z.string().min(6, "Password must be at least 6 characters").max(72).optional(),
    }).strict();
    const body = schema.parse(req.body);
    const password = body.password;
    delete body.password;
    if (body.email) body.email = body.email.trim().toLowerCase();
    if (body.tier) body.tier = normalizeTier(body.tier);

    const { data: before } = await serviceClient
      .from("clients").select("id, email, name, contact").eq("id", req.params.id).maybeSingle();
    const address = {};
    for (const key of ["address_line", "state", "postal_code"]) {
      if (body[key] !== undefined) address[key] = body[key];
      delete body[key];
    }
    if (Object.keys(address).length) {
      const { data: existing } = await serviceClient.from("clients").select("metadata").eq("id", req.params.id).single();
      body.metadata = { ...(existing?.metadata || {}), ...address };
    }
    const clientPatch = { ...body, ...address };
    let data, error;
    if (Object.keys(clientPatch).length) {
      const updated = await serviceClient.from("clients").update(clientPatch).eq("id", req.params.id).select().single();
      data = updated.data;
      error = updated.error;
      if (error && (error.code === "42703" || error.code === "PGRST204")) {
        const retry = await serviceClient.from("clients").update(body).eq("id", req.params.id).select().single();
        data = retry.data;
        error = retry.error;
      }
    } else {
      const existing = await serviceClient.from("clients").select("*").eq("id", req.params.id).single();
      data = existing.data;
      error = existing.error;
    }
    if (error) throw error;

    if (password || (before && body.email && body.email !== (before.email || "").toLowerCase())) {
      await provisionClientLogin({
        clientId: data.id,
        email: data.email,
        password,
        displayName: data.contact || data.name,
        previousEmail: before?.email,
      });
    }

    await serviceClient.from("audit_log").insert({
      actor_id: user.id,
      action: "client_updated",
      entity_type: "client",
      entity_id: data.id,
      meta: { ...body, password: password ? "set" : undefined },
    });
    return data;
  });

  /** DELETE /api/clients/:id - owner only */
  fastify.delete("/:id", async (req) => {
    const user = req.requireOwner();
    const { id } = req.params;

    const { data: client, error: fetchErr } = await serviceClient
      .from("clients")
      .select("id, code, name")
      .eq("id", id)
      .single();
    if (fetchErr || !client) {
      const e = new Error("Client not found");
      e.statusCode = 404;
      throw e;
    }

    // Remove the client's login so that email can be used again.
    const { data: logins } = await serviceClient
      .from("client_sub_users")
      .select("auth_user_id")
      .eq("client_id", id)
      .not("auth_user_id", "is", null);
    for (const login of logins || []) {
      if (login.auth_user_id) {
        await serviceClient.auth.admin.deleteUser(login.auth_user_id).catch(() => {});
      }
    }

    // Clean up dependent records
    await serviceClient.from("client_sub_users").delete().eq("client_id", id);
    await serviceClient.from("cards").update({ client_id: null }).eq("client_id", id);
    await serviceClient.from("boards").update({ client_id: null }).eq("client_id", id);

    const { error: delErr } = await serviceClient
      .from("clients")
      .delete()
      .eq("id", id);
    if (delErr) throw delErr;

    await serviceClient.from("audit_log").insert({
      actor_id: user.id,
      action: "client_deleted",
      entity_type: "client",
      entity_id: id,
      meta: { code: client.code, name: client.name },
    });

    return { success: true, id };
  });

  // =============================================================
  // SUB-USERS - STAGE 1 of the localStorage → backend migration.
  // The client_sub_users table already existed in the schema and
  // GET /:id already joined it, but nothing ever wrote to it - the
  // frontend kept the whole list in localStorage instead (see
  // client-portal.js's persistClientSubUsers/rehydrateClientSubUsers),
  // which is why a client's team members vanished if localStorage was
  // cleared. These routes make the table the real source of truth.
  // =============================================================

  /** POST /api/clients/:id/sub-users - owner adds a team member for this client */
  fastify.post("/:id/sub-users", async (req) => {
    const user = req.requireOwner();
    const schema = z.object({
      name: z.string().min(1),
      email: z.string().email().optional(),
      role: z.enum(["full_access", "order_tracking_only", "view_only"]).default("view_only"),
      authUserId: z.string().uuid().nullable().optional(),
    });
    const body = schema.parse(req.body);

    const { data, error } = await serviceClient
      .from("client_sub_users")
      .insert({
        client_id: req.params.id,
        auth_user_id: body.authUserId ?? null,
        name: body.name,
        email: body.email ?? null,
        role: body.role,
        is_active: true,
      })
      .select()
      .single();
    if (error) throw error;

    await serviceClient.from("audit_log").insert({
      actor_id: user.id,
      action: "client_sub_user_added",
      entity_type: "client",
      entity_id: req.params.id,
      meta: { subUserId: data.id, name: data.name },
    });
    return data;
  });

  /** PATCH /api/clients/:id/sub-users/:subUserId - edit or activate/deactivate a team member */
  fastify.patch("/:id/sub-users/:subUserId", async (req) => {
    const user = req.requireOwner();
    const schema = z.object({
      name: z.string().min(1).optional(),
      email: z.string().email().nullable().optional(),
      role: z.enum(["full_access", "order_tracking_only", "view_only"]).optional(),
      isActive: z.boolean().optional(),
    }).strict();
    const body = schema.parse(req.body);
    const patch = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.email !== undefined) patch.email = body.email;
    if (body.role !== undefined) patch.role = body.role;
    if (body.isActive !== undefined) patch.is_active = body.isActive;

    const { data, error } = await serviceClient
      .from("client_sub_users")
      .update(patch)
      .eq("id", req.params.subUserId)
      .eq("client_id", req.params.id)
      .select()
      .single();
    if (error) throw error;

    await serviceClient.from("audit_log").insert({
      actor_id: user.id,
      action: "client_sub_user_updated",
      entity_type: "client",
      entity_id: req.params.id,
      meta: { subUserId: data.id, ...patch },
    });
    return data;
  });

  /** DELETE /api/clients/:id/sub-users/:subUserId - remove a team member */
  fastify.delete("/:id/sub-users/:subUserId", async (req) => {
    const user = req.requireOwner();
    const { error } = await serviceClient
      .from("client_sub_users")
      .delete()
      .eq("id", req.params.subUserId)
      .eq("client_id", req.params.id);
    if (error) throw error;

    await serviceClient.from("audit_log").insert({
      actor_id: user.id,
      action: "client_sub_user_removed",
      entity_type: "client",
      entity_id: req.params.id,
      meta: { subUserId: req.params.subUserId },
    });
    return { ok: true };
  });
}