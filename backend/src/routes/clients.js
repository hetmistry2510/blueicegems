// =============================================================
// Client routes — list, get, create, update
// Privacy: non-Owner viewers get the code-only view (redacted name/email/phone).
// =============================================================
import { z } from "zod";
import { serviceClient, userClient } from "../supabase.js";

function redact(client, viewerRole) {
  if (viewerRole === "owner") return client;
  // Strip PII; keep the code + tier + balance counters
  const { name, email, phone, contact, city, sub_users, ...rest } = client;
  return { ...rest, name: client.code, redacted: true };
}

export default async function clientsRoutes(fastify) {
  /** GET /api/clients — list all */
  fastify.get("/", async (req) => {
    const user = req.requireAuth();
    const supabase = userClient(user.token);
    const { data, error } = await supabase
      .from("clients")
      .select("id, code, name, contact, email, phone, city, tier, credit_limit, outstanding, terms, status, since")
      .order("code");
    if (error) throw error;
    return { clients: data.map(c => redact(c, user.roleId)) };
  });

  /** GET /api/clients/:id — full profile (Owner sees PII, others get code-only) */
  fastify.get("/:id", async (req) => {
    const user = req.requireAuth();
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
    return redact(data, user.roleId);
  });

  /** POST /api/clients — owner only */
  fastify.post("/", async (req) => {
    const user = req.requireOwner();
    const schema = z.object({
      name: z.string().min(1),
      contact: z.string().min(1),
      email: z.string().email(),
      phone: z.string().optional(),
      city: z.string().optional(),
      tier: z.string().default("Retail"),
      credit_limit: z.number().nonnegative().default(0),
      terms: z.string().default("Advance only"),
    });
    const body = schema.parse(req.body);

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

    await serviceClient.from("audit_log").insert({
      actor_id: user.id,
      action: "client_created",
      entity_type: "client",
      entity_id: row.id,
      meta: { code, name: row.name },
    });

    return row;
  });

  /** PATCH /api/clients/:id — owner only */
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
    }).strict();
    const patch = schema.parse(req.body);

    const { data, error } = await serviceClient
      .from("clients")
      .update(patch)
      .eq("id", req.params.id)
      .select()
      .single();
    if (error) throw error;

    await serviceClient.from("audit_log").insert({
      actor_id: user.id,
      action: "client_updated",
      entity_type: "client",
      entity_id: data.id,
      meta: patch,
    });
    return data;
  });

  // =============================================================
  // SUB-USERS — STAGE 1 of the localStorage → backend migration.
  // The client_sub_users table already existed in the schema and
  // GET /:id already joined it, but nothing ever wrote to it — the
  // frontend kept the whole list in localStorage instead (see
  // client-portal.js's persistClientSubUsers/rehydrateClientSubUsers),
  // which is why a client's team members vanished if localStorage was
  // cleared. These routes make the table the real source of truth.
  // =============================================================

  /** POST /api/clients/:id/sub-users — owner adds a team member for this client */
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

  /** PATCH /api/clients/:id/sub-users/:subUserId — edit or activate/deactivate a team member */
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

  /** DELETE /api/clients/:id/sub-users/:subUserId — remove a team member */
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