// =============================================================
// Client routes - list, get, create, update
// Privacy: non-Owner viewers get the code-only view (redacted name/email/phone).
// =============================================================
import { z } from "zod";
import { serviceClient, userClient } from "../supabase.js";
import { clientIdForUser, normalizePortalPermissions, isTeamMemberMeta, authUserRecord } from "../helpers.js";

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

async function assertCanManageClientTeam(req, clientId) {
  const user = req.requireAuth();
  if (isTeamMemberMeta(user.supabaseUser?.user_metadata)) {
    throw httpError(403, "Only the account owner can manage team logins.");
  }
  if (user.roleId === "owner") return user;
  if (user.roleId === "client") {
    const myId = await clientIdForUser(user);
    if (myId && String(myId) === String(clientId)) return user;
  }
  throw httpError(403, "Only the account owner can manage team logins.");
}

async function writeSubUser(mode, { id, clientId, row }) {
  const run = (payload) => {
    if (mode === "insert") {
      return serviceClient.from("client_sub_users").insert(payload).select().single();
    }
    return serviceClient
      .from("client_sub_users")
      .update(payload)
      .eq("id", id)
      .eq("client_id", clientId)
      .select()
      .single();
  };
  let res = await run(row);
  const missingPerms = res.error && /permissions/i.test(res.error.message || "");
  if (missingPerms && Object.prototype.hasOwnProperty.call(row, "permissions")) {
    const { permissions, ...rest } = row;
    if (Object.keys(rest).length === 0) return { id, permissions };
    res = await run(rest);
    if (res.error) throw res.error;
    return { ...res.data, permissions };
  }
  if (res.error) throw res.error;
  return res.data;
}

async function auditTeam(req, user, action, clientId, meta) {
  if (!user?.id || user.isDev) return;
  try {
    await serviceClient.from("audit_log").insert({
      actor_id: user.id,
      action,
      entity_type: "client",
      entity_id: String(clientId),
      meta: meta ?? {},
    });
  } catch (err) {
    req.log?.warn?.({ err }, "audit failed");
  }
}

/** Create or update the Supabase login for a client's team member. Password is never stored on the row. */
async function provisionTeamMemberLogin({ clientId, name, email, password, permissions, existingId }) {
  const loginEmail = String(email || "").trim().toLowerCase();
  const displayName = String(name || "").trim();
  const plainPassword = String(password || "");
  if (!displayName) throw httpError(400, "Name is required.");
  if (!loginEmail) throw httpError(400, "Email is required.");
  if (plainPassword.length < 6) throw httpError(400, "Password must be at least 6 characters.");

  const { data: client, error: clientErr } = await serviceClient
    .from("clients")
    .select("id, email, name")
    .eq("id", clientId)
    .maybeSingle();
  if (clientErr) throw clientErr;
  if (!client) throw httpError(404, "Client not found.");
  if ((client.email || "").trim().toLowerCase() === loginEmail) {
    throw httpError(409, "That email belongs to the account owner. Use a different email for the team member.");
  }

  const perms = normalizePortalPermissions(permissions);
  const metadata = {
    name: displayName,
    role_id: "client",
    team_member: true,
    portal_permissions: perms,
  };

  const { data: rows, error: listErr } = await serviceClient
    .from("client_sub_users")
    .select("id, email, auth_user_id, role, name")
    .eq("client_id", clientId);
  if (listErr) throw listErr;

  const existing = (existingId && (rows || []).find(r => r.id === existingId))
    || (rows || []).find(r => (r.email || "").toLowerCase() === loginEmail)
    || null;

  if (existing && (client.email || "").trim().toLowerCase() === (existing.email || "").trim().toLowerCase()) {
    throw httpError(409, "That email belongs to the account owner. Use a different email for the team member.");
  }

  let authUserId = existing?.auth_user_id || null;
  let createdNew = false;

  const applyAuth = async (id) => {
    const { data: authData, error: getErr } = await serviceClient.auth.admin.getUserById(id);
    const authUser = authUserRecord(authData);
    if (getErr || !authUser) {
      throw httpError(400, getErr?.message || "Could not load the existing login.");
    }
    const prev = authUser.user_metadata || {};
    if (!isTeamMemberMeta(prev)) {
      throw httpError(409, "That email already has a login. Use a different email.");
    }
    const { error } = await serviceClient.auth.admin.updateUserById(id, {
      password: plainPassword,
      email: loginEmail,
      email_confirm: true,
      user_metadata: { ...prev, ...metadata },
    });
    if (error) throw httpError(400, error.message || "Could not update the team member login.");
    const { error: profileErr } = await serviceClient.from("profiles").update({
      email: loginEmail,
      name: displayName,
      role_id: "client",
      initials: initialsOf(displayName),
      is_active: true,
    }).eq("id", id);
    if (profileErr) throw profileErr;
  };

  if (authUserId) {
    await applyAuth(authUserId);
  } else {
    const { data: profiles, error: profileListErr } = await serviceClient.from("profiles").select("id, email, role_id");
    if (profileListErr) throw profileListErr;
    const taken = (profiles || []).find(p => (p.email || "").toLowerCase() === loginEmail);
    if (taken) throw httpError(409, "That email already has a login. Use a different email.");

    const { data: created, error } = await serviceClient.auth.admin.createUser({
      email: loginEmail,
      password: plainPassword,
      email_confirm: true,
      user_metadata: metadata,
    });
    if (error || !created?.user) {
      const already = /already|registered|exists/i.test(error?.message || "");
      throw httpError(409, already
        ? "That email already has a login. Use a different email."
        : (error?.message || "Could not create the team member login."));
    }
    authUserId = created.user.id;
    createdNew = true;
    const { error: profileErr } = await serviceClient.from("profiles").update({
      email: loginEmail,
      name: displayName,
      role_id: "client",
      initials: initialsOf(displayName),
      is_active: true,
    }).eq("id", authUserId);
    if (profileErr) {
      await serviceClient.auth.admin.deleteUser(authUserId);
      throw profileErr;
    }
  }

  const row = {
    client_id: clientId,
    auth_user_id: authUserId,
    name: displayName,
    email: loginEmail,
    role: "view_only",
    is_active: true,
    permissions: perms,
  };

  let saved;
  try {
    if (existing) {
      const { client_id, ...patch } = row;
      saved = await writeSubUser("update", { id: existing.id, clientId, row: patch });
    } else {
      saved = await writeSubUser("insert", { row });
    }
  } catch (err) {
    if (createdNew && authUserId) {
      await serviceClient.auth.admin.deleteUser(authUserId);
    }
    throw err;
  }
  if (!saved?.id) {
    if (createdNew && authUserId) await serviceClient.auth.admin.deleteUser(authUserId);
    throw httpError(500, "Could not save the team member.");
  }

  return {
    ...saved,
    id: saved.id || existing?.id,
    auth_user_id: authUserId,
    email: loginEmail,
    name: displayName,
    permissions: saved.permissions || perms,
    is_active: saved.is_active !== false,
    loginReady: true,
  };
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
      address_line: z.string().optional(),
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
    const addressLine = String(body.address_line || "").trim();
    delete body.address_line;
    if (addressLine) body.metadata = { address_line: addressLine };

    // Generate next CL-### code
    const { data: existing } = await serviceClient
      .from("clients").select("code").order("code", { ascending: false }).limit(1);
    const lastNum = existing?.[0]?.code ? parseInt(existing[0].code.split("-")[1] ?? "0", 10) : 0;
    const code = `CL-${String(lastNum + 1).padStart(3, "0")}`;

    const insertRow = { ...body, code, status: "active", outstanding: 0 };
    if (addressLine) insertRow.address_line = addressLine;
    let { data: row, error } = await serviceClient.from("clients").insert(insertRow).select().single();
    if (error && addressLine && (error.code === "42703" || error.code === "PGRST204")) {
      const retry = await serviceClient.from("clients").insert({ ...body, code, status: "active", outstanding: 0 }).select().single();
      row = retry.data;
      error = retry.error;
    }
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

  /** POST /api/clients/:id/sub-users - account owner adds a team member login */
  fastify.post("/:id/sub-users", async (req) => {
    const user = await assertCanManageClientTeam(req, req.params.id);
    if (req.body?.password != null && String(req.body.password).length < 6) {
      throw httpError(400, "Password must be at least 6 characters.");
    }
    const schema = z.object({
      name: z.string().min(1),
      email: z.string().email(),
      password: z.string().min(6).max(72),
      permissions: z.object({
        view: z.boolean().optional(),
        editor: z.boolean().optional(),
        delete: z.boolean().optional(),
        payment: z.boolean().optional(),
        invoice: z.boolean().optional(),
        archive: z.boolean().optional(),
      }).optional(),
      role: z.enum(["full_access", "order_tracking_only", "view_only"]).optional(),
    });
    const body = schema.parse(req.body);
    const saved = await provisionTeamMemberLogin({
      clientId: req.params.id,
      name: body.name,
      email: body.email,
      password: body.password,
      permissions: body.permissions || {},
    });
    await auditTeam(req, user, "client_sub_user_added", req.params.id, {
      subUserId: saved.id, name: saved.name, email: saved.email,
    });
    return saved;
  });

  /** PATCH /api/clients/:id/sub-users/:subUserId - edit, set password, or change permissions */
  fastify.patch("/:id/sub-users/:subUserId", async (req) => {
    const user = await assertCanManageClientTeam(req, req.params.id);
    if (req.body?.password != null && String(req.body.password).length < 6) {
      throw httpError(400, "Password must be at least 6 characters.");
    }
    const schema = z.object({
      name: z.string().min(1).optional(),
      email: z.string().email().nullable().optional(),
      role: z.enum(["full_access", "order_tracking_only", "view_only"]).optional(),
      isActive: z.boolean().optional(),
      password: z.string().min(6).max(72).optional(),
      permissions: z.object({
        view: z.boolean().optional(),
        editor: z.boolean().optional(),
        delete: z.boolean().optional(),
        payment: z.boolean().optional(),
        invoice: z.boolean().optional(),
        archive: z.boolean().optional(),
      }).optional(),
    }).strict();
    const body = schema.parse(req.body);

    const { data: existing, error: loadErr } = await serviceClient
      .from("client_sub_users")
      .select("*")
      .eq("id", req.params.subUserId)
      .eq("client_id", req.params.id)
      .maybeSingle();
    if (loadErr) throw loadErr;
    if (!existing) throw httpError(404, "Team member not found.");

    if (body.password) {
      const saved = await provisionTeamMemberLogin({
        clientId: req.params.id,
        existingId: existing.id,
        name: body.name || existing.name,
        email: body.email || existing.email,
        password: body.password,
        permissions: body.permissions || existing.permissions || {},
      });
      if (body.isActive !== undefined) {
        const activeRow = await writeSubUser("update", {
          id: existing.id,
          clientId: req.params.id,
          row: { is_active: body.isActive },
        });
        saved.is_active = activeRow.is_active;
      }
      await auditTeam(req, user, "client_sub_user_updated", req.params.id, {
        subUserId: existing.id, password: "set",
      });
      return saved;
    }

    const patch = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.email !== undefined) patch.email = body.email;
    if (body.role !== undefined) patch.role = body.role;
    if (body.isActive !== undefined) patch.is_active = body.isActive;
    if (body.permissions) patch.permissions = normalizePortalPermissions(body.permissions);

    if (body.permissions && existing.auth_user_id) {
      try {
        const { data: authData } = await serviceClient.auth.admin.getUserById(existing.auth_user_id);
        const prev = authUserRecord(authData)?.user_metadata || {};
        if (isTeamMemberMeta(prev)) {
          await serviceClient.auth.admin.updateUserById(existing.auth_user_id, {
            user_metadata: {
              ...prev,
              team_member: true,
              role_id: "client",
              portal_permissions: patch.permissions,
              ...(body.name ? { name: body.name } : {}),
            },
          });
        }
      } catch (err) {
        req.log?.warn?.({ err }, "team permission metadata update failed");
      }
    }

    const data = Object.keys(patch).length
      ? await writeSubUser("update", { id: existing.id, clientId: req.params.id, row: patch })
      : existing;
    await auditTeam(req, user, "client_sub_user_updated", req.params.id, {
      subUserId: existing.id,
      ...patch,
    });
    return { ...data, permissions: data.permissions || patch.permissions || existing.permissions || null };
  });

  /** DELETE /api/clients/:id/sub-users/:subUserId - remove a team member and their login */
  fastify.delete("/:id/sub-users/:subUserId", async (req) => {
    const user = await assertCanManageClientTeam(req, req.params.id);
    const { data: existing, error: loadErr } = await serviceClient
      .from("client_sub_users")
      .select("id, auth_user_id, email, role")
      .eq("id", req.params.subUserId)
      .eq("client_id", req.params.id)
      .maybeSingle();
    if (loadErr) throw loadErr;

    if (existing?.email) {
      const { data: client } = await serviceClient
        .from("clients")
        .select("email")
        .eq("id", req.params.id)
        .maybeSingle();
      if (client && (existing.email || "").toLowerCase() === (client.email || "").toLowerCase()) {
        throw httpError(403, "The account owner's login can't be removed here.");
      }
    }

    if (existing?.auth_user_id) {
      try {
        const { data: authData } = await serviceClient.auth.admin.getUserById(existing.auth_user_id);
        if (isTeamMemberMeta(authUserRecord(authData)?.user_metadata)) {
          await serviceClient.auth.admin.deleteUser(existing.auth_user_id);
        }
      } catch (err) {
        req.log?.warn?.({ err }, "team member auth delete failed");
      }
    }

    const { error } = await serviceClient
      .from("client_sub_users")
      .delete()
      .eq("id", req.params.subUserId)
      .eq("client_id", req.params.id);
    if (error) throw error;

    await auditTeam(req, user, "client_sub_user_removed", req.params.id, {
      subUserId: req.params.subUserId,
    });
    return { ok: true };
  });
}