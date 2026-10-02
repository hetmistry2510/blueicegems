// =============================================================
// Personal to-do list per user
// =============================================================
import { z } from "zod";
import { serviceClient } from "../supabase.js";
import { notFound } from "../helpers.js";

export default async function todosRoutes(fastify) {
  fastify.get("/", async (req) => {
    const user = req.requireAuth();
    const { data, error } = await serviceClient.from("personal_todos")
      .select("*").eq("user_id", user.id).order("done", { ascending: true }).order("created_at", { ascending: false });
    if (error) throw error;
    return { todos: data };
  });

  fastify.post("/", async (req) => {
    const user = req.requireAuth();
    const body = z.object({
      text: z.string().min(1),
      priority: z.enum(["low","medium","high","urgent"]).default("medium"),
      due_date: z.string().optional().nullable(),
    }).parse(req.body);
    const { data, error } = await serviceClient.from("personal_todos").insert({
      user_id: user.id, ...body,
    }).select().single();
    if (error) throw error;
    return data;
  });

  fastify.patch("/:id", async (req) => {
    const user = req.requireAuth();
    const patch = z.object({
      text: z.string().optional(),
      done: z.boolean().optional(),
      priority: z.enum(["low","medium","high","urgent"]).optional(),
      due_date: z.string().nullable().optional(),
    }).strict().parse(req.body);
    const { data, error } = await serviceClient.from("personal_todos")
      .update(patch).eq("id", req.params.id).eq("user_id", user.id).select().single();
    if (error) throw error;
    if (!data) throw notFound();
    return data;
  });

  fastify.delete("/:id", async (req) => {
    const user = req.requireAuth();
    await serviceClient.from("personal_todos").delete()
      .eq("id", req.params.id).eq("user_id", user.id);
    return { ok: true };
  });

  fastify.post("/clear-completed", async (req) => {
    const user = req.requireAuth();
    const { error } = await serviceClient.from("personal_todos").delete()
      .eq("user_id", user.id).eq("done", true);
    if (error) throw error;
    return { ok: true };
  });
}
