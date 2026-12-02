// Ensure the shared internal boards exist in Supabase.
// Without these, the UI falls back to demo board ids (b1/b2) and cover
// photos cannot be linked to a real card row — so they vanish on refresh.
import { serviceClient } from "../supabase.js";

export const DESIGNER_BOARD_COLUMNS = [
  { name: "In Designer", color: "#64748b" },
  { name: "Designer Request", color: "#6b7280" },
  { name: "Design Revision", color: "#a855f7" },
  { name: "Design in Progress", color: "#1a5fb4" },
  { name: "Design Completed", color: "#117a4d" },
  { name: "Sent to Customer", color: "#0ea5e9" },
  { name: "Awaiting Confirmation", color: "#eab308" },
  { name: "On Hold", color: "#b46b00" },
  { name: "Cancelled", color: "#b3261e" },
  { name: "Order Confirmed", color: "#16a34a" },
];

const SYSTEM_BOARDS = [
  {
    name: "Production Floor",
    description: "Manufacturing tracking - CAD, wax, casting, polishing, QC",
    icon: "🏭",
    background: "amber",
    color: "#b46b00",
    columns: [
      { name: "Order Confirmed", color: "#16a34a" },
      { name: "Queue", color: "#6b7280" },
      { name: "CAD", color: "#1a5fb4" },
      { name: "Wax Model", color: "#a87a1e" },
      { name: "Casting", color: "#b3261e" },
      { name: "Stone Setting", color: "#6d28d9" },
      { name: "Polishing", color: "#0f766e" },
      { name: "Quality Check", color: "#1e2a5e" },
      { name: "Ready to Ship", color: "#117a4d" },
    ],
  },
  {
    name: "Designer Board",
    description: "Design studio pipeline from request through order confirm",
    icon: "🎨",
    background: "emerald",
    color: "#117a4d",
    columns: DESIGNER_BOARD_COLUMNS,
  },
];

function norm(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

async function ensureBoard(def, createdBy) {
  const { data: existing, error } = await serviceClient
    .from("boards")
    .select("id, name")
    .eq("archived", false)
    .ilike("name", def.name);
  if (error) throw error;
  let board = (existing || []).find(b => norm(b.name) === norm(def.name));
  if (!board) {
    const row = {
      name: def.name,
      description: def.description,
      icon: def.icon,
      background: def.background,
      color: def.color,
      visibility: "internal",
      created_by: createdBy || null,
    };
    const inserted = await serviceClient.from("boards").insert(row).select("id, name").single();
    if (inserted.error) throw inserted.error;
    board = inserted.data;
  }

  const { data: columns, error: colErr } = await serviceClient
    .from("board_columns")
    .select("id, name, sort_order, color")
    .eq("board_id", board.id);
  if (colErr) throw colErr;

  const byName = new Map((columns || []).map(c => [norm(c.name), c]));
  // Alias old names onto the new designer pipeline so existing cards keep a home.
  const aliases = {
    "new design request": "designer request",
    "in progress": "design in progress",
    "changes requested": "design revision",
  };

  for (let i = 0; i < def.columns.length; i++) {
    const wanted = def.columns[i];
    const key = norm(wanted.name);
    let col = byName.get(key);
    if (!col) {
      // Reuse an old column that maps to this stage.
      for (const [from, to] of Object.entries(aliases)) {
        if (to === key && byName.has(from)) {
          col = byName.get(from);
          await serviceClient.from("board_columns")
            .update({ name: wanted.name, color: wanted.color, sort_order: i })
            .eq("id", col.id);
          byName.delete(from);
          byName.set(key, { ...col, name: wanted.name, color: wanted.color, sort_order: i });
          break;
        }
      }
    }
    if (!col) {
      const inserted = await serviceClient.from("board_columns").insert({
        board_id: board.id,
        name: wanted.name,
        color: wanted.color,
        sort_order: i,
      }).select("id, name, sort_order, color").single();
      if (inserted.error) throw inserted.error;
      byName.set(key, inserted.data);
      continue;
    }
    if ((col.sort_order ?? -1) !== i || col.name !== wanted.name || col.color !== wanted.color) {
      await serviceClient.from("board_columns")
        .update({ name: wanted.name, color: wanted.color, sort_order: i })
        .eq("id", col.id);
      byName.set(key, { ...col, name: wanted.name, color: wanted.color, sort_order: i });
    }
  }
  return board;
}

export async function ensureSystemBoards(log, createdBy = null) {
  for (const def of SYSTEM_BOARDS) {
    try {
      const board = await ensureBoard(def, createdBy);
      log?.info?.({ boardId: board.id, name: board.name }, "system board ready");
    } catch (err) {
      log?.warn?.({ err: err.message, name: def.name }, "system board ensure failed");
    }
  }
}

async function findBoardByName(name) {
  const { data, error } = await serviceClient
    .from("boards")
    .select("id, name")
    .eq("archived", false)
    .ilike("name", name);
  if (error) throw error;
  return (data || []).find(b => norm(b.name) === norm(name)) || null;
}

async function designerIntakeColumn(boardId) {
  const { data, error } = await serviceClient
    .from("board_columns")
    .select("id, name, sort_order")
    .eq("board_id", boardId)
    .order("sort_order");
  if (error) throw error;
  const cols = data || [];
  const preferred = ["designer request", "in designer", "new design request", "new design", "new"];
  for (const want of preferred) {
    const hit = cols.find(c => norm(c.name) === want);
    if (hit) return hit;
  }
  return cols[0] || null;
}

async function matchingDesignerColumn(designerId, sourceColumnId) {
  const intake = await designerIntakeColumn(designerId);
  if (!sourceColumnId) return intake;
  const { data: sourceCol } = await serviceClient
    .from("board_columns")
    .select("id, name")
    .eq("id", sourceColumnId)
    .maybeSingle();
  const sourceName = norm(sourceCol?.name || "");
  if (!sourceName) return intake;

  const aliases = {
    "new design request": "designer request",
    "new design": "designer request",
    "new": "designer request",
    "in progress": "design in progress",
    "changes requested": "design revision",
    "design done": "design completed",
    "confirmed order": "order confirmed",
  };
  const want = aliases[sourceName] || sourceName;

  const { data: cols } = await serviceClient
    .from("board_columns")
    .select("id, name, sort_order")
    .eq("board_id", designerId)
    .order("sort_order");
  const hit = (cols || []).find(c => norm(c.name) === want)
    || (cols || []).find(c => norm(c.name) === sourceName);
  return hit || intake;
}

// Put an approved order onto the real Designer Board so every designer login
// sees it — not only the owner browser that kept a local "-DES" copy.
// Keeps the same stage name when possible (Design Completed stays there).
export async function placeApprovedCardOnDesignerBoard(card, log) {
  if (!card?.id) return null;
  if ((card.labels || []).some(l => String(l).startsWith("handoff:"))) return null;

  const designer = await findBoardByName("Designer Board");
  if (!designer) return null;
  if (card.board_id === designer.id) return card;

  const production = await findBoardByName("Production Floor");
  if (production && card.board_id === production.id) return null;

  const column = await matchingDesignerColumn(designer.id, card.column_id);
  if (!column) return null;

  const { data, error } = await serviceClient
    .from("cards")
    .update({
      board_id: designer.id,
      column_id: column.id,
      approval_status: "approved",
    })
    .eq("id", card.id)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  log?.info?.({ cardId: card.id, boardId: designer.id, columnId: column.id, stage: column.name }, "approved card placed on Designer Board");
  return data;
}

// Repair older approvals that stayed on a client board (owner-only local
// mirrors). Runs during bootstrap so the designer board is never empty for
// work that was already accepted.
export async function healApprovedCardsOntoDesignerBoard(log) {
  const designer = await findBoardByName("Designer Board");
  if (!designer) return 0;

  const { data: boards, error: boardErr } = await serviceClient
    .from("boards")
    .select("id, client_id, name")
    .eq("archived", false);
  if (boardErr) throw boardErr;

  const production = (boards || []).find(b => norm(b.name) === "production floor");
  const clientBoardIds = (boards || [])
    .filter(b => b.client_id && b.id !== designer.id && (!production || b.id !== production.id))
    .map(b => b.id);
  if (!clientBoardIds.length) return 0;

  const { data: cards, error } = await serviceClient
    .from("cards")
    .select("id, board_id, column_id, labels, approval_status")
    .eq("archived", false)
    .eq("approval_status", "approved")
    .in("board_id", clientBoardIds);
  if (error) throw error;

  let moved = 0;
  for (const card of cards || []) {
    try {
      const out = await placeApprovedCardOnDesignerBoard(card, log);
      if (out && out.board_id === designer.id) moved += 1;
    } catch (err) {
      log?.warn?.({ err: err.message, cardId: card.id }, "designer board heal failed");
    }
  }
  if (moved) log?.info?.({ moved }, "healed approved cards onto Designer Board");
  return moved;
}
