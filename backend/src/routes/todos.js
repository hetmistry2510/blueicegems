// =============================================================
// Personal to-do list
// Assigning follows the person's post:
//   Owner and Sales → anyone on the team, or everyone at once
//   A head (Head of Design, or a department manager) → their team
//   Everyone else → people in their own department, not a head or above
// @mentions use the same people. The assignee gets the task on My To-Do
// and an in-app message. Mentioned people get a message too.
// =============================================================
import { z } from "zod";
import { serviceClient } from "../supabase.js";
import { badRequest, notFound } from "../helpers.js";

function forbidden(message) {
  const e = new Error(message);
  e.statusCode = 403;
  e.code = "forbidden";
  return e;
}

function isHead(actor, departments) {
  if (!actor) return false;
  if (actor.roleId === "hod") return true;
  if (/head/i.test(actor.roleName || "")) return true;
  return (departments || []).some(d => d.manager_id === actor.id);
}

// target is a profile row. Self is always allowed (keep it on your list).
function canAssign(actor, target, departments) {
  if (!target || target.is_active === false) return false;
  if (target.role_id === "client") return false;
  if (target.id === actor.id) return true;
  if (actor.roleId === "owner" || actor.roleId === "sales") return true;

  const managed = (departments || []).filter(d => d.manager_id === actor.id).map(d => d.id);
  if (isHead(actor, departments)) {
    const depts = new Set([...managed, actor.departmentId].filter(Boolean));
    return depts.has(target.department_id);
  }

  if (!actor.departmentId || target.department_id !== actor.departmentId) return false;
  if (["owner", "sales", "hod"].includes(target.role_id)) return false;
  if (/head/i.test(target.role_id || "")) return false;
  const managerId = (departments || []).find(d => d.id === actor.departmentId)?.manager_id;
  if (managerId && target.id === managerId) return false;
  return true;
}

async function loadOrg() {
  const { data: profiles, error: pErr } = await serviceClient
    .from("profiles").select("id, name, role_id, department_id, is_active");
  if (pErr) throw pErr;
  const { data: departments, error: dErr } = await serviceClient
    .from("departments").select("id, manager_id");
  if (dErr) throw dErr;
  return { profiles: profiles || [], departments: departments || [] };
}

// assignedTo: empty / self → just the actor. "all" → everyone their post allows.
function resolveTargets(actor, assignedTo, profiles, departments) {
  const allowed = profiles.filter(p => p.id !== actor.id && canAssign(actor, p, departments));
  if (!assignedTo || assignedTo === actor.id) return [actor.id];
  if (assignedTo === "all") {
    const ids = allowed.map(p => p.id);
    return ids.length ? ids : [actor.id];
  }
  if (!/^[0-9a-f-]{36}$/i.test(assignedTo)) throw badRequest("Choose a person to assign");
  const target = profiles.find(p => p.id === assignedTo);
  if (!target || !canAssign(actor, target, departments)) {
    throw forbidden("You can't assign a task to that person from your post");
  }
  return [target.id];
}

async function notify(rows) {
  if (!rows.length) return;
  try {
    const { error } = await serviceClient.from("notifications").insert(rows);
    if (error) console.warn("[todos] notify failed:", error.message);
  } catch (err) {
    console.warn("[todos] notify failed:", err.message);
  }
}

export default async function todosRoutes(fastify) {
  fastify.get("/", async (req) => {
    const user = req.requireAuth();
    const { data, error } = await serviceClient.from("personal_todos")
      .select("*")
      .or(`user_id.eq.${user.id},assigned_by.eq.${user.id}`)
      .order("done", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) throw error;
    return { todos: data };
  });

  fastify.post("/", async (req) => {
    const user = req.requireAuth();
    if (user.roleId === "client") throw forbidden("Clients keep tasks on their own list");
    const body = z.object({
      text: z.string().min(1),
      priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
      due_date: z.string().optional().nullable(),
      assigned_to: z.string().trim().max(80).optional().nullable(),
      mentions: z.array(z.string().uuid()).max(30).optional(),
    }).parse(req.body);

    const { profiles, departments } = await loadOrg();
    const targetIds = resolveTargets(user, body.assigned_to || null, profiles, departments);
    const allowedMentions = new Set(
      profiles.filter(p => p.id !== user.id && canAssign(user, p, departments)).map(p => p.id)
    );
    const mentions = (body.mentions || []).filter(id => allowedMentions.has(id) && !targetIds.includes(id));

    const rows = targetIds.map(id => ({
      user_id: id,
      assigned_to: id,
      assigned_by: user.id,
      text: body.text,
      priority: body.priority,
      due_date: body.due_date ?? null,
      mentions,
    }));
    const { data, error } = await serviceClient.from("personal_todos").insert(rows).select();
    if (error) throw error;

    const snippet = body.text.length > 140 ? body.text.slice(0, 137) + "…" : body.text;
    const notes = [];
    for (const id of targetIds) {
      if (id === user.id) continue;
      notes.push({
        user_id: id,
        level: "info",
        body: `${user.name} assigned you a task: ${snippet}`,
        link: "mytasks",
      });
    }
    for (const id of mentions) {
      notes.push({
        user_id: id,
        level: "info",
        body: `${user.name} mentioned you: ${snippet}`,
        link: "mytasks",
      });
    }
    await notify(notes);
    return { todos: data };
  });

  fastify.patch("/:id", async (req) => {
    const user = req.requireAuth();
    const patch = z.object({
      text: z.string().optional(),
      done: z.boolean().optional(),
      priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
      due_date: z.string().nullable().optional(),
    }).strict().parse(req.body);

    const { data: existing, error: readErr } = await serviceClient.from("personal_todos")
      .select("id, user_id, assigned_to, assigned_by")
      .eq("id", req.params.id)
      .maybeSingle();
    if (readErr) throw readErr;
    if (!existing) throw notFound();
    const me = user.id;
    const allowed = existing.user_id === me || existing.assigned_to === me || existing.assigned_by === me;
    if (!allowed) throw forbidden("That task is not yours");

    const { data, error } = await serviceClient.from("personal_todos")
      .update(patch).eq("id", req.params.id).select().single();
    if (error) throw error;
    if (!data) throw notFound();
    return data;
  });

  fastify.delete("/:id", async (req) => {
    const user = req.requireAuth();
    const { data: existing, error: readErr } = await serviceClient.from("personal_todos")
      .select("id, user_id, assigned_by")
      .eq("id", req.params.id)
      .maybeSingle();
    if (readErr) throw readErr;
    if (!existing) throw notFound();
    if (existing.user_id !== user.id && existing.assigned_by !== user.id) {
      throw forbidden("That task is not yours");
    }
    await serviceClient.from("personal_todos").delete().eq("id", req.params.id);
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
