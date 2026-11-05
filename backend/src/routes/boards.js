// =============================================================
// Boards + Columns + Members
// =============================================================
import { z } from "zod";
import { serviceClient, userClient } from "../supabase.js";
import { notFound, audit, clientIdForUser } from "../helpers.js";

export default async function boardsRoutes(fastify) {
  // -------- BOARDS --------
  fastify.get("/", async (req) => {
    const user = req.requireAuth();
    const supabase = userClient(user.token);
    const { data, error } = await supabase
      .from("boards")
      .select("*, columns:board_columns(*), member_ids:board_members(user_id)")
      .eq("archived", false)
      .order("created_at", { ascending: false });
    if (error) throw error;
    const myClientId = user.roleId === "client" ? await clientIdForUser(user) : null;
    const boards = (data ?? [])
      .filter(b => user.roleId !== "client" || (myClientId && b.client_id === myClientId))
      .map(b => ({
      ...b,
      members: (b.member_ids ?? []).map(m => m.user_id),
      starred: (b.starred_by ?? []).includes(user.id),
    }));
    return { boards };
  });

  fastify.get("/:id", async (req) => {
    const user = req.requireAuth();
    const supabase = userClient(user.token);
    const { data, error } = await supabase
      .from("boards")
      .select("*, columns:board_columns(*), members:board_members(user_id)")
      .eq("id", req.params.id)
      .single();
    if (error || !data) throw notFound("Board not found");
    if (user.roleId === "client") {
      const myClientId = await clientIdForUser(user);
      if (!myClientId || data.client_id !== myClientId) throw notFound("Board not found");
    }
    data.starred = (data.starred_by ?? []).includes(user.id);
    return data;
  });

  fastify.post("/", async (req) => {
    const user = req.requirePermission("create_boards");
    const schema = z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      icon: z.string().optional(),
      background: z.string().optional(),
      color: z.string().optional(),
      visibility: z.enum(["private", "internal", "public"]).default("internal"),
      template: z.string().optional(),  // applied client-side via columns array
      // Which client this board belongs to (client portal boards only -
      // internal boards leave this null). Previously this had no backend
      // column at all, so bootstrap.js's mapBoards() could never resolve
      // board.clientId from the server; it was always undefined.
      clientId: z.string().uuid().nullable().optional(),
      columns: z.array(z.object({
        name: z.string(),
        color: z.string().optional(),
      })).optional(),
    });
    const body = schema.parse(req.body);
    const { data: board, error } = await serviceClient.from("boards").insert({
      name: body.name,
      description: body.description,
      icon: body.icon ?? "📋",
      background: body.background ?? "navy",
      color: body.color,
      visibility: body.visibility,
      client_id: body.clientId ?? null,
      created_by: user.id,
    }).select().single();
    if (error) throw error;

    // Default columns OR provided template columns
    const cols = body.columns?.length ? body.columns : [
      { name: "To Do", color: "#6b7280" },
      { name: "Doing", color: "#1a5fb4" },
      { name: "Done",  color: "#117a4d" },
    ];
    await serviceClient.from("board_columns").insert(
      cols.map((c, i) => ({ board_id: board.id, name: c.name, color: c.color, sort_order: i }))
    );
    // Creator joins as member
    await serviceClient.from("board_members").insert({ board_id: board.id, user_id: user.id });
    await audit({ actorId: user.id, action: "board_created", entityType: "board", entityId: board.id, meta: { name: board.name } });
    return board;
  });

  fastify.patch("/:id", async (req) => {
    const user = req.requirePermission("edit_boards");
    const schema = z.object({
      name: z.string().optional(),
      description: z.string().optional(),
      icon: z.string().optional(),
      background: z.string().optional(),
      color: z.string().optional(),
      visibility: z.enum(["private", "internal", "public"]).optional(),
      archived: z.boolean().optional(),
      clientId: z.string().uuid().nullable().optional(),
    }).strict();
    const patch = schema.parse(req.body);
    if (patch.clientId !== undefined) { patch.client_id = patch.clientId; delete patch.clientId; }
    const { data, error } = await serviceClient.from("boards")
      .update(patch).eq("id", req.params.id).select().single();
    if (error) throw error;
    await audit({ actorId: user.id, action: "board_updated", entityType: "board", entityId: data.id, meta: patch });
    return data;
  });

  fastify.delete("/:id", async (req) => {
    const user = req.requirePermission("delete_boards");
    const { error } = await serviceClient.from("boards").delete().eq("id", req.params.id);
    if (error) throw error;
    await audit({ actorId: user.id, action: "board_deleted", entityType: "board", entityId: req.params.id });
    return { ok: true };
  });

  fastify.post("/:id/duplicate", async (req) => {
    const user = req.requirePermission("create_boards");
    const { data: src, error: srcErr } = await serviceClient
      .from("boards").select("*, columns:board_columns(*)").eq("id", req.params.id).single();
    if (srcErr || !src) throw notFound();
    const { data: newBoard, error: newErr } = await serviceClient.from("boards").insert({
      name: src.name + " (copy)", description: src.description, icon: src.icon,
      background: src.background, color: src.color, visibility: src.visibility,
      created_by: user.id,
    }).select().single();
    if (newErr) throw newErr;
    if (src.columns?.length) {
      await serviceClient.from("board_columns").insert(
        src.columns.map(c => ({ board_id: newBoard.id, name: c.name, color: c.color, sort_order: c.sort_order, wip_limit: c.wip_limit }))
      );
    }
    await serviceClient.from("board_members").insert({ board_id: newBoard.id, user_id: user.id });
    await audit({ actorId: user.id, action: "board_duplicated", entityType: "board", entityId: newBoard.id, meta: { sourceId: src.id } });
    return newBoard;
  });

  fastify.post("/:id/star", async (req) => {
    const user = req.requireAuth();
    const { data: b } = await serviceClient.from("boards").select("starred_by").eq("id", req.params.id).single();
    if (!b) throw notFound();
    const starredBy = Array.from(new Set([...(b.starred_by ?? []), user.id]));
    const { error } = await serviceClient.from("boards").update({ starred_by: starredBy }).eq("id", req.params.id);
    if (error) throw error;
    return { ok: true, starred: true };
  });

  fastify.post("/:id/unstar", async (req) => {
    const user = req.requireAuth();
    const { data: b } = await serviceClient.from("boards").select("starred_by").eq("id", req.params.id).single();
    if (!b) throw notFound();
    const starredBy = (b.starred_by ?? []).filter(uid => uid !== user.id);
    const { error } = await serviceClient.from("boards").update({ starred_by: starredBy }).eq("id", req.params.id);
    if (error) throw error;
    return { ok: true, starred: false };
  });

  // -------- BOARD MEMBERS --------
  fastify.post("/:id/members", async (req) => {
    const user = req.requireOwner();
    const schema = z.object({ userId: z.string().uuid() });
    const { userId } = schema.parse(req.body);
    await serviceClient.from("board_members")
      .upsert({ board_id: req.params.id, user_id: userId }, { onConflict: "board_id,user_id" });
    await audit({ actorId: user.id, action: "board_member_added", entityType: "board", entityId: req.params.id, meta: { userId } });
    return { ok: true };
  });

  fastify.delete("/:id/members/:userId", async (req) => {
    const user = req.requireOwner();
    await serviceClient.from("board_members").delete()
      .eq("board_id", req.params.id).eq("user_id", req.params.userId);
    return { ok: true };
  });

  // -------- COLUMNS --------
  fastify.post("/:id/columns", async (req) => {
    const user = req.requirePermission("manage_columns");
    const schema = z.object({
      name: z.string().min(1),
      color: z.string().optional(),
      wipLimit: z.number().int().nullable().optional(),
    });
    const body = schema.parse(req.body);
    const { data: existing } = await serviceClient.from("board_columns")
      .select("sort_order").eq("board_id", req.params.id).order("sort_order", { ascending: false }).limit(1);
    const nextOrder = (existing?.[0]?.sort_order ?? -1) + 1;
    const { data, error } = await serviceClient.from("board_columns").insert({
      board_id: req.params.id,
      name: body.name,
      color: body.color,
      wip_limit: body.wipLimit ?? null,
      sort_order: nextOrder,
    }).select().single();
    if (error) throw error;
    return data;
  });

  fastify.patch("/:id/columns/:colId", async (req) => {
    const user = req.requirePermission("manage_columns");
    const schema = z.object({
      name: z.string().optional(),
      color: z.string().optional(),
      wipLimit: z.number().int().nullable().optional(),
      sortOrder: z.number().int().optional(),
    }).strict();
    const body = schema.parse(req.body);
    const patch = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.color !== undefined) patch.color = body.color;
    if (body.wipLimit !== undefined) patch.wip_limit = body.wipLimit;
    if (body.sortOrder !== undefined) patch.sort_order = body.sortOrder;
    const { data, error } = await serviceClient.from("board_columns")
      .update(patch).eq("id", req.params.colId).select().single();
    if (error) throw error;
    return data;
  });

  fastify.delete("/:id/columns/:colId", async (req) => {
    req.requirePermission("manage_columns");
    // Move any cards in this column to the first column on the board
    const { data: first } = await serviceClient.from("board_columns")
      .select("id").eq("board_id", req.params.id).neq("id", req.params.colId)
      .order("sort_order").limit(1).single();
    if (first) {
      await serviceClient.from("cards").update({ column_id: first.id })
        .eq("column_id", req.params.colId);
    }
    await serviceClient.from("board_columns").delete().eq("id", req.params.colId);
    return { ok: true };
  });

  fastify.post("/:id/columns/:colId/duplicate", async (req) => {
    req.requirePermission("manage_columns");
    const { data: src } = await serviceClient.from("board_columns")
      .select("*").eq("id", req.params.colId).single();
    if (!src) throw notFound();
    const { data, error } = await serviceClient.from("board_columns").insert({
      board_id: src.board_id, name: src.name + " (copy)", color: src.color,
      wip_limit: src.wip_limit, sort_order: src.sort_order + 1,
    }).select().single();
    if (error) throw error;
    return data;
  });

  /** Reorder columns: pass full array of {id, sortOrder} */
  fastify.post("/:id/columns/reorder", async (req) => {
    req.requirePermission("manage_columns");
    const schema = z.object({
      order: z.array(z.object({ id: z.string().uuid(), sortOrder: z.number().int() })),
    });
    const { order } = schema.parse(req.body);
    // Update each row
    for (const { id, sortOrder } of order) {
      await serviceClient.from("board_columns").update({ sort_order: sortOrder }).eq("id", id);
    }
    return { ok: true };
  });
}