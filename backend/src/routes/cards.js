// =============================================================
// Cards + assignees + watchers + labels + comments + checklists + activity + time-logs
// =============================================================
import { z } from "zod";
import { serviceClient, userClient } from "../supabase.js";
import { notFound, audit, logCardActivity, clientIdForUser, assertCardEditor } from "../helpers.js";
import { onCardApproved, onCardMoved } from "../services/automation.js";
import { mirrorFromProductionMove } from "../services/product-steps.js";
import { applyCardSpecs, insertCardRow, isMissingColumn, readCardSpecs, updateCardFields } from "../services/card-specs.js";
import { clientUserIds, notifyClient, notifyUsers, userIdsWithRoles } from "../services/notifications.js";

function blankToNull(value) {
  if (value == null || value === "") return null;
  return value;
}

function boardPrefix(name) {
  const raw = String(name || "CARD").split(/[\s-]/)[0].replace(/[^a-z0-9]/gi, "").slice(0, 3).toUpperCase();
  return raw || "CARD";
}

function normalizePhaseName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// Once an order reaches "Order Confirmed" on the client or designer board,
// production must see that same job on Production Floor. The copy is a real
// card (not a browser-only note) so the production login sees it after a
// refresh. Design work stops here; later manufacturing stays on this board.
async function handOffConfirmedOrderToProduction(source, log) {
  if (!source?.id) return null;
  if ((source.labels || []).some(l => String(l).startsWith("handoff:"))) return null;

  const { data: boards, error: boardErr } = await serviceClient
    .from("boards").select("id, name").ilike("name", "Production Floor");
  if (boardErr) throw boardErr;
  const board = (boards || []).find(b => normalizePhaseName(b.name) === "production floor");
  if (!board) return null;
  if (source.board_id === board.id) return null;

  let { data: columns, error: colErr } = await serviceClient
    .from("board_columns").select("id, name, sort_order").eq("board_id", board.id);
  if (colErr) throw colErr;
  let column = (columns || []).find(c => normalizePhaseName(c.name) === "order confirmed");
  if (!column) {
    for (const c of columns || []) {
      await serviceClient.from("board_columns")
        .update({ sort_order: (c.sort_order ?? 0) + 1 })
        .eq("id", c.id);
    }
    const inserted = await serviceClient.from("board_columns").insert({
      board_id: board.id,
      name: "Order Confirmed",
      color: "#16a34a",
      sort_order: 0,
    }).select("id, name, sort_order").single();
    if (inserted.error) throw inserted.error;
    column = inserted.data;
  }
  if (!column) return null;

  const marker = `handoff:${source.id}`;
  const { data: existing, error: existErr } = await serviceClient
    .from("cards").select("id, code").eq("board_id", board.id).contains("labels", [marker]).limit(1);
  if (existErr) throw existErr;
  if (existing?.length) return existing[0];

  const { data: head } = await serviceClient.from("cards")
    .select("position").eq("column_id", column.id)
    .order("position", { ascending: true }).limit(1);
  const position = head?.[0]?.position != null ? head[0].position - 1 : 0;
  const issued = await nextCardCode(boardPrefix("Production Floor"));
  const labels = [marker, ...(source.labels || []).filter(l => l && !String(l).startsWith("handoff:"))];
  const row = {
    code: issued.code,
    board_id: board.id,
    column_id: column.id,
    title: source.title,
    description: source.description,
    client_id: source.client_id,
    priority: source.priority || "medium",
    metal: source.metal,
    icon: source.icon || "🏭",
    labels,
    budget: source.budget,
    due_date: source.due_date,
    diamond_type: source.diamond_type,
    gemstone: source.gemstone,
    size: source.size,
    length: source.length,
    width: source.width,
    height: source.height,
    weight: source.weight,
    estimate_hours: source.estimate_hours ?? 0,
    cover_file_id: source.cover_file_id,
    voice_note_file_id: source.voice_note_file_id,
    approval_status: "approved",
    position,
    created_by: null,
  };
  let { data: card, error } = await insertCardRow(serviceClient, row);
  if (error?.code === "23505") {
    const retry = await nextCardCode(boardPrefix("Production Floor"));
    ({ data: card, error } = await insertCardRow(serviceClient, { ...row, code: retry.code }));
  }
  if (error) throw error;
  await logCardActivity({
    cardId: card.id,
    actorId: null,
    action: "card_created",
    meta: { code: card.code, handoffFrom: source.id },
  });
  log?.info?.({ sourceId: source.id, productionId: card.id, code: card.code }, "order confirmed handed off to production");
  return card;
}

// Card numbers must come from the highest real number (IND-420), not from
// alphabetical order. A code like IND-S02 sorts above IND-420 and was
// turned into IND-NaN, which the database then rejected.
async function nextCardCode(prefix) {
  const { data, error } = await serviceClient.from("cards").select("code").like("code", `${prefix}-%`);
  if (error) throw error;
  let max = 100;
  for (const row of data || []) {
    const part = String(row.code || "").slice(prefix.length + 1);
    if (!/^\d+$/.test(part)) continue;
    const n = parseInt(part, 10);
    if (n > max) max = n;
  }
  return { prefix, number: max + 1, code: `${prefix}-${max + 1}` };
}

const columnMoves = new Set();

function cardLabel(card) {
  return [card.title, card.code ? `(${card.code})` : ""].filter(Boolean).join(" ");
}

function plainColumnName(name) {
  return String(name || "")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function notifyClientOfMove(card, columnName, actorId) {
  if (!card?.id || !columnName) return;
  const stage = plainColumnName(columnName) || columnName;
  const label = cardLabel(card);
  const link = `card:${card.id}`;
  const clientIds = new Set(await clientUserIds(card.client_id));
  if (clientIds.size) {
    await notifyUsers([...clientIds], {
      title: "Order update",
      body: `Your order ${label} is now in ${stage}.`,
      link,
    });
  }

  // Owner, the person who moved it, assignees, and watchers all get the
  // same short line in Notifications.
  const ids = new Set(await userIdsWithRoles(["owner"]));
  if (actorId) ids.add(actorId);
  const [assignees, watchers] = await Promise.all([
    serviceClient.from("card_assignees").select("user_id").eq("card_id", card.id),
    serviceClient.from("card_watchers").select("user_id").eq("card_id", card.id),
  ]);
  for (const row of [...(assignees.data || []), ...(watchers.data || [])]) {
    if (row?.user_id) ids.add(row.user_id);
  }
  const staff = [...ids].filter(id => !clientIds.has(id));
  if (!staff.length) return;
  await notifyUsers(staff, {
    title: "Card moved",
    body: `${label} is now in ${stage}.`,
    link,
  });
}

async function notifyClientOfApproval(card, status, actorId) {
  if (!card?.client_id || !["approved", "rejected"].includes(status)) return;
  const approved = status === "approved";
  await notifyClient(card.client_id, {
    title: approved ? "Design approved" : "Design not approved",
    level: approved ? "success" : "warning",
    body: approved
      ? `Your request ${cardLabel(card)} was approved and work has started.`
      : `Your request ${cardLabel(card)} was not approved. Open it to see the note from our team.`,
    link: `card:${card.id}`,
  }, { exclude: actorId });
}

// Dragging a card, a PATCH that sets column_id, and an automation move
// all have to copy a confirmed order onto Production Floor and mirror
// the client step. onCardMoved alone does not do that.
export async function finishCardMove({ card, columnName, actorId, log }) {
  if (!card?.id) return;
  const key = `${card.id}:${columnName || ""}`;
  if (columnMoves.has(key)) return;
  columnMoves.add(key);
  try {
    await onCardMoved({ card, columnName: columnName || "", actorId: actorId || null });
    await notifyClientOfMove(card, columnName, actorId);
    if (normalizePhaseName(columnName) === "order confirmed") {
      try {
        await handOffConfirmedOrderToProduction(card, log);
      } catch (err) {
        log?.error?.({ err, cardId: card.id }, "production handoff failed");
      }
    }
    try {
      await mirrorFromProductionMove(card, columnName || "");
    } catch (err) {
      log?.error?.({ err, cardId: card.id }, "client product step sync failed");
    }
  } finally {
    columnMoves.delete(key);
  }
}

// Client orders used to be saved with a blank approval_status. The
// approval list only shows "pending", so a new order never appeared
// there. Voice orders are recognizable by the note appended to the
// description. Other client orders are recognizable because a client
// created them and they are still on New Design Request.
export async function recoverUnmarkedClientOrders(log) {
  try {
    const voice = await serviceClient.from("cards")
      .update({ approval_status: "pending" })
      .is("approval_status", null)
      .eq("archived", false)
      .ilike("description", "%[Submitted via voice order]%")
      .select("id");
    if (voice.error) throw voice.error;

    const { data: people, error: peopleErr } = await serviceClient
      .from("profiles").select("id").eq("role_id", "client");
    if (peopleErr) throw peopleErr;
    const clientIds = (people || []).map(p => p.id).filter(Boolean);
    if (!clientIds.length) return voice.data?.length || 0;

    const { data: columns, error: colErr } = await serviceClient
      .from("board_columns").select("id, name");
    if (colErr) throw colErr;
    const freshIds = (columns || [])
      .filter(c => {
        const name = normalizePhaseName(c.name);
        return name === "new design request" || name === "new design" || name === "new";
      })
      .map(c => c.id);
    if (!freshIds.length) return voice.data?.length || 0;

    const held = await serviceClient.from("cards")
      .update({ approval_status: "pending" })
      .is("approval_status", null)
      .eq("archived", false)
      .in("created_by", clientIds)
      .in("column_id", freshIds)
      .select("id");
    if (held.error) throw held.error;

    const count = (voice.data?.length || 0) + (held.data?.length || 0);
    if (count) log?.info?.({ count }, "marked client orders awaiting approval");
    return count;
  } catch (err) {
    log?.warn?.({ err }, "could not recover unmarked client orders");
    return 0;
  }
}

export default async function cardsRoutes(fastify) {
  await recoverUnmarkedClientOrders(fastify.log);

  // -------- LIST --------
  fastify.get("/", async (req) => {
    const user = req.requireAuth();
    const supabase = userClient(user.token);
    const q = supabase.from("cards").select(`
      *,
      assignees:card_assignees(user_id),
      watchers:card_watchers(user_id)
    `).eq("archived", false);

    if (user.roleId === "client") {
      const myClientId = await clientIdForUser(user);
      q.eq("client_id", myClientId || "00000000-0000-0000-0000-000000000000");
    }
    if (req.query.boardId)   q.eq("board_id", req.query.boardId);
    if (req.query.columnId)  q.eq("column_id", req.query.columnId);
    if (req.query.assignee)  q.eq("card_assignees.user_id", req.query.assignee);
    if (req.query.priority)  q.eq("priority", req.query.priority);

    const { data, error } = await q.order("position", { ascending: true });
    if (error) throw error;
    return { cards: data?.map(flatten) ?? [] };
  });

  // Column and order only. The designer board polls this so an owner drag
  // shows up there without a full page refresh.
  fastify.get("/placement", async (req) => {
    const user = req.requireAuth();
    let q = serviceClient.from("cards").select("id, board_id, column_id, position").eq("archived", false);
    if (user.roleId === "client") {
      const myClientId = await clientIdForUser(user);
      q = q.eq("client_id", myClientId || "00000000-0000-0000-0000-000000000000");
    }
    const { data, error } = await q;
    if (error) throw error;
    return { cards: data || [] };
  });

  // -------- GET ONE (with detail) --------
  fastify.get("/:id", async (req) => {
    const user = req.requireAuth();
    const supabase = userClient(user.token);
    const { data, error } = await supabase.from("cards").select(`
      *,
      assignees:card_assignees(user_id),
      watchers:card_watchers(user_id),
      comments:card_comments(*),
      checklists:card_checklists(*, items:card_checklist_items(*)),
      time_logs:card_time_logs(*)
    `).eq("id", req.params.id).single();
    if (error || !data) throw notFound("Card not found");
    if (user.roleId === "client") {
      const myClientId = await clientIdForUser(user);
      if (!myClientId || data.client_id !== myClientId) throw notFound("Card not found");
    }
    return flatten(data);
  });

  // -------- CREATE (quick-add) --------
  fastify.post("/", async (req) => {
    const user = req.requirePermission("create_cards");
    const schema = z.object({
      boardId: z.string().uuid(),
      columnId: z.string().uuid(),
      title: z.string().min(1),
      description: z.preprocess(blankToNull, z.string().nullable().optional()),
      clientId: z.preprocess(blankToNull, z.string().uuid().nullable().optional()),
      priority: z.enum(["low","medium","high","urgent"]).default("medium"),
      metal: z.string().optional(),
      icon: z.string().optional(),
      labels: z.array(z.string()).optional(),
      budget: z.preprocess(blankToNull, z.number().nullable().optional()),
      dueDate: z.preprocess(blankToNull, z.string().nullable().optional()),
      estimateHours: z.preprocess(blankToNull, z.number().nullable().optional()),
      diamondType: z.string().optional(),
      gemstone: z.string().optional(),
      size: z.string().optional(),
      length: z.string().optional(),
      width: z.string().optional(),
      height: z.string().optional(),
      weight: z.string().optional(),
      opportunityPct: z.preprocess(blankToNull, z.number().int().min(0).max(100).nullable().optional()),
      assignees: z.array(z.string().uuid()).optional(),
    });
    let body;
    try {
      body = schema.parse(req.body);
    } catch (err) {
      const e = new Error("Check the title, client, and due date, then try again.");
      e.statusCode = 400;
      throw e;
    }

    const { data: board } = await serviceClient.from("boards").select("name, icon").eq("id", body.boardId).single();
    const prefix = boardPrefix(board?.name);
    let issued = await nextCardCode(prefix);
    let code = issued.code;

    // New cards open at the top of the column (the add control sits there).
    const { data: head } = await serviceClient.from("cards")
      .select("position").eq("column_id", body.columnId)
      .order("position", { ascending: true }).limit(1);
    const nextPos = head?.[0]?.position != null ? head[0].position - 1 : 0;

    const row = {
      code,
      board_id:        body.boardId,
      column_id:       body.columnId,
      title:           body.title,
      description:     body.description,
      client_id:       body.clientId,
      priority:        body.priority,
      metal:           body.metal,
      icon:            body.icon ?? board?.icon ?? "💎",
      labels:          body.labels ?? [],
      budget:          body.budget,
      due_date:        body.dueDate ?? null,
      diamond_type:    body.diamondType,
      gemstone:        body.gemstone,
      size:            body.size,
      length:          body.length,
      width:           body.width,
      height:          body.height,
      weight:          body.weight,
      estimate_hours:  body.estimateHours ?? 0,
      opportunity_pct: body.opportunityPct ?? 0,
      position:        nextPos,
      created_by:      user.isDev ? null : user.id,
    };
    // A client placing an order is a design request. So is any new card
    // that opens in New Design Request, including one the owner adds
    // with + New Order. Without this the card shows in the pipeline and
    // Awaiting Approval stays empty.
    const { data: destCol } = await serviceClient.from("board_columns").select("name").eq("id", body.columnId).maybeSingle();
    const destName = normalizePhaseName(destCol?.name);
    if (user.roleId === "client" || destName === "new design request" || destName === "new design") {
      row.approval_status = "pending";
    }
    let { data: card, error } = await insertCardRow(serviceClient, row);
    if (error?.code === "23505") {
      issued = await nextCardCode(prefix);
      code = issued.code;
      ({ data: card, error } = await insertCardRow(serviceClient, { ...row, code }));
    }
    if (error?.code === "23503" && /created_by/i.test(`${error.message} ${error.details || ""}`)) {
      ({ data: card, error } = await insertCardRow(serviceClient, { ...row, code, created_by: null }));
    }
    // Stale browser client ids (demo/local) are not in clients — drop and retry.
    if (error?.code === "23503" && /client_id/i.test(`${error.message} ${error.details || ""}`)) {
      ({ data: card, error } = await insertCardRow(serviceClient, { ...row, code, client_id: null }));
    }
    if (error && isMissingColumn(error) && Object.prototype.hasOwnProperty.call(row, "approval_status")) {
      const withoutApproval = { ...row, code };
      delete withoutApproval.approval_status;
      ({ data: card, error } = await insertCardRow(serviceClient, withoutApproval));
    }
    if (error) {
      req.log.error({ err: error, code }, "card insert failed");
      const e = new Error("Could not add the card. Please try again.");
      e.statusCode = 400;
      throw e;
    }

    if (body.assignees?.length) {
      await serviceClient.from("card_assignees").insert(
        body.assignees.map(uid => ({ card_id: card.id, user_id: uid }))
      );
    }
    await logCardActivity({ cardId: card.id, actorId: user.id, action: "card_created", meta: { code } });
    return card;
  });

  // -------- UPDATE --------
  fastify.patch("/:id", async (req) => {
    const user = req.requireAuth();
    await assertCardEditor(user, req.params.id);
    const schema = z.object({
      title: z.string().optional(),
      description: z.string().optional(),
      priority: z.enum(["low","medium","high","urgent"]).optional(),
      column_id: z.string().uuid().optional(),
      labels: z.array(z.string()).optional(),
      metal: z.string().optional(),
      budget: z.number().nullable().optional(),
      final_price: z.number().nullable().optional(),
      due_date: z.string().nullable().optional(),
      diamond_type: z.string().optional(),
      gemstone: z.string().optional(),
      size: z.string().optional(),
      length: z.string().optional(),
      width: z.string().optional(),
      height: z.string().optional(),
      weight: z.string().optional(),
      client_id: z.string().uuid().nullable().optional(),
      clientId: z.string().uuid().nullable().optional(),
      estimate_hours: z.number().optional(),
      opportunity_pct: z.number().int().min(0).max(100).optional(),
      cover_file_id: z.string().uuid().nullable().optional(),
      coverFileId: z.string().uuid().nullable().optional(),
      voice_note_file_id: z.string().uuid().nullable().optional(),
      voiceNoteFileId: z.string().uuid().nullable().optional(),
      // Added for migration 0002 - approval workflow persistence. Without
      // these, every Owner/Sales approve/reject was rejected by this schema
      // with "Unrecognized key(s)" even though the columns exist in the DB,
      // so the decision only ever lived in memory/localStorage and reverted
      // on refresh.
      approval_status: z.enum(["pending", "approved", "rejected"]).nullable().optional(),
      rejection_reason: z.string().nullable().optional(),
      position: z.number().int().optional(),
      // Optional friendly label for the activity log (not stored as a column)
      _activity: z.string().optional(),
    }).strict();
    const body = schema.parse(req.body);
    const { _activity, voiceNoteFileId, voice_note_file_id, coverFileId, cover_file_id, clientId, ...patch } = body;
    if (clientId !== undefined) patch.client_id = clientId;
    if (cover_file_id !== undefined) patch.cover_file_id = cover_file_id;
    if (coverFileId !== undefined) patch.cover_file_id = coverFileId;
    if (voice_note_file_id !== undefined) patch.voice_note_file_id = voice_note_file_id;
    if (voiceNoteFileId !== undefined) patch.voice_note_file_id = voiceNoteFileId;
    let previousApproval = null;
    if (patch.approval_status) {
      const { data: before } = await serviceClient.from("cards")
        .select("approval_status").eq("id", req.params.id).maybeSingle();
      previousApproval = before?.approval_status ?? null;
    }
    let { data, error } = await updateCardFields(serviceClient, req.params.id, patch);
    if (error) throw error;
    // Infer a specific, truthful label from whichever fields were actually
    // patched when the caller didn't supply one - covers cases like
    // changing the cover photo or voice note, where the frontend only ever
    // sends { cover_file_id } / { voice_note_file_id } with no _activity,
    // which previously fell through to a generic, unhelpful "card_updated".
    let inferredAction = _activity;
    if (!inferredAction) {
      const keys = Object.keys(patch);
      if (keys.length === 1 && keys[0] === "cover_file_id") {
        inferredAction = patch.cover_file_id ? "cover_photo_changed" : "cover_photo_removed";
      } else if (keys.length === 1 && keys[0] === "voice_note_file_id") {
        inferredAction = patch.voice_note_file_id ? "voice_note_added" : "voice_note_removed";
      } else if (keys.length === 1 && keys[0] === "column_id") {
        inferredAction = "status_changed";
      } else if (keys.length === 1 && keys[0] === "priority") {
        inferredAction = "priority_changed";
      } else if (keys.includes("archived")) {
        inferredAction = patch.archived ? "card_archived" : "card_unarchived";
      }
    }
    // Reordering inside a column only changes `position`. Skip the activity
    // log so dragging a card up does not look like an edit.
    const positionOnly = Object.keys(patch).length === 1 && Object.prototype.hasOwnProperty.call(patch, "position");
    if (!positionOnly) await logCardActivity({
      cardId: data.id, actorId: user.id,
      action: inferredAction || "card_updated",
      meta: patch,
    });
    const actorId = user.isDev ? null : user.id;
    if (patch.approval_status === "approved") {
      try {
        const { placeApprovedCardOnDesignerBoard } = await import("../services/system-boards.js");
        const placed = await placeApprovedCardOnDesignerBoard(data, req.log);
        if (placed) data = placed;
      } catch (err) {
        req.log?.warn?.({ err: err.message, cardId: data.id }, "place on Designer Board failed");
      }
      await onCardApproved({ card: data, actorId });
    }
    if (patch.approval_status && patch.approval_status !== previousApproval) {
      await notifyClientOfApproval(data, patch.approval_status, actorId);
    }
    if (patch.column_id) {
      const { data: col } = await serviceClient.from("board_columns").select("name").eq("id", patch.column_id).maybeSingle();
      await finishCardMove({ card: data, columnName: col?.name || "", actorId, log: req.log });
    }
    return data;
  });

  // -------- DELETE --------
  // The production copy is a second row tagged handoff:<source id>. Deleting
  // only the source left that copy on the board, so the same order came
  // back at the top and had to be removed again.
  fastify.delete("/:id", async (req) => {
    const user = req.requirePermission("delete_cards");
    const id = req.params.id;
    const ids = [id];
    const { data: copies, error: copyErr } = await serviceClient
      .from("cards")
      .select("id")
      .contains("labels", [`handoff:${id}`]);
    if (copyErr) throw copyErr;
    for (const row of copies || []) {
      if (row?.id && row.id !== id) ids.push(row.id);
    }
    const { error } = await serviceClient.from("cards").delete().in("id", ids);
    if (error) throw error;
    await audit({ actorId: user.id, action: "card_deleted", entityType: "card", entityId: id });
    return { ok: true };
  });

  // -------- ARCHIVE / UNARCHIVE --------
  fastify.post("/:id/archive", async (req) => {
    const user = req.requireAuth();
    await serviceClient.from("cards").update({ archived: true }).eq("id", req.params.id);
    await logCardActivity({ cardId: req.params.id, actorId: user.id, action: "card_archived" });
    return { ok: true };
  });
  fastify.post("/:id/unarchive", async (req) => {
    const user = req.requireAuth();
    await serviceClient.from("cards").update({ archived: false }).eq("id", req.params.id);
    await logCardActivity({ cardId: req.params.id, actorId: user.id, action: "card_unarchived" });
    return { ok: true };
  });

  // -------- MOVE (board + column + position) --------
  fastify.post("/:id/move", async (req) => {
    const user = req.requireAuth();
    await assertCardEditor(user, req.params.id);
    const schema = z.object({
      boardId:  z.string().uuid().optional(),
      columnId: z.string().uuid(),
      position: z.number().int().optional(),
    });
    const body = schema.parse(req.body);
    let position = body.position;
    if (position == null) {
      const { data: tail } = await serviceClient.from("cards")
        .select("position").eq("column_id", body.columnId)
        .order("position", { ascending: false }).limit(1);
      position = (tail?.[0]?.position ?? -1) + 1;
    }
    const patch = { column_id: body.columnId, position };
    if (body.boardId) patch.board_id = body.boardId;
    const { data, error } = await serviceClient.from("cards")
      .update(patch).eq("id", req.params.id).select().single();
    if (error) throw error;
    await logCardActivity({ cardId: data.id, actorId: user.id, action: "card_moved", meta: { columnId: body.columnId, boardId: body.boardId } });
    const { data: col } = await serviceClient.from("board_columns").select("name").eq("id", body.columnId).maybeSingle();
    await finishCardMove({
      card: data,
      columnName: col?.name || "",
      actorId: user.isDev ? null : user.id,
      log: req.log,
    });
    return data;
  });

  // -------- DUPLICATE --------
  fastify.post("/:id/duplicate", async (req) => {
    const user = req.requirePermission("create_cards");
    const { data: src } = await serviceClient.from("cards").select("*").eq("id", req.params.id).single();
    if (!src) throw notFound();
    const { code, id, created_at, updated_at, ...rest } = src;
    const prefix = boardPrefix(String(code || "").split("-")[0]);
    const newCode = (await nextCardCode(prefix)).code;
    const { data: copy, error } = await insertCardRow(serviceClient, {
      ...rest, code: newCode, title: rest.title + " (copy)", created_by: user.id,
    });
    if (error) throw error;
    return copy;
  });

  // -------- ASSIGNEES --------
  fastify.post("/:id/assignees/:userId", async (req) => {
    const user = req.requireAuth();
    await serviceClient.from("card_assignees")
      .upsert({ card_id: req.params.id, user_id: req.params.userId }, { onConflict: "card_id,user_id" });
    await logCardActivity({ cardId: req.params.id, actorId: user.id, action: "assignee_added", meta: { userId: req.params.userId } });
    return { ok: true };
  });

  fastify.delete("/:id/assignees/:userId", async (req) => {
    const user = req.requireAuth();
    await serviceClient.from("card_assignees").delete()
      .eq("card_id", req.params.id).eq("user_id", req.params.userId);
    await logCardActivity({ cardId: req.params.id, actorId: user.id, action: "assignee_removed", meta: { userId: req.params.userId } });
    return { ok: true };
  });

  // -------- WATCHERS --------
  // Self watch/unwatch
  fastify.post("/:id/watch", async (req) => {
    const user = req.requireAuth();
    await serviceClient.from("card_watchers")
      .upsert({ card_id: req.params.id, user_id: user.id }, { onConflict: "card_id,user_id" });
    return { ok: true, watching: true };
  });
  fastify.delete("/:id/watch", async (req) => {
    const user = req.requireAuth();
    await serviceClient.from("card_watchers").delete()
      .eq("card_id", req.params.id).eq("user_id", user.id);
    return { ok: true, watching: false };
  });

  // Add/remove ANY user as a watcher (staff with edit rights, or owner)
  fastify.post("/:id/watchers/:userId", async (req) => {
    const user = req.requirePermission("edit_cards");
    await serviceClient.from("card_watchers")
      .upsert({ card_id: req.params.id, user_id: req.params.userId }, { onConflict: "card_id,user_id" });
    await logCardActivity({ cardId: req.params.id, actorId: user.id, action: "watcher_added", meta: { userId: req.params.userId } });
    return { ok: true };
  });
  fastify.delete("/:id/watchers/:userId", async (req) => {
    const user = req.requirePermission("edit_cards");
    await serviceClient.from("card_watchers").delete()
      .eq("card_id", req.params.id).eq("user_id", req.params.userId);
    await logCardActivity({ cardId: req.params.id, actorId: user.id, action: "watcher_removed", meta: { userId: req.params.userId } });
    return { ok: true };
  });

  // Add the CLIENT (their login user) as a watcher so they can trace progress.
  // Resolves the client's auth user via client_sub_users and also notifies them.
  fastify.post("/:id/client-watch", async (req) => {
    const user = req.requirePermission("edit_cards");
    const { on } = z.object({ on: z.boolean().default(true) }).parse(req.body || {});
    const { data: card } = await serviceClient.from("cards")
      .select("id, code, title, client_id").eq("id", req.params.id).single();
    if (!card || !card.client_id) throw notFound("Card has no client");
    // Find a client login user
    const { data: sub } = await serviceClient.from("client_sub_users")
      .select("auth_user_id").eq("client_id", card.client_id).not("auth_user_id", "is", null)
      .limit(1).maybeSingle();
    if (!sub?.auth_user_id) {
      return { ok: false, reason: "no_client_login", message: "This client has no portal login to attach." };
    }
    if (on) {
      await serviceClient.from("card_watchers")
        .upsert({ card_id: card.id, user_id: sub.auth_user_id }, { onConflict: "card_id,user_id" });
      await notifyUsers([sub.auth_user_id], {
        title: "Order tracking", level: "info",
        body: `You're now tracking ${card.code} - ${card.title}.`,
        link: `card:${card.id}`,
      });
    } else {
      await serviceClient.from("card_watchers").delete()
        .eq("card_id", card.id).eq("user_id", sub.auth_user_id);
    }
    await logCardActivity({ cardId: card.id, actorId: user.id, action: on ? "client_watch_added" : "client_watch_removed" });
    return { ok: true, clientUserId: sub.auth_user_id };
  });

  // -------- LABELS (stored as text[] on the card) --------
  fastify.post("/:id/labels", async (req) => {
    const user = req.requireAuth();
    const { label } = z.object({ label: z.string().min(1) }).parse(req.body);
    const { data: c } = await serviceClient.from("cards").select("labels").eq("id", req.params.id).single();
    if (!c) throw notFound();
    const labels = Array.from(new Set([...(c.labels ?? []), label]));
    await serviceClient.from("cards").update({ labels }).eq("id", req.params.id);
    await logCardActivity({ cardId: req.params.id, actorId: user.id, action: "label_added", meta: { label } });
    return { labels: readCardSpecs(labels).labels };
  });
  fastify.delete("/:id/labels/:label", async (req) => {
    const user = req.requireAuth();
    const { data: c } = await serviceClient.from("cards").select("labels").eq("id", req.params.id).single();
    if (!c) throw notFound();
    const labels = (c.labels ?? []).filter(l => l !== req.params.label);
    await serviceClient.from("cards").update({ labels }).eq("id", req.params.id);
    return { labels: readCardSpecs(labels).labels };
  });

  // -------- COMMENTS --------
  fastify.post("/:id/comments", async (req) => {
    const user = req.requireAuth();
    const { body } = z.object({ body: z.string().min(1) }).parse(req.body);
    const { data, error } = await serviceClient.from("card_comments").insert({
      card_id: req.params.id,
      author_id: user.id,
      author_kind: user.roleId === "client" ? "client" : "staff",
      body,
    }).select().single();
    if (error) throw error;
    await logCardActivity({
      cardId: req.params.id, actorId: user.id, action: "comment_added",
      meta: { commentId: data.id, preview: body.length > 80 ? body.slice(0, 80) + "…" : body },
    });
    return data;
  });

  fastify.patch("/:id/comments/:commentId", async (req) => {
    const user = req.requireAuth();
    const { body } = z.object({ body: z.string().min(1) }).parse(req.body);
    const { data: existing } = await serviceClient.from("card_comments")
      .select("author_id, card_id")
      .eq("id", req.params.commentId)
      .single();
    if (!existing || existing.card_id !== req.params.id) throw notFound();
    if (existing.author_id !== user.id && user.roleId !== "owner") {
      const e = new Error("Only the author or owner can edit this comment");
      e.statusCode = 403; throw e;
    }
    const now = new Date().toISOString();
    let { data, error } = await serviceClient.from("card_comments")
      .update({ body, updated_at: now })
      .eq("id", req.params.commentId)
      .select()
      .single();
    // Databases created before updated_at still accept a body-only edit.
    const missingStamp = error && /updated_at/i.test(`${error.message || ""} ${error.details || ""}`);
    if (missingStamp) {
      ({ data, error } = await serviceClient.from("card_comments")
        .update({ body })
        .eq("id", req.params.commentId)
        .select()
        .single());
    }
    if (error) throw error;
    await logCardActivity({
      cardId: req.params.id, actorId: user.id, action: "comment_edited",
      meta: { commentId: data.id, preview: body.length > 80 ? body.slice(0, 80) + "…" : body },
    });
    return data;
  });

  fastify.delete("/:id/comments/:commentId", async (req) => {
    const user = req.requireAuth();
    const { data: existing } = await serviceClient.from("card_comments").select("author_id").eq("id", req.params.commentId).single();
    if (!existing) throw notFound();
    if (existing.author_id !== user.id && user.roleId !== "owner") {
      const e = new Error("Only the author or owner can delete this comment");
      e.statusCode = 403; throw e;
    }
    await serviceClient.from("card_comments").delete().eq("id", req.params.commentId);
    await logCardActivity({ cardId: req.params.id, actorId: user.id, action: "comment_deleted" });
    return { ok: true };
  });

  // -------- CHECKLISTS --------
  fastify.post("/:id/checklists", async (req) => {
    const user = req.requireAuth();
    const { name } = z.object({ name: z.string().min(1) }).parse(req.body);
    const { data, error } = await serviceClient.from("card_checklists")
      .insert({ card_id: req.params.id, name }).select().single();
    if (error) throw error;
    await logCardActivity({ cardId: req.params.id, actorId: user.id, action: "checklist_added", meta: { name } });
    return data;
  });

  fastify.patch("/:id/checklists/:clId", async (req) => {
    req.requireAuth();
    const patch = z.object({ name: z.string().optional() }).strict().parse(req.body);
    const { data, error } = await serviceClient.from("card_checklists")
      .update(patch).eq("id", req.params.clId).select().single();
    if (error) throw error;
    return data;
  });

  fastify.delete("/:id/checklists/:clId", async (req) => {
    req.requireAuth();
    await serviceClient.from("card_checklists").delete().eq("id", req.params.clId);
    return { ok: true };
  });

  fastify.post("/:id/checklists/:clId/items", async (req) => {
    const user = req.requireAuth();
    const { text } = z.object({ text: z.string().min(1) }).parse(req.body);
    const { data, error } = await serviceClient.from("card_checklist_items")
      .insert({ checklist_id: req.params.clId, text }).select().single();
    if (error) throw error;
    return data;
  });

  fastify.patch("/:id/checklists/:clId/items/:itemId", async (req) => {
    const user = req.requireAuth();
    const patch = z.object({
      text: z.string().optional(),
      done: z.boolean().optional(),
    }).strict().parse(req.body);
    if (patch.done !== undefined) {
      patch.done_by = patch.done ? user.id : null;
      patch.done_at = patch.done ? new Date().toISOString() : null;
    }
    const { data, error } = await serviceClient.from("card_checklist_items")
      .update(patch).eq("id", req.params.itemId).select().single();
    if (error) throw error;
    return data;
  });

  fastify.delete("/:id/checklists/:clId/items/:itemId", async (req) => {
    req.requireAuth();
    await serviceClient.from("card_checklist_items").delete().eq("id", req.params.itemId);
    return { ok: true };
  });

  // -------- TIME LOGS --------
  fastify.post("/:id/time-logs", async (req) => {
    const user = req.requireAuth();
    const body = z.object({
      hours: z.number().positive(),
      billable: z.boolean().default(true),
      note: z.string().optional(),
      logged_at: z.string().optional(),
    }).parse(req.body);
    const { data, error } = await serviceClient.from("card_time_logs").insert({
      card_id: req.params.id,
      user_id: user.id,
      hours: body.hours,
      billable: body.billable,
      note: body.note,
      logged_at: body.logged_at,
    }).select().single();
    if (error) throw error;
    await logCardActivity({ cardId: req.params.id, actorId: user.id, action: "time_logged", meta: { hours: body.hours } });
    return data;
  });

  // -------- ACTIVITY --------
  fastify.get("/:id/activity", async (req) => {
    req.requireAuth();
    const { data, error } = await serviceClient.from("card_activity")
      .select("*").eq("card_id", req.params.id).order("created_at", { ascending: false }).limit(200);
    if (error) throw error;
    return { activity: data };
  });
}

// flatten nested arrays of {user_id} into [uuid, uuid, ...] for the client
function flatten(card) {
  return applyCardSpecs({
    ...card,
    assignees: (card.assignees ?? []).map(a => a.user_id),
    watchers:  (card.watchers ?? []).map(w => w.user_id),
  });
}