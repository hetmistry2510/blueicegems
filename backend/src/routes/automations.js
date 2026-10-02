// =============================================================
// Automation rules — Owner only
// =============================================================
import { z } from "zod";
import { serviceClient } from "../supabase.js";

export default async function automationsRoutes(fastify) {
  fastify.get("/", async (req) => {
    req.requireAuth();
    const { data, error } = await serviceClient.from("automation_rules").select("*").order("created_at");
    if (error) throw error;
    return { rules: data };
  });

  fastify.post("/", async (req) => {
    req.requirePermission("manage_automations");
    const body = z.object({
      trigger: z.string().min(1),
      action: z.string().min(1),
      is_active: z.boolean().default(true),
      config: z.record(z.any()).default({}),
    }).parse(req.body);
    const { data, error } = await serviceClient.from("automation_rules").insert(body).select().single();
    if (error) throw error;
    return data;
  });

  fastify.patch("/:id", async (req) => {
    req.requirePermission("manage_automations");
    const patch = z.object({
      trigger: z.string().optional(),
      action: z.string().optional(),
      is_active: z.boolean().optional(),
      config: z.record(z.any()).optional(),
    }).strict().parse(req.body);
    const { data, error } = await serviceClient.from("automation_rules")
      .update(patch).eq("id", req.params.id).select().single();
    if (error) throw error;
    return data;
  });

  fastify.delete("/:id", async (req) => {
    req.requirePermission("manage_automations");
    await serviceClient.from("automation_rules").delete().eq("id", req.params.id);
    return { ok: true };
  });
}
