// Product steps the client follows after a design is confirmed.
// These match Production Floor (Queue through Ready to Ship) and then
// the client-only finish (Shipped, Delivered). Design phases are not
// part of this list.
import { serviceClient } from "../supabase.js";
import { logCardActivity } from "../helpers.js";

export const PRODUCT_STEPS = [
  { name: "Order Confirmed", color: "#16a34a" },
  { name: "Queue",           color: "#6b7280" },
  { name: "CAD",             color: "#1a5fb4" },
  { name: "Wax Model",       color: "#a87a1e" },
  { name: "Casting",         color: "#b3261e" },
  { name: "Stone Setting",   color: "#6d28d9" },
  { name: "Polishing",       color: "#0f766e" },
  { name: "Quality Check",   color: "#1e2a5e" },
  { name: "Ready to Ship",   color: "#117a4d" },
  { name: "Shipped",         color: "#1a5fb4" },
  { name: "Delivered",       color: "#117a4d" },
];

const STEP_BY_KEY = new Map(PRODUCT_STEPS.map(step => [normalizePhaseName(step.name), step]));

// The client (or staff) already moved the order past the workshop.
// Do not pull it back to an earlier production column.
const FROZEN_KEYS = new Set(["shipped", "delivered", "on hold", "cancelled"]);

export function normalizePhaseName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function canonicalProductStep(name) {
  return STEP_BY_KEY.get(normalizePhaseName(name))?.name || null;
}

function columnName(columns, columnId) {
  return (columns || []).find(col => col.id === columnId)?.name || "";
}

// Add any missing product steps to a client order board and place them
// in order after design work, before On Hold / Cancelled.
async function ensureClientProductSteps(boardId, columns, masterColumns) {
  const byName = new Map();
  for (const col of columns) byName.set(normalizePhaseName(col.name), col);

  const anchorKey = byName.has("order confirmed") ? "order confirmed"
    : byName.has("confirmed order") ? "confirmed order"
    : byName.has("production") ? "production"
    : byName.has("awaiting confirmation") ? "awaiting confirmation"
    : byName.has("new design request") ? "new design request"
    : null;
  if (!anchorKey) return columns;

  for (const step of PRODUCT_STEPS) {
    const key = normalizePhaseName(step.name);
    if (key === "order confirmed" && !byName.has(key) && byName.has("confirmed order")) {
      byName.set(key, byName.get("confirmed order"));
    }
    if (byName.has(key)) continue;
    const { data, error } = await serviceClient.from("board_columns").insert({
      board_id: boardId,
      name: step.name,
      color: step.color,
      sort_order: 1000 + PRODUCT_STEPS.findIndex(s => s.name === step.name),
    }).select("id, board_id, name, color, sort_order, wip_limit").single();
    if (error) throw error;
    byName.set(key, data);
    columns.push(data);
    if (masterColumns && masterColumns !== columns) masterColumns.push(data);
  }

  const productKeys = new Set(PRODUCT_STEPS.map(step => normalizePhaseName(step.name)));
  if (byName.has("confirmed order")) productKeys.add("confirmed order");
  const ordered = [...columns].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const block = PRODUCT_STEPS.map(step => byName.get(normalizePhaseName(step.name))).filter(Boolean);
  const without = ordered.filter(col => {
    const key = normalizePhaseName(col.name);
    return !productKeys.has(key) && key !== "production";
  });
  const productionCol = ordered.find(col => normalizePhaseName(col.name) === "production");
  const anchorIdx = ordered.findIndex(col => normalizePhaseName(col.name) === anchorKey);
  const includeAnchor = anchorKey !== "order confirmed" && anchorKey !== "confirmed order" && anchorKey !== "production";
  const before = ordered
    .slice(0, includeAnchor ? anchorIdx + 1 : anchorIdx)
    .filter(col => {
      const key = normalizePhaseName(col.name);
      return !productKeys.has(key) && key !== "production";
    });
  const beforeIds = new Set(before.map(col => col.id));
  const after = without.filter(col => !beforeIds.has(col.id));
  const merged = [...before, ...block, ...after];
  if (productionCol) merged.push(productionCol);

  for (let i = 0; i < merged.length; i++) {
    if ((merged[i].sort_order ?? -1) !== i) {
      const { error } = await serviceClient.from("board_columns").update({ sort_order: i }).eq("id", merged[i].id);
      if (error) throw error;
      merged[i].sort_order = i;
    }
  }
  return merged;
}

const STILL_IN_DESIGN = new Set([
  "new design request",
  "new design",
  "design revision",
  "design in progress",
  "design completed",
  "design done",
  "sent to customer",
  "awaiting confirmation",
  "sales approval",
  "design changes",
]);

function findClientCard(productionCard, cards, boards, columnsByBoard) {
  const clientBoardIds = new Set(
    (boards || []).filter(b => b.client_id && normalizePhaseName(b.name) !== "production floor").map(b => b.id)
  );
  const marker = (productionCard.labels || []).find(label => String(label).startsWith("handoff:"));
  const sourceId = marker ? String(marker).slice("handoff:".length) : null;
  if (sourceId) {
    const source = (cards || []).find(card => card.id === sourceId);
    if (source && clientBoardIds.has(source.board_id)) return source;
  }
  const title = normalizePhaseName(productionCard.title);
  const matches = (cards || []).filter(card => {
    if (card.id === productionCard.id || card.archived) return false;
    if (!card.client_id || card.client_id !== productionCard.client_id) return false;
    if (!clientBoardIds.has(card.board_id)) return false;
    if (normalizePhaseName(card.title) !== title) return false;
    const key = normalizePhaseName(columnName(columnsByBoard.get(card.board_id), card.column_id));
    return !STILL_IN_DESIGN.has(key);
  });
  if (matches.length <= 1) return matches[0] || null;
  const active = matches.find(card => {
    const key = normalizePhaseName(columnName(columnsByBoard.get(card.board_id), card.column_id));
    return key === "production" || STEP_BY_KEY.has(key);
  });
  return active || matches[0];
}

async function applyProductionStep({ productionCard, columnName, boards, cards, columnsByBoard, masterColumns }) {
  const stepName = canonicalProductStep(columnName);
  if (!productionCard || !stepName) return null;
  const home = (boards || []).find(b => b.id === productionCard.board_id);
  if (!home || normalizePhaseName(home.name) !== "production floor") return null;

  const clientCard = findClientCard(productionCard, cards, boards, columnsByBoard);
  if (!clientCard) return null;

  let cols = columnsByBoard.get(clientCard.board_id) || [];
  cols = await ensureClientProductSteps(clientCard.board_id, cols, masterColumns);
  columnsByBoard.set(clientCard.board_id, cols);

  const currentName = columnName(cols, clientCard.column_id);
  const currentKey = normalizePhaseName(currentName);
  const currentCanonical = canonicalProductStep(currentName);
  if (FROZEN_KEYS.has(currentKey)) {
    clientCard.product_step = currentCanonical || stepName;
    return clientCard;
  }

  const target = cols.find(col => normalizePhaseName(col.name) === normalizePhaseName(stepName));
  if (!target) return null;
  if (clientCard.column_id !== target.id) {
    const { error } = await serviceClient.from("cards").update({ column_id: target.id }).eq("id", clientCard.id);
    if (error) throw error;
    clientCard.column_id = target.id;
    await logCardActivity({
      cardId: clientCard.id,
      actorId: null,
      action: "card_moved",
      meta: { columnId: target.id, productStep: stepName },
    });
  }
  clientCard.product_step = stepName;
  return clientCard;
}

// Client login: make sure their order board lists every product step, and
// that each confirmed order sits on the step Production Floor has reached.
export async function syncClientProductBoards({ clientId, boards, columns, cards }) {
  if (!clientId) return;
  const columnsByBoard = new Map();
  for (const col of columns || []) {
    const list = columnsByBoard.get(col.board_id) || [];
    list.push(col);
    columnsByBoard.set(col.board_id, list);
  }

  const clientBoards = (boards || []).filter(b => b.client_id === clientId);
  for (const board of clientBoards) {
    const cols = columnsByBoard.get(board.id) || [];
    const isOrderBoard = cols.some(col => {
      const key = normalizePhaseName(col.name);
      return key === "order confirmed" || key === "production" || key === "awaiting confirmation" || key === "new design request";
    });
    if (!isOrderBoard) continue;
    try {
      const merged = await ensureClientProductSteps(board.id, cols, columns);
      columnsByBoard.set(board.id, merged);
    } catch (err) {
      console.warn("[product-steps] could not add steps to client board", board.id, err.message);
    }
  }

  const prodBoard = (boards || []).find(b => normalizePhaseName(b.name) === "production floor");
  if (!prodBoard) return;
  const prodCards = (cards || []).filter(card =>
    card.board_id === prodBoard.id && card.client_id === clientId && !card.archived
  );
  for (const prod of prodCards) {
    const name = columnName(columns, prod.column_id);
    try {
      await applyProductionStep({
        productionCard: prod,
        columnName: name,
        boards,
        cards,
        columnsByBoard,
        masterColumns: columns,
      });
    } catch (err) {
      console.warn("[product-steps] could not mirror step for", prod.id, err.message);
    }
  }
}

// Production moved a job. Reflect that exact step on the client's order.
export async function mirrorFromProductionMove(productionCard, columnName) {
  if (!productionCard?.board_id || !canonicalProductStep(columnName)) return null;
  const { data: board, error: boardErr } = await serviceClient
    .from("boards").select("id, name, client_id").eq("id", productionCard.board_id).maybeSingle();
  if (boardErr) throw boardErr;
  if (!board || normalizePhaseName(board.name) !== "production floor") return null;

  const { data: allBoards, error: boardsErr } = await serviceClient
    .from("boards").select("id, name, client_id").eq("archived", false);
  if (boardsErr) throw boardsErr;
  const { data: allColumns, error: colsErr } = await serviceClient
    .from("board_columns").select("id, board_id, name, color, sort_order, wip_limit");
  if (colsErr) throw colsErr;

  const clientBoardIds = (allBoards || [])
    .filter(b => b.client_id && (!productionCard.client_id || b.client_id === productionCard.client_id))
    .map(b => b.id);
  let related = [];
  if (clientBoardIds.length) {
    let query = serviceClient.from("cards").select("*").in("board_id", clientBoardIds).eq("archived", false);
    if (productionCard.client_id) query = query.eq("client_id", productionCard.client_id);
    const { data, error } = await query;
    if (error) throw error;
    related = data || [];
  }
  const marker = (productionCard.labels || []).find(label => String(label).startsWith("handoff:"));
  const sourceId = marker ? String(marker).slice("handoff:".length) : null;
  if (sourceId && !related.some(card => card.id === sourceId)) {
    const { data: source, error } = await serviceClient.from("cards").select("*").eq("id", sourceId).maybeSingle();
    if (error) throw error;
    if (source) related.push(source);
  }

  const columnsByBoard = new Map();
  for (const col of allColumns || []) {
    const list = columnsByBoard.get(col.board_id) || [];
    list.push(col);
    columnsByBoard.set(col.board_id, list);
  }
  return applyProductionStep({
    productionCard,
    columnName,
    boards: allBoards || [],
    cards: related,
    columnsByBoard,
    masterColumns: allColumns || [],
  });
}
