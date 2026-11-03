// =============================================================
// Activity log (immutable audit trail). Read-only.
// =============================================================
import { serviceClient } from "../supabase.js";

export default async function activityRoutes(fastify) {
  fastify.get("/", async (req) => {
    req.requirePermission("view_audit_log");
    const limit = Math.min(parseInt(req.query.limit ?? "200", 10), 500);
    const q = serviceClient.from("audit_log").select("*").order("created_at", { ascending: false }).limit(limit);
    if (req.query.entityType) q.eq("entity_type", req.query.entityType);
    else {
      q.neq("entity_type", "attendance_leave");
      q.neq("entity_type", "attendance_day");
    }
    if (req.query.entityId)   q.eq("entity_id", req.query.entityId);
    if (req.query.actorId)    q.eq("actor_id", req.query.actorId);
    if (req.query.action)     q.eq("action", req.query.action);
    const { data, error } = await q;
    if (error) throw error;
    return { events: data };
  });
}
