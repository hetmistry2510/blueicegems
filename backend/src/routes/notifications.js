// =============================================================
// Notifications (per user, in-app)
// =============================================================
import { z } from "zod";
import { serviceClient } from "../supabase.js";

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

  // Internal-only: enqueue a notification for a user
  fastify.post("/", async (req) => {
    req.requireOwner();
    const body = z.object({
      user_id: z.string().uuid(),
      level: z.enum(["info","success","warning","danger"]).default("info"),
      body: z.string().min(1),
      link: z.string().optional(),
    }).parse(req.body);
    const { data, error } = await serviceClient.from("notifications").insert(body).select().single();
    if (error) throw error;
    return data;
  });
}
