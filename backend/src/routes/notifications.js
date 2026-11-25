// =============================================================
// Notifications (per user, in-app + phone push)
// =============================================================
import { z } from "zod";
import { serviceClient } from "../supabase.js";
import { isMissingSchema } from "../services/db.js";
import { pushConfigured } from "../services/push.js";
import { STAFF_ROLES, notifyRoles, notifyUsers } from "../services/notifications.js";

const level = z.enum(["info","success","warning","danger"]).default("info");

// Any signed-in user can alert staff roles, so cap how often.
const ROLE_SENDS = new Map();
const ROLE_SEND_LIMIT = 30;
function allowRoleSend(userId) {
  const now = Date.now();
  const recent = (ROLE_SENDS.get(userId) || []).filter(t => now - t < 60000);
  if (recent.length >= ROLE_SEND_LIMIT) return false;
  recent.push(now);
  ROLE_SENDS.set(userId, recent);
  return true;
}

export default async function notificationsRoutes(fastify) {
  fastify.get("/", async (req) => {
    const user = req.requireAuth();
    const { data, error } = await serviceClient.from("notifications")
      .select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100);
    if (error) throw error;
    return { notifications: data };
  });

  fastify.post("/:id/read", async (req) => {
    const user = req.requireAuth();
    await serviceClient.from("notifications").update({ read: true })
      .eq("id", req.params.id).eq("user_id", user.id);
    return { ok: true };
  });

  fastify.post("/mark-all-read", async (req) => {
    const user = req.requireAuth();
    const { error } = await serviceClient.from("notifications").update({ read: true })
      .eq("user_id", user.id).eq("read", false);
    if (error) throw error;
    return { ok: true };
  });

  fastify.get("/push-status", async (req) => {
    const user = req.requireAuth();
    const { count, error } = await serviceClient.from("push_devices")
      .select("token", { count: "exact", head: true }).eq("user_id", user.id);
    return {
      serverReady: pushConfigured(),
      tableReady: !(error && isMissingSchema(error)),
      devices: count || 0,
    };
  });

  fastify.post("/devices", async (req) => {
    const user = req.requireAuth();
    const body = z.object({
      token: z.string().min(20).max(4096),
      platform: z.enum(["android", "ios", "web"]).default("android"),
    }).parse(req.body);
    const { error } = await serviceClient.from("push_devices").upsert({
      token: body.token, user_id: user.id, platform: body.platform, updated_at: new Date().toISOString(),
    }, { onConflict: "token" });
    if (error) {
      if (isMissingSchema(error)) {
        const e = new Error("Run backend/db/push-notifications.sql in the Supabase SQL editor, then retry.");
        e.statusCode = 503;
        e.code = "schema_missing";
        throw e;
      }
      throw error;
    }
    return { ok: true, serverReady: pushConfigured() };
  });

  fastify.delete("/devices", async (req) => {
    const user = req.requireAuth();
    const { token } = z.object({ token: z.string().min(1) }).parse(req.body || {});
    await serviceClient.from("push_devices").delete().eq("token", token).eq("user_id", user.id);
    return { ok: true };
  });

  // The web app's notifyRoles() calls this so the alert reaches other people's devices.
  fastify.post("/roles", async (req, reply) => {
    const user = req.requireAuth();
    const body = z.object({
      roles: z.array(z.enum(STAFF_ROLES)).min(1).max(STAFF_ROLES.length),
      title: z.string().trim().max(120).optional().nullable(),
      body: z.string().trim().min(1).max(500),
      level,
      link: z.string().trim().max(200).optional().nullable(),
    }).parse(req.body);
    if (!allowRoleSend(user.id)) {
      return reply.status(429).send({ error: "rate_limited", message: "Too many notifications. Try again in a minute." });
    }
    const saved = await notifyRoles(body.roles, {
      title: body.title || null, body: body.body, level: body.level, link: body.link || null,
    }, { exclude: user.id });
    return { ok: true, sent: saved.length };
  });

  // Owner-only: notify one user directly
  fastify.post("/", async (req) => {
    req.requireOwner();
    const body = z.object({
      user_id: z.string().uuid(),
      level,
      title: z.string().max(120).optional(),
      body: z.string().min(1),
      link: z.string().optional(),
    }).parse(req.body);
    const [saved] = await notifyUsers([body.user_id], body);
    return saved || { ok: false };
  });
}
