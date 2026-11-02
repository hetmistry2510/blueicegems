/* ===========================================
   Boards / Projects Data - Trello-style
   Augments DATA from data.js
   =========================================== */

// --- 1. Define boards ---
DATA.boards = [
  {
    id: "b1",
    name: "Custom Design Pipeline",
    description: "Main jewelry design workflow - from client request to shipping",
    icon: "💎",
    background: "navy",
    color: "#1e2a5e",
    starred: true,
    archived: false,
    visibility: "internal", // private, internal, public (client-visible)
    createdAt: "2024-01-15",
    members: ["u1","u2","u3","u4","u5","u6","u7","u8"],
    columns: [
      { id: "new",       name: "New Design",         color: "#6b7280", wipLimit: null },
      { id: "sales",     name: "Sales Approval",     color: "#b46b00", wipLimit: null },
      { id: "progress",  name: "Design in Progress", color: "#1a5fb4", wipLimit: 6 },
      { id: "done",      name: "Design Done",        color: "#117a4d", wipLimit: null },
      { id: "change",    name: "Design Changes",     color: "#b3261e", wipLimit: null },
      { id: "confirmed", name: "Confirmed Order",    color: "#6d28d9", wipLimit: null },
      { id: "shipping",  name: "Shipping Details",   color: "#0f766e", wipLimit: null },
    ],
  },
  {
    id: "b2",
    name: "Production Floor",
    description: "Manufacturing tracking - CAD, wax, casting, polishing, QC",
    icon: "🏭",
    background: "amber",
    color: "#b46b00",
    starred: true,
    archived: false,
    visibility: "internal",
    createdAt: "2024-03-20",
    // Only Owner, Sales, and HOD open this board directly. The Client sees
    // its progress reflected on their OWN board (via syncLinkedProductionCard
    // below), never by opening this shared board. Designer and Accountant
    // have no visibility into it at all - enforced in kanban.js's
    // ProjectsView.render (hides it from the boards list) and
    // BoardView.render (blocks direct navigation as a defensive backstop).
    visibleToRoles: ["owner", "sales", "hod", "production"],
    members: ["u1","u2","u4"],
    columns: [
      { id: "order_confirmed", name: "Order Confirmed", color: "#16a34a", wipLimit: null },
      { id: "queue",     name: "Queue",        color: "#6b7280", wipLimit: null },
      { id: "cad",       name: "CAD",          color: "#1a5fb4", wipLimit: 5 },
      { id: "wax",       name: "Wax Model",    color: "#a87a1e", wipLimit: 4 },
      { id: "casting",   name: "Casting",      color: "#b3261e", wipLimit: 6 },
      { id: "setting",   name: "Stone Setting", color: "#6d28d9", wipLimit: 4 },
      { id: "polishing", name: "Polishing",    color: "#0f766e", wipLimit: null },
      { id: "qc",        name: "Quality Check", color: "#1e2a5e", wipLimit: null },
      { id: "ready",     name: "Ready to Ship", color: "#117a4d", wipLimit: null },
    ],
  },
  {
    id: "b3",
    name: "Marketing Campaigns",
    description: "Photoshoots, social posts, exhibitions, ad creatives",
    icon: "📣",
    background: "purple",
    color: "#6d28d9",
    starred: false,
    archived: false,
    visibility: "internal",
    createdAt: "2024-06-10",
    members: ["u1","u2","u3"],
    columns: [
      { id: "ideas",      name: "Ideas",         color: "#6b7280", wipLimit: null },
      { id: "planning",   name: "Planning",      color: "#1a5fb4", wipLimit: null },
      { id: "production", name: "In Production", color: "#b46b00", wipLimit: 3 },
      { id: "review",     name: "Review",        color: "#b3261e", wipLimit: null },
      { id: "live",       name: "Live",          color: "#117a4d", wipLimit: null },
    ],
  },
  {
    id: "b4",
    name: "Trade Shows & Events",
    description: "Exhibition planning, booth design, lead capture",
    icon: "🎪",
    background: "rose",
    color: "#b3261e",
    starred: false,
    archived: false,
    visibility: "internal",
    createdAt: "2024-09-01",
    members: ["u1","u2","u3"],
    columns: [
      { id: "upcoming",  name: "Upcoming",   color: "#6b7280" },
      { id: "preparing", name: "Preparing",  color: "#b46b00" },
      { id: "active",    name: "Live Now",   color: "#117a4d" },
      { id: "postevent", name: "Post-Event", color: "#1a5fb4" },
    ],
  },
  {
    id: "b5",
    name: "Repairs & After-Sales",
    description: "Customer repair requests, sizing, polishing services",
    icon: "🔧",
    background: "teal",
    color: "#0f766e",
    starred: false,
    archived: false,
    visibility: "internal",
    createdAt: "2024-11-05",
    members: ["u1","u2","u7"],
    columns: [
      { id: "intake",    name: "Intake",        color: "#6b7280" },
      { id: "diagnosis", name: "Diagnosis",     color: "#1a5fb4" },
      { id: "repair",    name: "In Repair",     color: "#b46b00" },
      { id: "ready",     name: "Ready for Pickup", color: "#117a4d" },
    ],
  },
  {
    id: "b6",
    name: "Designer Board",
    description: "Approved design requests, owned by the design team - HOD assigns, designers execute",
    icon: "🎨",
    background: "emerald",
    color: "#117a4d",
    starred: true,
    archived: false,
    visibility: "internal",
    visibleToRoles: ["designer", "hod", "owner"],
    createdAt: "2025-02-01",
    members: ["u4","u5","u6","u7","u8"], // HOD + designers
    columns: [
      { id: "new_design_request",   name: "🆕 New Design Request",   color: "#6b7280", wipLimit: null },
      { id: "design_revision",      name: "🔄 Design Revision",      color: "#a855f7", wipLimit: null },
      { id: "design_in_progress",   name: "🎨 Design in Progress",   color: "#1a5fb4", wipLimit: 6 },
      { id: "design_completed",     name: "✔️ Design Completed",     color: "#117a4d", wipLimit: null },
      { id: "sent_to_customer",     name: "📤 Sent to Customer",     color: "#b46b00", wipLimit: null },
      { id: "awaiting_confirmation",name: "💳 Awaiting Confirmation",color: "#d97706", wipLimit: null },
      { id: "order_confirmed",      name: "🎉 Order Confirmed",      color: "#16a34a", wipLimit: null },
      { id: "production",           name: "🏭 Production",           color: "#a87a1e", wipLimit: null },
      { id: "quality_check",        name: "🔍 Quality Check",        color: "#0f766e", wipLimit: null },
      { id: "ready_to_ship",        name: "📦 Ready to Ship",        color: "#1a5fb4", wipLimit: null },
      { id: "shipped",              name: "🚚 Shipped",              color: "#6d28d9", wipLimit: null },
      { id: "delivered",            name: "✅ Delivered",            color: "#117a4d", wipLimit: null },
      { id: "on_hold",              name: "⏸️ On Hold",              color: "#eab308", wipLimit: null },
      { id: "cancelled",            name: "❌ Cancelled",            color: "#b3261e", wipLimit: null },
    ],
  },
];

// Helper: resolve the Designer Board wherever it's needed.
// Self-healing: a live refresh replaces DATA.boards with real Supabase rows,
// which wipes this board out (it isn't a real backend board). Re-add it if missing.
function _ensureDesignerBoardExists() {
  let board = DATA.boards.find(b => b.name === "Designer Board");
  if (!board) {
    board = {
      id: "b6",
      name: "Designer Board",
      description: "Approved design requests, owned by the design team - HOD assigns, designers execute",
      icon: "🎨", background: "emerald", color: "#117a4d",
      starred: true, archived: false, visibility: "internal",
      visibleToRoles: ["designer", "hod", "owner"],
    createdAt: "2025-02-01",
      members: ["u4","u5","u6","u7","u8"],
      columns: [
        { id: "new_design_request",    name: "🆕 New Design Request",    color: "#6b7280", wipLimit: null },
        { id: "design_revision",       name: "🔄 Design Revision",       color: "#a855f7", wipLimit: null },
        { id: "design_in_progress",    name: "🎨 Design in Progress",    color: "#1a5fb4", wipLimit: 6 },
        { id: "design_completed",      name: "✔️ Design Completed",      color: "#117a4d", wipLimit: null },
        { id: "sent_to_customer",      name: "📤 Sent to Customer",      color: "#b46b00", wipLimit: null },
        { id: "awaiting_confirmation", name: "💳 Awaiting Confirmation", color: "#d97706", wipLimit: null },
        { id: "order_confirmed",       name: "🎉 Order Confirmed",       color: "#16a34a", wipLimit: null },
        { id: "production",            name: "🏭 Production",            color: "#a87a1e", wipLimit: null },
        { id: "quality_check",         name: "🔍 Quality Check",         color: "#0f766e", wipLimit: null },
        { id: "ready_to_ship",         name: "📦 Ready to Ship",         color: "#1a5fb4", wipLimit: null },
        { id: "shipped",               name: "🚚 Shipped",               color: "#6d28d9", wipLimit: null },
        { id: "delivered",             name: "✅ Delivered",             color: "#117a4d", wipLimit: null },
        { id: "on_hold",               name: "⏸️ On Hold",               color: "#eab308", wipLimit: null },
        { id: "cancelled",             name: "❌ Cancelled",             color: "#b3261e", wipLimit: null },
      ],
    };
    DATA.boards.push(board);
  }
  return board;
}

// Helper: resolve the Designer Board wherever it's needed (self-heals after
// a live-data refresh wipes DATA.boards). Card restoration for this board is
// handled entirely by client-portal.js's rehydrateDesignerBoardLinks(), which
// is called explicitly (with no arguments) from bootstrap.js right after
// every live-data refresh - this function intentionally does NOT call it,
// to avoid a duplicate/conflicting implementation living in two files.
function getDesignerBoard() {
  return _ensureDesignerBoardExists();
}

// One board for the owner. It is not stored in the database: a live refresh
// replaces DATA.boards, and this puts the board back, the same way the
// Designer Board survives that refresh. Every column is one step of an
// order, from the first request through delivery.
const OWNER_ORDER_PHASES = [
  { name: "New Design Request",    color: "#6b7280" },
  { name: "Design Revision",       color: "#f59e0b" },
  { name: "Design in Progress",    color: "#8b5cf6" },
  { name: "Design Completed",      color: "#22c55e" },
  { name: "Sent to Customer",      color: "#0ea5e9" },
  { name: "Awaiting Confirmation", color: "#eab308" },
  { name: "Order Confirmed",       color: "#16a34a" },
  { name: "Queue",                 color: "#6b7280" },
  { name: "CAD",                   color: "#1a5fb4" },
  { name: "Wax Model",             color: "#a87a1e" },
  { name: "Casting",               color: "#b3261e" },
  { name: "Stone Setting",         color: "#6d28d9" },
  { name: "Polishing",             color: "#0f766e" },
  { name: "Quality Check",         color: "#1e2a5e" },
  { name: "Ready to Ship",         color: "#2563eb" },
  { name: "Shipped",               color: "#1a5fb4" },
  { name: "Delivered",             color: "#117a4d" },
  { name: "On Hold",               color: "#b46b00" },
  { name: "Cancelled",             color: "#b3261e" },
];

// Older boards use shorter names for the same step.
const OWNER_PHASE_ALIASES = {
  "new design": "new design request",
  "design changes": "design revision",
  "design done": "design completed",
  "sales approval": "awaiting confirmation",
  "confirmed order": "order confirmed",
  "shipping details": "shipped",
  "shipping": "shipped",
};

const OWNER_ORDER_SKIP_BOARDS = new Set([
  "marketing campaigns",
  "trade shows & events",
  "repairs & after-sales",
]);

function _ownerStaffIds() {
  return (DATA.users || [])
    .filter(u => {
      const role = String(u.roleId || u.role || "").toLowerCase();
      return role && role !== "client";
    })
    .map(u => u.id);
}

function isOwnerOrdersBoard(board) {
  return !!(board && (board.ownerOrders || board.id === "b-owner-orders"));
}

function _ensureOwnerOrdersBoardExists() {
  if (!Array.isArray(DATA.boards)) DATA.boards = [];
  let board = DATA.boards.find(b => b && (b.ownerOrders || b.id === "b-owner-orders"));
  if (!board) {
    board = {
      id: "b-owner-orders",
      name: "All Orders",
      description: "Every client order in one place: client details, members, and every step.",
      icon: "👑",
      background: "gold",
      color: "#8a6a2f",
      starred: true,
      archived: false,
      visibility: "private",
      ownerOrders: true,
      visibleToRoles: ["owner"],
      createdAt: "2026-01-01",
      members: [],
      columns: OWNER_ORDER_PHASES.map((step, i) => ({
        id: "oo-" + (i + 1),
        name: step.name,
        color: step.color,
        wipLimit: null,
      })),
    };
    DATA.boards.unshift(board);
  }
  board.ownerOrders = true;
  board.visibleToRoles = ["owner"];
  board.members = _ownerStaffIds();
  if (!board.columns || !board.columns.length) {
    board.columns = OWNER_ORDER_PHASES.map((step, i) => ({
      id: "oo-" + (i + 1),
      name: step.name,
      color: step.color,
      wipLimit: null,
    }));
  }
  return board;
}

function getOwnerOrdersBoard() {
  return _ensureOwnerOrdersBoardExists();
}

// The step this order is actually on, named the way the owner board names it.
function ownerOrderPhaseKey(card) {
  const col = typeof getBoardColumn === "function" ? getBoardColumn(card.boardId, card.status) : null;
  let key = normalizeBoardColumnName(col?.name || "");
  if (typeof PRODUCTION_TO_CLIENT_PHASE_NAME !== "undefined" && PRODUCTION_TO_CLIENT_PHASE_NAME[key]) {
    key = normalizeBoardColumnName(PRODUCTION_TO_CLIENT_PHASE_NAME[key]);
  }
  if (card.productStep && (key === "production" || !key)) {
    key = normalizeBoardColumnName(card.productStep);
  }
  return OWNER_PHASE_ALIASES[key] || key;
}

function ownerOrderDisplayColumnId(card, board) {
  const main = board || getOwnerOrdersBoard();
  const key = ownerOrderPhaseKey(card);
  const match = (main.columns || []).find(col => normalizeBoardColumnName(col.name) === key);
  return (match || main.columns?.[0] || {}).id || null;
}

// Column on the order's own board that matches a column on the owner board.
// Moving a card on the owner board updates that real column.
function ownerOrdersHomeColumn(card, ownerColId) {
  const main = getOwnerOrdersBoard();
  const target = (main.columns || []).find(col => col.id === ownerColId);
  const home = card ? getBoard(card.boardId) : null;
  if (!target || !home) return null;
  const want = normalizeBoardColumnName(target.name);
  const names = [want];
  Object.entries(OWNER_PHASE_ALIASES).forEach(([from, to]) => {
    if (to === want) names.push(from);
  });
  const workshop = ["queue", "cad", "wax model", "casting", "stone setting", "polishing", "quality check", "ready to ship"];
  if (workshop.includes(want)) names.push("production");
  if (typeof PRODUCTION_TO_CLIENT_PHASE_NAME !== "undefined") {
    Object.entries(PRODUCTION_TO_CLIENT_PHASE_NAME).forEach(([prodName, clientName]) => {
      if (normalizeBoardColumnName(clientName) === want) names.push(prodName);
    });
  }
  for (const name of names) {
    const hit = (home.columns || []).find(col => normalizeBoardColumnName(col.name) === name);
    if (hit) return hit.id;
  }
  return null;
}

function _isOwnerOrderSourceBoard(board, mainId) {
  if (!board || board.archived || board.id === mainId || board.ownerOrders) return false;
  const name = String(board.name || "").trim().toLowerCase();
  if (OWNER_ORDER_SKIP_BOARDS.has(name)) return false;
  if (board.clientId) return true;
  return name === "custom design pipeline" || name === "designer board" || name === "production floor";
}

// One card per order, drawn on the matching step. The copy is for display.
// The order itself stays on its own board.
function cardsForOwnerOrders(board) {
  const main = board || getOwnerOrdersBoard();
  if (!main) return [];
  const byId = new Map((DATA.boards || []).map(b => [b.id, b]));
  const candidates = (DATA.cards || []).filter(c => {
    if (!c || c.archived || !c.clientId) return false;
    return _isOwnerOrderSourceBoard(byId.get(c.boardId), main.id);
  });
  const ids = new Set(candidates.map(c => c.id));
  const unique = candidates.filter(c => {
    if (c.sourceCardId && ids.has(c.sourceCardId)) return false;
    if (String(c.id).endsWith("-DES")) {
      const src = c.sourceCardId || String(c.id).slice(0, -4);
      if (ids.has(src)) return false;
    }
    const homeName = String(byId.get(c.boardId)?.name || "").trim().toLowerCase();
    if ((homeName === "production floor" || homeName === "designer board") && c.linkedCardId && ids.has(c.linkedCardId) && c.linkedCardId !== c.id) {
      return false;
    }
    return true;
  });
  return unique.map(c => {
    const status = ownerOrderDisplayColumnId(c, main);
    if (!status || c.boardId === main.id) return c;
    return {
      ...c,
      boardId: main.id,
      status,
      _realBoardId: c.boardId,
      _realStatus: c.status,
      _ownerView: true,
    };
  });
}

// Helper: resolve the Production Floor board wherever it's needed. Same
// self-healing problem as the Designer Board above - a live-data refresh
// (bootstrap.js's mapBoards) replaces DATA.boards wholesale with real
// Supabase rows whose `id` is a backend UUID, not the hardcoded "b2" this
// file was written against. Every hand-off/sync function used to call
// getBoard("b2") directly, which silently returned undefined the moment
// live data loaded - handOffToProductionFloor() bailed out on its very
// first guard clause, so a client confirming an order never actually
// produced a card on Production Floor, even though nothing errored.
// Resolving by NAME instead (like getDesignerBoard() already does) means
// this keeps working whether "Production Floor" is the hardcoded demo
// board or a real backend board with its own UUID; a hardcoded fallback
// is only created if no such board exists at all.
function _ensureProductionFloorBoardExists() {
  let board = DATA.boards.find(b => b.name === "Production Floor");
  if (board && !board.visibleToRoles) {
    board.visibleToRoles = ["owner", "sales", "hod", "production"];
  }
  if (board && !(board.columns || []).some(col => normalizeBoardColumnName(col.name) === "order confirmed")) {
    board.columns = board.columns || [];
    board.columns.unshift({ id: "order_confirmed", name: "Order Confirmed", color: "#16a34a", wipLimit: null });
  }
  if (!board) {
    board = {
      id: "b2",
      name: "Production Floor",
      description: "Manufacturing tracking - CAD, wax, casting, polishing, QC",
      icon: "🏭", background: "amber", color: "#b46b00",
      starred: true, archived: false, visibility: "internal",
      createdAt: "2024-03-20",
      visibleToRoles: ["owner", "sales", "hod", "production"],
      members: ["u1","u2","u4"],
      columns: [
        { id: "order_confirmed", name: "Order Confirmed", color: "#16a34a", wipLimit: null },
        { id: "queue",     name: "Queue",        color: "#6b7280", wipLimit: null },
        { id: "cad",       name: "CAD",          color: "#1a5fb4", wipLimit: 5 },
        { id: "wax",       name: "Wax Model",    color: "#a87a1e", wipLimit: 4 },
        { id: "casting",   name: "Casting",      color: "#b3261e", wipLimit: 6 },
        { id: "setting",   name: "Stone Setting", color: "#6d28d9", wipLimit: 4 },
        { id: "polishing", name: "Polishing",    color: "#0f766e", wipLimit: null },
        { id: "qc",        name: "Quality Check", color: "#1e2a5e", wipLimit: null },
        { id: "ready",     name: "Ready to Ship", color: "#117a4d", wipLimit: null },
      ],
    };
    DATA.boards.push(board);
  }
  return board;
}
function getProductionFloorBoard() {
  return _ensureProductionFloorBoardExists();
}

function normalizeBoardColumnName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function findMatchingBoardColumn(sourceBoard, targetBoard, sourceColumnId) {
  if (!sourceBoard || !targetBoard) return null;
  const sourceCol = sourceBoard.columns?.find(col => col.id === sourceColumnId);
  const normalizedTarget = normalizeBoardColumnName(sourceCol?.name || "");
  if (!normalizedTarget) return null;

  const exactMatch = targetBoard.columns?.find(col => normalizeBoardColumnName(col.name) === normalizedTarget);
  if (exactMatch) return exactMatch;

  const fallback = targetBoard.columns?.find(col => normalizeBoardColumnName(col.name) === normalizeBoardColumnName("Design in Progress"));
  return fallback || targetBoard.columns?.[0] || null;
}

function findLinkedCard(card) {
  if (!card) return null;
  return DATA.cards.find(c =>
    c.id === card.linkedCardId ||
    c.linkedCardId === card.id ||
    c.sourceCardId === card.id ||
    c.id === card.designCardId
  ) || null;
}

// Explicit allowlist: ONLY these Designer-Board phases are ever mirrored
// onto the Client Board. Anything not in this list - most importantly
// "Sent to Customer", which is a Designer-internal phase - is skipped
// entirely, leaving the client's last synced phase exactly as it was.
// This is intentionally an allowlist (not a denylist) so any future/unknown
// Designer phase is safe-by-default: it simply won't sync until explicitly
// added here, rather than syncing unexpectedly.
const CLIENT_SYNC_ALLOWED_PHASES = [
  "new design request",
  "design revision",
  "design in progress",
  "design completed",
  "order confirmed",
].map(normalizeBoardColumnName);

function isClientSyncAllowedPhase(columnName) {
  return CLIENT_SYNC_ALLOWED_PHASES.includes(normalizeBoardColumnName(columnName));
}

// The designer confirms the order, and that finishes her work. Order
// Confirmed stays on her board. Every column after it (production, QC,
// shipping, delivery) is hidden, including names that do not match this
// list but sit after the confirm column on the same board.
function isOrderConfirmedPhase(columnName) {
  const n = normalizeBoardColumnName(columnName);
  return n === "order confirmed" || n === "confirmed order";
}

function isDesignerSidePhase(columnName) {
  const n = normalizeBoardColumnName(columnName);
  return n === "on hold" || n === "cancelled" || n === "canceled";
}

const DESIGNER_POST_CONFIRM_PHASES = [
  "production",
  "in production",
  "quality check",
  "ready to ship",
  "shipped",
  "shipping",
  "shipping details",
  "delivered",
  "queue",
  "cad",
  "wax model",
  "casting",
  "stone setting",
  "polishing",
].map(normalizeBoardColumnName);

function isDesignerPostConfirmPhase(columnName) {
  return DESIGNER_POST_CONFIRM_PHASES.includes(normalizeBoardColumnName(columnName));
}

// True when this column is past the designer's last step. On Hold and
// Cancelled stay available. Order Confirmed itself stays visible.
function columnIsAfterOrderConfirm(columns, col) {
  if (!col) return false;
  if (isDesignerSidePhase(col.name) || isOrderConfirmedPhase(col.name)) return false;
  const list = columns || [];
  const confirmIdx = list.findIndex(c => isOrderConfirmedPhase(c.name));
  if (confirmIdx >= 0) {
    const idx = list.findIndex(c => c.id === col.id);
    if (idx > confirmIdx) return true;
    if (idx >= 0 && idx < confirmIdx) return false;
  }
  return isDesignerPostConfirmPhase(col.name);
}

function isDesignerFinishedPhase(columnName) {
  return isDesignerPostConfirmPhase(columnName);
}

function designerSelectableColumns(columns, currentId) {
  const list = columns || [];
  return list.filter(col => col.id === currentId || !columnIsAfterOrderConfirm(list, col));
}

// Production Floor steps are mirrored onto the client board one-for-one
// (Queue, CAD, Wax Model, Casting, Stone Setting, Polishing, ...) so the
// client can see exactly where the product is. Older client boards that
// still have a single "Production" column fall back to that column.
//
// IMPORTANT: keyed by normalized column NAME, not id. Column ids here
// ("cad", "wax", "queue"...) only exist in this file's hardcoded demo
// seed - the moment live data loads, bootstrap.js's mapBoards() replaces
// every column with the real backend row, whose `id` is a database UUID
// (see mapBoards: `id: c.id`). A map keyed by the old literal ids matched
// nothing once live, so every Production Floor move past "Order Confirmed"
// silently failed to sync to the client's board (syncLinkedProductionCard
// returned null before doing anything) - same class of bug already fixed
// for board ids via getProductionFloorBoard() resolving by name instead of
// the hardcoded "b2". Names are stable across demo and live data; ids are not.
const PRODUCTION_TO_CLIENT_PHASE_NAME = {
  "order confirmed": "Order Confirmed",
  "queue":            "Queue",
  "cad":              "CAD",
  "wax model":        "Wax Model",
  "casting":          "Casting",
  "stone setting":    "Stone Setting",
  "polishing":        "Polishing",
  "quality check":    "Quality Check",
  "ready to ship":    "Ready to Ship",
};

// Boards created before each product step had its own column.
const PRODUCTION_COLLAPSED_PHASE = {
  "queue":         "Production",
  "cad":           "Production",
  "wax model":     "Production",
  "casting":       "Production",
  "stone setting": "Production",
  "polishing":     "Production",
};

// Production Floor → Client direction. The production team (Owner/Sales/
// HOD - the only roles with access to this board) advances a design
// through manufacturing steps, and the client's own board reflects that
// progress automatically.
//
// IMPORTANT: client boards in the wild come in two different shapes, and
// this has to work for both:
//   1. Boards created from CLIENT_ORDER_PHASES (client-portal.js) collapse
//      every manufacturing step into one "🏭 Production" column.
//   2. Older/other client boards mirror Production Floor's granular steps
//      directly - they already have their OWN "CAD", "Wax Model", "Casting"
//      columns with the exact same names, no collapsing at all. (Confirmed
//      against a real board: "Indi Jewels Board" has Order Confirmed → CAD
//      → Wax Model → Casting → Stone Setting, not a single Production
//      column.) A version of this function that only ever looked for
//      "Production" found nothing on boards shaped like #2 and silently
//      did nothing - the exact bug being fixed here.
// So: try an exact same-name match first (handles shape #2), and only fall
// back to the collapsed phase name (handles shape #1) if no exact column
// exists on the target board.
function syncLinkedProductionCard(card, board, column, options = {}) {
  const linked = findLinkedCard(card);
  if (!linked || !column) return null;

  // The Production Floor card's linked card IS the client's own card
  // (handOffToProductionFloor sets productionCard.linkedCardId = the
  // client card's id directly) - so its current boardId is already the
  // right sync target, no clientBoardId lookup needed.
  const targetBoard = getBoard(linked.boardId);
  if (!targetBoard) return null;

  let targetColumn = targetBoard.columns?.find(
    col => normalizeBoardColumnName(col.name) === normalizeBoardColumnName(column.name)
  );

  if (!targetColumn) {
    const clientPhaseName = PRODUCTION_TO_CLIENT_PHASE_NAME[normalizeBoardColumnName(column.name)];
    if (clientPhaseName) {
      targetColumn = targetBoard.columns?.find(
        col => normalizeBoardColumnName(col.name) === normalizeBoardColumnName(clientPhaseName)
      );
    }
  }

  if (!targetColumn) {
    const collapsed = PRODUCTION_COLLAPSED_PHASE[normalizeBoardColumnName(column.name)];
    if (collapsed) {
      targetColumn = targetBoard.columns?.find(
        col => normalizeBoardColumnName(col.name) === normalizeBoardColumnName(collapsed)
      );
    }
  }

  if (!targetColumn) return null;

  linked.status = targetColumn.id;
  linked.activity = linked.activity || [];
  linked.activity.unshift({ time: "just now", text: options.activityText || `Production update: ${column.name}` });

  if (typeof isLiveMode === "function" && isLiveMode()) {
    if (linked.dbId && typeof isUuid === "function" && isUuid(targetBoard.id) && isUuid(targetColumn.id)) {
      API.cards.move(linked.dbId, { boardId: targetBoard.id, columnId: targetColumn.id })
        .catch(e => console.warn("[syncLinkedProductionCard] backend move failed, saved locally only:", e.message));
    }
  }

  if (typeof persistClientOrderDecision === "function") persistClientOrderDecision(linked.id);
  if (typeof notifyClientOfCardPhaseChange === "function") notifyClientOfCardPhaseChange(linked, targetBoard, targetColumn);

  return { linked, targetBoard, targetColumn };
}

// Client → Production Floor direction (the other half of the two-way sync).
// Keyed by NORMALIZED client phase name rather than column id, because each
// client board is created fresh per-client with randomly generated column
// ids (see createClientBoard) - only the names are stable across boards.
// "Production" is a many-to-one collapse of six granular manufacturing
// columns on the Production Floor side, so reverse-syncing FROM "Production"
// can only land on "Queue" (the first of those six) - there's no way to
// know which specific sub-step the client meant. "Shipped" and "Delivered"
// have no Production Floor equivalent at all (that board's flow ends at
// Ready to Ship), so those two simply don't reverse-sync - safe no-op,
// same reasoning as every other unmapped-phase case in this file.
//
// IMPORTANT: the VALUES here are the target Production Floor column's
// NAME, not id - same reasoning as PRODUCTION_TO_CLIENT_PHASE_NAME above.
// Once live data loads, Production Floor's own column ids ("order_confirmed",
// "queue", "qc", "ready"...) are replaced with backend UUIDs, so matching
// by id here failed silently the same way the forward direction did.
const CLIENT_TO_PRODUCTION_COLUMN_NAME = {
  "order confirmed": "Order Confirmed",
  "production":       "Queue",
  "quality check":    "Quality Check",
  "ready to ship":    "Ready to Ship",
};

function syncLinkedClientCardToProduction(card, column, options = {}) {
  const productionFloorBoard = getProductionFloorBoard();
  const linked = findLinkedCard(card);
  // Only meaningful once the design has actually reached the Production
  // Floor board - before "Order Confirmed", `linked` is still the Designer
  // Board card, which this function has nothing to do with.
  if (!linked || !column || !productionFloorBoard || linked.boardId !== productionFloorBoard.id) return null;

  const targetBoard = productionFloorBoard;

  // Same dual-strategy match as syncLinkedProductionCard above: try an
  // exact same-name column first (client board already has its own "CAD",
  // "Casting", etc.), and only fall back to the collapsed phase name for
  // client boards that only have a single "Production" bucket.
  let targetColumn = targetBoard.columns?.find(
    col => normalizeBoardColumnName(col.name) === normalizeBoardColumnName(column.name)
  );

  if (!targetColumn) {
    const prodColName = CLIENT_TO_PRODUCTION_COLUMN_NAME[normalizeBoardColumnName(column.name)];
    if (prodColName) {
      targetColumn = targetBoard.columns?.find(
        col => normalizeBoardColumnName(col.name) === normalizeBoardColumnName(prodColName)
      );
    }
  }

  if (!targetBoard || !targetColumn) return null;

  linked.status = targetColumn.id;
  linked.activity = linked.activity || [];
  linked.activity.unshift({ time: "just now", text: options.activityText || `Client Board updated phase: ${column.name}` });

  if (typeof persistProductionCardStatus === "function") persistProductionCardStatus(linked);

  if (typeof isLiveMode === "function" && isLiveMode()) {
    if (linked.dbId && typeof isUuid === "function" && isUuid(targetBoard.id) && isUuid(targetColumn.id)) {
      API.cards.move(linked.dbId, { boardId: targetBoard.id, columnId: targetColumn.id })
        .catch(e => console.warn("[syncLinkedClientCardToProduction] backend move failed, saved locally only:", e.message));
    }
  }

  return { linked, targetBoard, targetColumn };
}

function syncLinkedClientCard(card, board, column, options = {}) {
  // Production Floor drives a different phase map onto the client (see
  // above) - route through that instead of the Designer-oriented allowlist
  // below, which doesn't know about manufacturing-step column names.
  const _productionFloorBoard = getProductionFloorBoard();
  if (board && _productionFloorBoard && board.id === _productionFloorBoard.id) {
    return syncLinkedProductionCard(card, board, column, options);
  }

  const linked = findLinkedCard(card);
  if (!linked) return null;

  // Two-way sync, other half: once the design has reached the Production
  // Floor board, a phase move on the CLIENT'S own board (Production /
  // Quality Check / Ready to Ship) should sync onward to Production Floor
  // too. This must be checked before the Designer-oriented allowlist below,
  // because those production-facing phase names ("Production", "Quality
  // Check"...) aren't part of that allowlist and would otherwise just be
  // silently ignored.
  if (_productionFloorBoard && linked.boardId === _productionFloorBoard.id) {
    return syncLinkedClientCardToProduction(card, column, options);
  }

  // Gate on the phase FIRST, before touching anything - "Sent to Customer"
  // (and any other phase not on the allowlist) must leave the client's
  // currently-synced phase completely untouched, not overwrite or clear it.
  if (!column || !isClientSyncAllowedPhase(column.name)) {
    return null;
  }

  // IMPORTANT: `linked.boardId` (the board the OTHER card is actually
  // sitting on right now) must win here, not `linked.clientBoardId`.
  // clientBoardId is set on BOTH sides of a link (it just records "which
  // client board this design belongs to"), so it's always truthy and used
  // to always win this `||` chain regardless of which side moved. That was
  // correct for Designer → Client moves (linked = client card, whose
  // clientBoardId IS the client board - the right target) but silently
  // wrong for Client → Designer moves (linked = Designer Board card, whose
  // clientBoardId is still the CLIENT board, not the Designer Board) - so a
  // client moving their card to e.g. "Order Confirmed" retargeted the
  // Designer's card back onto the client's own board instead of updating it
  // on the Designer Board, and the Designer never saw the phase change.
  const targetBoardId = linked.boardId || linked.clientBoardId || card.clientBoardId || card.boardId;
  const targetBoard = getBoard(targetBoardId);
  if (!targetBoard) return null;

  const targetColumn = findMatchingBoardColumn(board, targetBoard, column.id);
  if (!targetColumn) return null;

  linked.boardId = targetBoard.id;
  linked.status = targetColumn.id;
  linked.activity = linked.activity || [];
  linked.activity.unshift({ time: "just now", text: options.activityText || `Updated to ${column.name}` });
  linked.approvalStatus = linked.approvalStatus || card.approvalStatus || "approved";

  // Persist to the backend using the linked card's own database id - this
  // is the actual client-facing order, so the phase must be saved
  // server-side to survive a refresh, re-login, or switching boards, not
  // just live in this browser's memory. Guarded against missing ids or
  // non-UUID board/column ids (e.g. local-only demo data) so this can never
  // trigger a 500 from the backend's UUID validation.
  if (typeof isLiveMode === "function" && isLiveMode()) {
    if (linked.dbId && typeof isUuid === "function" && isUuid(targetBoard.id) && isUuid(targetColumn.id)) {
      API.cards.move(linked.dbId, { boardId: targetBoard.id, columnId: targetColumn.id })
        .catch(e => console.warn("[syncLinkedClientCard] backend move failed for linked card, saved locally only:", e.message));
    } else {
      console.warn("[syncLinkedClientCard] skipping backend save - missing dbId or non-UUID ids",
        { dbId: linked.dbId, boardId: targetBoard.id, columnId: targetColumn.id });
    }
  }

  // Persist the client card's new board/column so this survives a page
  // reload - same mechanism already used for approve/reject decisions.
  if (typeof persistClientOrderDecision === "function") {
    persistClientOrderDecision(linked.id);
  }

  // Also refresh the saved Designer Board link with the card's current
  // (post-move) phase - persistDesignerBoardLink was previously only ever
  // called once, at initial approval, so without this the Designer Board's
  // own card would keep reverting to its original phase after every refresh.
  //
  // persistDesignerBoardLink(sourceCard, designerCard) always expects the
  // CLIENT-side card first and the DESIGNER-side mirror card second.
  // syncLinkedClientCard is symmetric - `card` is whichever side actually
  // moved, so `linked` is the client card when the Designer moved it, but
  // the DESIGNER card when the Client moved it. Blindly calling
  // persistDesignerBoardLink(linked, card) assumed `linked` was always the
  // client card, which is only true for Designer → Client moves. For
  // Client → Designer moves (e.g. a client dragging their own order to
  // "Order Confirmed") this passed the two cards in swapped positions,
  // saving a corrupted link record (the client's board/column id stored as
  // the "designer" status, keyed by the designer card's id instead of the
  // client card's id) - so on the next refresh, rehydrateDesignerBoardLinks()
  // rebuilt the Designer Board card with the wrong board/column and it
  // disappeared from the Designer's "Order Confirmed" column. The mirror
  // card is always identifiable by having sourceCardId set (see
  // ensureDesignerBoardCard) - use that to orient correctly, same as the
  // designerSideCard/clientSideCard check just below for the production
  // hand-off.
  if (typeof persistDesignerBoardLink === "function") {
    const designerSideCard = card.sourceCardId ? card : (linked.sourceCardId ? linked : null);
    const clientSideCard = card.sourceCardId ? linked : card;
    if (designerSideCard) persistDesignerBoardLink(clientSideCard, designerSideCard);
  }

  if (typeof notifyClientOfCardPhaseChange === "function") {
    notifyClientOfCardPhaseChange(linked, targetBoard, targetColumn);
  }

  // "Order Confirmed" is the last phase that ever syncs between Client and
  // Designer. The moment it's reached, hand the design off to Production
  // Floor → its "Order Confirmed" column. From here on, the Designer is no
  // longer involved with this specific design - Production Floor takes
  // over, and the Client's board mirrors Production Floor instead of the
  // Designer Board going forward.
  if (normalizeBoardColumnName(column.name) === normalizeBoardColumnName("Order Confirmed")) {
    if (typeof handOffToProductionFloor === "function") {
      // syncLinkedClientCard is symmetric - either the Designer or the
      // Client can be the one who triggered this move, so `card`/`linked`
      // don't reliably map to "designer card"/"client card" positionally.
      // The mirror/designer card is always the one with sourceCardId set
      // (see ensureDesignerBoardCard) - use that to orient correctly.
      const designerSideCard = card.sourceCardId ? card : (linked.sourceCardId ? linked : null);
      const clientSideCard = card.sourceCardId ? linked : card;
      handOffToProductionFloor(clientSideCard, designerSideCard);
    }
  }

  return { linked, targetBoard, targetColumn };
}

// One-time hand-off: once a design reaches "Order Confirmed", a copy is
// placed on Production Floor's "Order Confirmed" column. The client still
// tracks the original. Confirming is the designer's last step, so every
// phase after it is hidden on her board. The production copy is flagged
// hiddenFromDesigner.
function handOffToProductionFloor(sourceCard, designerCard) {
  if (!sourceCard) return null;
  const productionBoard = getProductionFloorBoard(); // "Production Floor"
  if (!productionBoard) return null;
  if (sourceCard.boardId === productionBoard.id) return null;
  const targetColumn = productionBoard.columns.find(col => normalizeBoardColumnName(col.name) === normalizeBoardColumnName("Order Confirmed"))
    || productionBoard.columns[0];
  if (!targetColumn) return null;

  const marker = sourceCard.dbId ? `handoff:${sourceCard.dbId}` : null;
  const productionCardId = (sourceCard.id || "CARD") + "-PROD";
  let productionCard = DATA.cards.find(c => c.id === productionCardId)
    || (marker ? DATA.cards.find(c => c.boardId === productionBoard.id && (c.labels || []).includes(marker)) : null);

  const productionData = {
    id: productionCard?.id || productionCardId,
    // Never reuse the client's dbId. Dragging this copy used to move the
    // client's real order off their board. The server creates its own row
    // when the order is confirmed; this local copy is only for the current
    // session until that row loads.
    dbId: productionCard?.dbId && productionCard.dbId !== sourceCard.dbId ? productionCard.dbId : null,
    boardId: productionBoard.id,
    status: productionCard?.status && productionBoard.columns.some(col => col.id === productionCard.status)
      ? productionCard.status
      : targetColumn.id,
    sourceCardId: sourceCard.id,
    linkedCardId: sourceCard.id,
    clientBoardId: sourceCard.boardId,
    title: sourceCard.title,
    description: sourceCard.description,
    clientId: sourceCard.clientId,
    clientName: sourceCard.clientName,
    priority: sourceCard.priority,
    metal: sourceCard.metal,
    icon: sourceCard.icon,
    labels: marker ? [marker, ...(sourceCard.labels || []).filter(l => l !== marker)] : (sourceCard.labels || []),
    budget: sourceCard.budget,
    dueDate: sourceCard.dueDate,
    approvalStatus: "approved",
    accepted: true,
    archived: false,
    assignees: [], // never auto-assigned to a designer - this is now production territory
    hiddenFromDesigner: true,
    coverImage: sourceCard.coverImage || null,
    voiceNote: sourceCard.voiceNote || null,
    voiceFileId: sourceCard.voiceFileId || null,
    voiceNotes: Array.isArray(sourceCard.voiceNotes) ? sourceCard.voiceNotes.map(v => ({ ...v })) : [],
    attachments: sourceCard.attachments || [],
    comments: sourceCard.comments || [],
    orderDetails: sourceCard.orderDetails || null,
  };

  if (productionCard) {
    sourceCard.linkedCardId = productionCard.id;
    return productionCard;
  }

  productionData.activity = [{ time: "just now", text: `Order ${sourceCard.id} confirmed - handed off to Production Floor` }];
  DATA.cards.push(productionData);
  productionCard = DATA.cards[DATA.cards.length - 1];
  bringCardToColumnTop(productionCard);

  // Repoint the client's card at Production Floor - the Designer Board is
  // no longer part of this design's future, so future lookups (findLinkedCard)
  // should resolve to the Production Floor card, not the old Designer card.
  sourceCard.linkedCardId = productionCard.id;

  // Confirming the order is the designer's last step. The card stays on
  // the client board, a copy goes to Production Floor, and she does not
  // see Production, Quality Check, shipping, or delivery.
  if (designerCard && designerCard !== sourceCard) {
    designerCard.activity = designerCard.activity || [];
    designerCard.activity.unshift({ time: "just now", text: "Order confirmed - handed off to Production Floor. Design work is complete." });
  }

  if (typeof persistProductionHandoff === "function") {
    persistProductionHandoff(sourceCard, productionCard);
  }
  if (typeof notifyRoles === "function") {
    notifyRoles(["production"], {
      title: "Order confirmed",
      text: `"${sourceCard.title}" (${sourceCard.id}) is on Production Floor, ready to start`,
      cardId: productionCard.id,
      clientId: sourceCard.clientId || null,
      type: "production",
      level: "info",
    });
  }

  return productionCard;
}

// Call after any move into "Order Confirmed", including cards that have no
// designer/client link. syncLinkedClientCard also calls the hand-off; running
// it twice is safe because the production copy is matched by id.
function maybeHandOffConfirmedOrder(card, column) {
  if (!card || !column || !isOrderConfirmedPhase(column.name)) return null;
  const productionBoard = typeof getProductionFloorBoard === "function" ? getProductionFloorBoard() : null;
  if (productionBoard && card.boardId === productionBoard.id) return null;
  const source = card.sourceCardId
    ? ((DATA.cards || []).find(c => c.id === card.sourceCardId) || card)
    : card;
  if (productionBoard && source.boardId === productionBoard.id) return null;
  const designer = card.sourceCardId
    ? card
    : (DATA.cards || []).find(c => c.sourceCardId === source.id && c.id !== source.id && !c.hiddenFromDesigner) || null;
  return handOffToProductionFloor(source, designer);
}

function ensureDesignerBoardCard(card, options = {}) {
  if (!card) return null;

  const designerBoard = (typeof getDesignerBoard === "function") ? getDesignerBoard() : null;
  if (!designerBoard) return null;

  const targetColumnId = designerBoard.columns?.[0]?.id || null;
  if (!targetColumnId) return null;

  const fromBoard = (typeof getBoard === "function") ? getBoard(card.boardId) : null;
  const approverName = options.approverName || "System";
  const activityText = options.activityText || `Approved by ${approverName} - moved to ${designerBoard.name}`;

  let designerCard = DATA.cards.find(c => c.sourceCardId === card.id && c.boardId === designerBoard.id)
    || DATA.cards.find(c => c.id === card.linkedCardId && c.boardId === designerBoard.id)
    || DATA.cards.find(c => c.linkedCardId === card.id && c.boardId === designerBoard.id)
    || DATA.cards.find(c => c.id === `${card.id}-DES`);

  if (!designerCard) {
    designerCard = {
      ...card,
      id: `${card.id}-DES`,
      boardId: designerBoard.id,
      status: targetColumnId,
      sourceCardId: card.id,
      linkedCardId: card.id,
      clientBoardId: card.boardId,
      activity: [{ time: "just now", text: activityText }],
      archived: false,
    };
    DATA.cards.push(designerCard);
    bringCardToColumnTop(designerCard);
  }

  designerCard.boardId = designerBoard.id;
  designerCard.status = targetColumnId;
  designerCard.sourceCardId = card.id;
  designerCard.linkedCardId = card.id;
  designerCard.clientBoardId = card.boardId;
  designerCard.approvalStatus = "approved";
  designerCard.accepted = true;
  designerCard.coverImage = card.coverImage || designerCard.coverImage || null;
  designerCard.voiceNote = card.voiceNote || designerCard.voiceNote || null;
  designerCard.voiceFileId = card.voiceFileId || designerCard.voiceFileId || null;
  if (Array.isArray(card.voiceNotes) && card.voiceNotes.length) {
    designerCard.voiceNotes = card.voiceNotes.map(v => ({ ...v }));
  }
  designerCard.attachments = Array.isArray(card.attachments) && card.attachments.length
    ? [...card.attachments]
    : (Array.isArray(designerCard.attachments) ? designerCard.attachments : []);
  designerCard.activity = designerCard.activity || [];
  designerCard.activity.unshift({ time: "just now", text: activityText });

  card.clientBoardId = card.clientBoardId || card.boardId;
  card.linkedCardId = designerCard.id;
  card.approvalStatus = "approved";
  card.accepted = true;
  card.activity = card.activity || [];
  card.activity.unshift({ time: "just now", text: `Approved - remains visible on ${fromBoard?.name || "your order board"}` });

  if (typeof persistClientCardMedia === "function") {
    persistClientCardMedia(card);
    persistClientCardMedia(designerCard);
  }
  if (typeof persistDesignerBoardLink === "function") {
    persistDesignerBoardLink(card, designerCard);
  }

  // "New Design Request" is one of the 5 phases that sync between Client
  // and Designer - route it through the exact same syncLinkedClientCard()
  // path used for the other 4 (Design Revision, Design in Progress, Design
  // Completed, Order Confirmed), instead of a separate, localStorage-only
  // mechanism. This ensures the client's own card also gets a real backend
  // API.cards.move() call for this first phase, not just subsequent ones.
  const firstColumn = designerBoard.columns?.[0] || null;
  if (typeof syncLinkedClientCard === "function" && firstColumn) {
    syncLinkedClientCard(designerCard, designerBoard, firstColumn, {
      activityText: `Approved by ${approverName} - now in ${firstColumn.name}`,
    });
  }

  return { card, designerCard, designerBoard, targetColumnId, fromBoard };
}

// Move a card into the Designer Board when an Owner/Sales approver accepts it.
function moveCardToDesignerBoard(card, options = {}) {
  if (!card) return null;
  return ensureDesignerBoardCard(card, options);
}

// Play a short notification sound. Uses the Web Audio API with a synthesized
// beep (no audio file/asset needed, so nothing extra to host or load). Every
// place that creates an in-app notification - for any role/portal - calls
// this once. Best-effort: some browsers block audio before the user has
// interacted with the page at all, so failures are swallowed silently.
function playNotificationSound() {
  if (typeof window === "undefined") return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!window.__aurumAudioCtx) window.__aurumAudioCtx = new Ctx();
    const ctx = window.__aurumAudioCtx;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.15);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  } catch (e) { /* best-effort only - never let sound issues break notifications */ }
}

// Push a notification tagged to one or more roles (role-tagged notifications are
// only shown to that role - see app.js renderNotifications / dashboard.js).
const NOTIFICATIONS_KEY = "aurum_notifications_v1";

function persistNotifications() {
  try {
    // Cap what we store so this can't grow unbounded over a long session.
    const toSave = (DATA.notifications || []).slice(0, 200);
    localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(toSave));
  } catch (e) {
    console.warn("[persist] failed to write notifications", e);
  }
}

function rehydrateNotifications() {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_KEY);
    const saved = raw ? JSON.parse(raw) : null;
    if (Array.isArray(saved) && saved.length) {
      DATA.notifications = saved;
    }
  } catch (e) {
    console.warn("[persist] failed to read notifications", e);
  }
}

function notifyRoles(roles, { text, title = "", level = "info", cardId = null, clientId = null, type = "info" } = {}) {
  if (!DATA.notifications) DATA.notifications = [];
  const list = Array.isArray(roles) ? roles : [roles];
  list.forEach(role => {
    DATA.notifications.unshift({
      id: "NTF-" + Date.now() + "-" + role + "-" + Math.random().toString(36).slice(2, 6),
      type, role, level, cardId, clientId,
      title: title || undefined,
      text, unread: true, time: "Just now",
      createdAt: new Date().toISOString(),
    });
  });
  playNotificationSound();
  persistNotifications();
}

// Email the client when their order/design moves - e.g. accepted, rejected,
// or advanced to the next phase on the Designer Board. There is no email
// backend wired into this prototype yet, so this logs a queued/sent email
// to DATA.clientEmailLog (visible to Owner/Sales) - swap the body of this
// function for a real call to your email provider (SES, SendGrid, etc.)
// when the backend endpoint exists.
function notifyClientByEmail(clientId, { subject, body, cardId = null } = {}) {
  const client = (typeof clientById === "function") ? clientById(clientId) : null;
  if (!DATA.clientEmailLog) DATA.clientEmailLog = [];
  const entry = {
    id: "EML-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
    clientId, cardId,
    to: client?.email || "(no email on file)",
    subject, body,
    status: client?.email ? "sent" : "skipped_no_email",
    createdAt: new Date().toISOString(),
  };
  DATA.clientEmailLog.unshift(entry);
  console.log("[email]", entry.status, "→", entry.to, "|", subject);

  // If a real backend is configured (live mode), also ask the server to
  // actually send the email. Best-effort - the local log entry above is
  // already recorded regardless of whether this call succeeds.
  if (typeof window !== "undefined" && window.__AURUM_LIVE__ && window.API && window.API.clientEmail && window.API.clientEmail.send) {
    try { window.API.clientEmail.send({ clientId, subject, body, cardId }).catch(() => {}); }
    catch (e) { /* best-effort only */ }
  }

  return entry;
}

// Fired whenever a client-linked card moves to a new column/phase on any
// board (most importantly the Designer Board). Emails the client so they
// always know their order's current stage - every single phase change
// triggers a notification, per business requirement.
function notifyClientOfCardPhaseChange(card, board, newColumn) {
  if (!card || !card.clientId || !newColumn) return;
  const client = (typeof clientById === "function") ? clientById(card.clientId) : null;
  const clientName = client?.contact || client?.name || "there";
  const boardName = board?.name || "your order board";
  const subject = `Update on your order ${card.id || ""} - now "${newColumn.name}"`;
  const body =
    `Hi ${clientName},\n\n` +
    `Your order "${card.title}" (${card.id}) has moved to a new stage:\n\n` +
    `  ${newColumn.name}\n\n` +
    `Board: ${boardName}\n\n` +
    `We'll keep you posted as it progresses further. You can track it anytime from your client portal.\n\n` +
    `- Aurum ERP`;
  notifyClientByEmail(card.clientId, { subject, body, cardId: card.id });

  // Also push an in-app notification scoped to this specific client so they
  // see it in their Notifications page, not just via email.
  if (!DATA.notifications) DATA.notifications = [];
  DATA.notifications.unshift({
    id: "NTF-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
    type: "phase_change",
    role: "client",
    clientId: card.clientId,
    level: "info",
    cardId: card.id,
    text: `Your order "${card.title}" (${card.id}) moved to "${newColumn.name}"`,
    unread: true,
    time: "Just now",
    createdAt: new Date().toISOString(),
  });
  playNotificationSound();
  persistNotifications();
}

// --- 2. Attach existing cards to b1 ---
DATA.cards.forEach(c => { c.boardId = "b1"; });

// --- 3. Add cards on other boards ---
// Add some attachments, checklists, watchers to existing cards (Trello-style enhancements)
DATA.cards.forEach(c => {
  c.attachments = c.attachments || [];
  c.checklists = c.checklists || [];
  c.watchers = c.watchers || [...(c.assignees || [])];
  c.archived = false;
});

// Enrich a few existing cards with Trello-rich data
DATA.cards.find(c => c.id === "DES-105").checklists = [
  { id: "ck1", name: "Design Steps", items: [
    { text: "Initial sketches", done: true },
    { text: "CAD model", done: true },
    { text: "Pendant pattern refinement", done: true },
    { text: "Final renders", done: false },
    { text: "Client preview", done: false },
  ]},
];
DATA.cards.find(c => c.id === "DES-105").attachments = [
  { name: "choker-sketch-v1.pdf", type: "pdf", size: "1.2 MB" },
  { name: "reference-polki.jpg", type: "image", size: "640 KB" },
  { name: "cad-v3.stl", type: "file", size: "8.4 MB" },
];

DATA.cards.find(c => c.id === "DES-101").checklists = [
  { id: "ck1", name: "Pre-Design", items: [
    { text: "Client consultation call", done: true },
    { text: "Reference images collected", done: true },
    { text: "Budget confirmed", done: true },
  ]},
];

// New cards for board b2 (Production Floor)
const productionCards = [
  { id: "PRD-201", boardId: "b2", title: "Indi Bridal Necklace - CAD",
    clientId: "c1", clientName: "Indi Jewels", status: "cad",
    priority: "high", metal: "yellow", icon: "📿",
    labels: ["Bridal", "Necklace"], assignees: ["u6"],
    budget: 0, dueDate: "2026-06-10", createdAt: "2026-05-08",
    description: "Production phase: CAD model preparation for Indi Bridal Necklace.",
    diamondType: "Polki", gemstone: "Emerald", size: "Standard", estimateHrs: 8,
    comments: [], activity: [], attachments: [], checklists: [],
    archived: false, watchers: ["u6","u4"],
  },
  { id: "PRD-202", boardId: "b2", title: "Heritage Polki Set - Casting",
    clientId: "c4", clientName: "Heritage Jewellers", status: "casting",
    priority: "urgent", metal: "yellow", icon: "📿",
    labels: ["Bridal", "Casting"], assignees: ["u8"],
    budget: 0, dueDate: "2026-05-25", createdAt: "2026-04-30",
    description: "Casting phase for Heritage polki set.",
    diamondType: "Polki", gemstone: "Pearl, Ruby", size: "Standard", estimateHrs: 12,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: ["u8"],
  },
  { id: "PRD-203", boardId: "b2", title: "Tennis Bracelet - Setting",
    clientId: "c7", clientName: "Royal Gold House", status: "setting",
    priority: "medium", metal: "white", icon: "💎",
    labels: ["Bracelet"], assignees: ["u7"],
    budget: 0, dueDate: "2026-05-22", createdAt: "2026-05-01",
    description: "Stone setting for diamond tennis bracelet, 42 stones.",
    diamondType: "Lab-grown", gemstone: "None", size: "7\"", estimateHrs: 6,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: ["u7"],
  },
  { id: "PRD-204", boardId: "b2", title: "Anniversary Pendant - Polishing",
    clientId: "c1", clientName: "Indi Jewels", status: "polishing",
    priority: "medium", metal: "white", icon: "📍",
    labels: ["Pendant"], assignees: ["u5"],
    budget: 0, dueDate: "2026-05-20", createdAt: "2026-05-05",
    description: "Final polish on heart-shape solitaire pendant.",
    diamondType: "Lab-grown", gemstone: "None", size: "Standard", estimateHrs: 2,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: ["u5"],
  },
  { id: "PRD-205", boardId: "b2", title: "Bangle Pair - QC",
    clientId: "c4", clientName: "Heritage Jewellers", status: "qc",
    priority: "low", metal: "yellow", icon: "💎",
    labels: ["Bracelet"], assignees: ["u4"],
    budget: 0, dueDate: "2026-05-18", createdAt: "2026-05-08",
    description: "Final quality inspection for 22k bangle pair.",
    diamondType: "None", gemstone: "None", size: "2.6\"", estimateHrs: 1,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: ["u4"],
  },
  { id: "PRD-206", boardId: "b2", title: "Cluster Ring - Ready",
    clientId: "c3", clientName: "Pearl & Stone Co.", status: "ready",
    priority: "low", metal: "white", icon: "💍",
    labels: ["Ring"], assignees: ["u5"],
    budget: 0, dueDate: "2026-05-15", createdAt: "2026-05-05",
    description: "Cluster ring ready for shipping.",
    diamondType: "Lab-grown", gemstone: "None", size: "US 6", estimateHrs: 0,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: ["u5"],
  },
];

// Cards for b3 (Marketing)
const marketingCards = [
  { id: "MKT-301", boardId: "b3", title: "Diwali 2026 Photoshoot",
    clientId: null, clientName: "Internal", status: "production",
    priority: "high", metal: "yellow", icon: "📸",
    labels: ["Photoshoot", "Campaign"], assignees: ["u2", "u3"],
    budget: 0, dueDate: "2026-08-15", createdAt: "2026-05-01",
    description: "Bridal collection photoshoot for Diwali season campaign. Model + venue + creative direction.",
    diamondType: "-", gemstone: "-", size: "-", estimateHrs: 40,
    comments: [], activity: [], attachments: [], checklists: [
      { id: "ck1", name: "Pre-production", items: [
        { text: "Book photographer", done: true },
        { text: "Confirm models (2)", done: true },
        { text: "Source jewelry pieces (15)", done: false },
        { text: "Venue scouting", done: false },
      ]},
    ], archived: false, watchers: ["u1","u2","u3"],
  },
  { id: "MKT-302", boardId: "b3", title: "Instagram Reel - Polki Story",
    clientId: null, clientName: "Internal", status: "review",
    priority: "medium", metal: "yellow", icon: "🎬",
    labels: ["Social", "Reel"], assignees: ["u2"],
    budget: 0, dueDate: "2026-05-22", createdAt: "2026-05-10",
    description: "30-second reel showing the polki crafting process.",
    diamondType: "-", gemstone: "-", size: "-", estimateHrs: 8,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: ["u2"],
  },
  { id: "MKT-303", boardId: "b3", title: "Q3 Email Newsletter",
    clientId: null, clientName: "Internal", status: "planning",
    priority: "medium", metal: "yellow", icon: "📧",
    labels: ["Email"], assignees: ["u3"],
    budget: 0, dueDate: "2026-07-01", createdAt: "2026-05-12",
    description: "Monsoon collection newsletter to ~2500 subscribers.",
    diamondType: "-", gemstone: "-", size: "-", estimateHrs: 6,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: ["u3"],
  },
  { id: "MKT-304", boardId: "b3", title: "Wedding Show Banner Ad",
    clientId: null, clientName: "Internal", status: "live",
    priority: "low", metal: "yellow", icon: "🖼",
    labels: ["Print"], assignees: ["u2"],
    budget: 0, dueDate: "2026-04-15", createdAt: "2026-04-01",
    description: "Banner for Mumbai Wedding Expo 2026.",
    diamondType: "-", gemstone: "-", size: "-", estimateHrs: 4,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: ["u2"],
  },
  { id: "MKT-305", boardId: "b3", title: "Influencer Collab Plan",
    clientId: null, clientName: "Internal", status: "ideas",
    priority: "low", metal: "yellow", icon: "💡",
    labels: ["Strategy"], assignees: [],
    budget: 0, dueDate: "2026-06-30", createdAt: "2026-05-14",
    description: "Identify 5 jewelry influencers for collaboration.",
    diamondType: "-", gemstone: "-", size: "-", estimateHrs: 0,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: ["u1"],
  },
];

// Cards for b4 (Trade Shows)
const eventCards = [
  { id: "EVT-401", boardId: "b4", title: "IIJS Mumbai 2026",
    clientId: null, clientName: "Internal", status: "preparing",
    priority: "urgent", metal: "yellow", icon: "🎪",
    labels: ["Exhibition"], assignees: ["u1", "u2", "u3"],
    budget: 0, dueDate: "2026-08-04", createdAt: "2026-03-01",
    description: "India International Jewellery Show - premium booth, full collection.",
    diamondType: "-", gemstone: "-", size: "-", estimateHrs: 80,
    comments: [], activity: [], attachments: [], checklists: [
      { id: "ck1", name: "Logistics", items: [
        { text: "Booth design approved", done: true },
        { text: "Hotel bookings", done: true },
        { text: "Shipping crates ordered", done: false },
        { text: "Staff scheduling", done: false },
        { text: "Marketing materials printed", done: false },
      ]},
    ], archived: false, watchers: ["u1","u2","u3"],
  },
  { id: "EVT-402", boardId: "b4", title: "Surat Diamond Bourse 2026",
    clientId: null, clientName: "Internal", status: "upcoming",
    priority: "high", metal: "yellow", icon: "💎",
    labels: ["Exhibition"], assignees: ["u1"],
    budget: 0, dueDate: "2026-10-15", createdAt: "2026-04-20",
    description: "Diamond-focused trade show in Surat.",
    diamondType: "-", gemstone: "-", size: "-", estimateHrs: 0,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: ["u1"],
  },
  { id: "EVT-403", boardId: "b4", title: "Mumbai Wedding Expo (Live)",
    clientId: null, clientName: "Internal", status: "active",
    priority: "high", metal: "yellow", icon: "💐",
    labels: ["Wedding"], assignees: ["u2", "u3"],
    budget: 0, dueDate: "2026-05-18", createdAt: "2026-05-01",
    description: "3-day wedding showcase. 200+ leads expected.",
    diamondType: "-", gemstone: "-", size: "-", estimateHrs: 24,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: ["u2","u3"],
  },
];

// Cards for b5 (Repairs)
const repairCards = [
  { id: "RPR-501", boardId: "b5", title: "Resize gold ring",
    clientId: "c2", clientName: "Tanvi Boutique", status: "repair",
    priority: "medium", metal: "yellow", icon: "💍",
    labels: ["Resize"], assignees: ["u7"],
    budget: 2500, dueDate: "2026-05-22", createdAt: "2026-05-12",
    description: "Resize yellow gold ring from US 7 to US 6.",
    diamondType: "Lab-grown", gemstone: "None", size: "US 6", estimateHrs: 1,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: ["u7"],
  },
  { id: "RPR-502", boardId: "b5", title: "Polish heirloom necklace",
    clientId: "c4", clientName: "Heritage Jewellers", status: "intake",
    priority: "low", metal: "yellow", icon: "📿",
    labels: ["Polish"], assignees: [],
    budget: 1500, dueDate: "2026-05-30", createdAt: "2026-05-14",
    description: "Antique necklace requiring careful polish + light restoration.",
    diamondType: "None", gemstone: "Pearl", size: "Standard", estimateHrs: 3,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: [],
  },
  { id: "RPR-503", boardId: "b5", title: "Replace broken clasp",
    clientId: "c1", clientName: "Indi Jewels", status: "ready",
    priority: "medium", metal: "yellow", icon: "🔗",
    labels: ["Repair"], assignees: ["u7"],
    budget: 800, dueDate: "2026-05-16", createdAt: "2026-05-10",
    description: "Replaced broken lobster clasp on diamond pendant chain.",
    diamondType: "None", gemstone: "None", size: "18\"", estimateHrs: 0.5,
    comments: [], activity: [], attachments: [], checklists: [], archived: false,
    watchers: ["u7"],
  },
];

DATA.cards.push(...productionCards, ...marketingCards, ...eventCards, ...repairCards);

// --- Board helpers ---
function getBoard(id) { return DATA.boards.find(b => b.id === id); }
function getBoardColumn(boardId, colId) {
  const b = getBoard(boardId);
  return b ? b.columns.find(c => c.id === colId) : null;
}
function cardsOnBoard(boardId) {
  return DATA.cards.filter(c => c.boardId === boardId && !c.archived);
}

// Cards to actually SHOW for a board, including - for a client's own board -
// any of that client's orders currently sitting on a different working board
// (e.g. Designer Board, after Owner/Sales approval moves the real card there).
// Mirrored cards are a read-only reflection: the real card's boardId/status
// are never touched here, only a shallow display copy with `status` remapped
// to the matching-named column on THIS board, tagged `_mirrored: true` so the
// UI can mark it read-only and block accidental drag-and-drop edits.
function cardsVisibleOnBoard(boardId) {
  const board = getBoard(boardId);
  const own = cardsOnBoard(boardId);
  if (!board?.clientId) return own;

  const mirrored = DATA.cards
    .filter(c => c.clientId === board.clientId && c.boardId !== boardId && !c.archived)
    .map(c => {
      const realCol = getBoardColumn(c.boardId, c.status);
      const matchCol = realCol && board.columns.find(col => col.name === realCol.name);
      if (matchCol) {
        // Remember the last real client-facing phase this card reached.
        // Internal-only phases with no matching column name on the client
        // board (e.g. Production Floor's "CAD", "Wax Model", "Casting")
        // then fall back to this instead of silently landing on whatever
        // the client board's LAST column happens to be - which is
        // "❌ Cancelled", clearly wrong for a design still in production.
        c.clientSyncedColumnId = matchCol.id;
      }
      const fallbackColId = c.clientSyncedColumnId || board.columns[0]?.id || c.status;
      return {
        ...c,
        status: matchCol ? matchCol.id : fallbackColId,
        _mirrored: true,
        _realBoardId: c.boardId,
      };
    });

  return own.concat(mirrored);
}
function cardsInColumn(boardId, colId) {
  return DATA.cards.filter(c => c.boardId === boardId && c.status === colId && !c.archived);
}

// Every board's kanban view (BoardView.renderKanbanView in kanban.js) draws
// a column's cards in DATA.cards array order - no other sort is applied,
// except for client boards and "Designer Board", which already sort by
// card number descending. So for every OTHER board (Production Floor,
// Custom Design Pipeline, Marketing, Trade Shows, Repairs...), a card's
// position in this array IS its visual top-to-bottom position. New cards
// were simply .push()-ed onto the end (landing at the bottom of whatever
// column they arrived in) and moved cards kept whatever position they
// already had (often not the top either) - so a freshly created design, or
// one just moved into a new phase, could land anywhere but the top.
// This repositions a card to the very front of DATA.cards, which - since
// column rendering is a plain filter() that preserves relative order -
// guarantees it's first among any other card sharing its column. Call this
// right after creating a new card OR after changing an existing card's
// `status` to a new column, so arrivals always surface at the top.
function bringCardToColumnTop(card) {
  if (!card) return;
  const idx = DATA.cards.indexOf(card);
  if (idx === -1) return;
  DATA.cards.splice(idx, 1);
  DATA.cards.unshift(card);
}

// Templates for column layouts
const COLUMN_TEMPLATES = {
  "Basic Kanban": [
    { name: "To Do", color: "#6b7280" },
    { name: "Doing", color: "#1a5fb4" },
    { name: "Done", color: "#117a4d" },
  ],
  "Design Workflow": [
    { name: "Brief", color: "#6b7280" },
    { name: "Sketches", color: "#1a5fb4" },
    { name: "CAD", color: "#b46b00" },
    { name: "Review", color: "#b3261e" },
    { name: "Final", color: "#117a4d" },
  ],
  "Designer Workflow (14 Phases)": [
    { name: "🆕 New Design Request",      color: "#6b7280" },
    { name: "🔄 Design Revision",         color: "#a855f7" },
    { name: "🎨 Design in Progress",      color: "#1a5fb4" },
    { name: "✔️ Design Completed",        color: "#117a4d" },
    { name: "📤 Sent to Customer",        color: "#b46b00" },
    { name: "💳 Awaiting Confirmation",   color: "#d97706" },
    { name: "🎉 Order Confirmed",         color: "#16a34a" },
    { name: "🏭 Production",              color: "#a87a1e" },
    { name: "🔍 Quality Check",           color: "#0f766e" },
    { name: "📦 Ready to Ship",           color: "#1a5fb4" },
    { name: "🚚 Shipped",                 color: "#6d28d9" },
    { name: "✅ Delivered",               color: "#117a4d" },
    { name: "⏸️ On Hold",                 color: "#eab308" },
    { name: "❌ Cancelled",               color: "#b3261e" },
  ],
  "Sales Pipeline": [
    { name: "Lead", color: "#6b7280" },
    { name: "Qualified", color: "#1a5fb4" },
    { name: "Proposal", color: "#b46b00" },
    { name: "Negotiation", color: "#6d28d9" },
    { name: "Closed Won", color: "#117a4d" },
    { name: "Closed Lost", color: "#b3261e" },
  ],
  "Bug Tracker": [
    { name: "Backlog", color: "#6b7280" },
    { name: "Triaged", color: "#1a5fb4" },
    { name: "In Progress", color: "#b46b00" },
    { name: "Testing", color: "#6d28d9" },
    { name: "Resolved", color: "#117a4d" },
  ],
};

// Backgrounds for boards
const BOARD_BACKGROUNDS = {
  navy:   "linear-gradient(135deg, #1e2a5e, #2a3a7a)",
  amber:  "linear-gradient(135deg, #b46b00, #d49000)",
  purple: "linear-gradient(135deg, #6d28d9, #8b3fdb)",
  rose:   "linear-gradient(135deg, #b3261e, #d63b32)",
  teal:   "linear-gradient(135deg, #0f766e, #14a89c)",
  emerald:"linear-gradient(135deg, #117a4d, #1ba066)",
  slate:  "linear-gradient(135deg, #475569, #64748b)",
  gold:   "linear-gradient(135deg, #8a6a2f, #c9a86c)",
};

// Random color picker for new columns
const COLUMN_COLOR_PALETTE = [
  "#6b7280", "#1a5fb4", "#b46b00", "#117a4d",
  "#b3261e", "#6d28d9", "#0f766e", "#a87a1e",
];

// --- Personal To-Do lists per user ---
DATA.personalTodos = {
  u1: [ // Aarav (Owner)
    { id: "t1", text: "Review monthly P&L with accountant", done: false, dueDate: "2026-05-20", priority: "high", createdAt: "2026-05-12" },
    { id: "t2", text: "Sign off on Diwali campaign budget", done: false, dueDate: "2026-05-22", priority: "medium", createdAt: "2026-05-13" },
    { id: "t3", text: "Call gold vendor about new rates", done: true, priority: "medium", createdAt: "2026-05-10" },
    { id: "t4", text: "Schedule quarterly review with sales team", done: false, priority: "low", createdAt: "2026-05-14" },
    { id: "t5", text: "Renew showroom insurance", done: false, dueDate: "2026-06-01", priority: "high", createdAt: "2026-05-11" },
  ],
  u2: [ // Priya (Sales)
    { id: "t1", text: "Follow up with Tanvi on engagement ring revision", done: false, priority: "urgent", dueDate: "2026-05-16", createdAt: "2026-05-14" },
    { id: "t2", text: "Send quote to Royal Gold House", done: false, priority: "high", createdAt: "2026-05-13" },
    { id: "t3", text: "Prepare client review deck for Heritage", done: false, dueDate: "2026-05-18", priority: "medium", createdAt: "2026-05-12" },
    { id: "t4", text: "Update CRM with last 5 calls", done: true, priority: "low", createdAt: "2026-05-09" },
    { id: "t5", text: "Plan Mumbai client visits next month", done: false, priority: "low", createdAt: "2026-05-15" },
  ],
  u4: [ // Neha (HOD)
    { id: "t1", text: "Balance designer workload for next week", done: false, priority: "medium", createdAt: "2026-05-14" },
    { id: "t2", text: "Approve Riya's CAD revisions on DES-110", done: true, priority: "high", createdAt: "2026-05-13" },
    { id: "t3", text: "Hire 1 more senior designer (interviews)", done: false, dueDate: "2026-05-30", priority: "high", createdAt: "2026-05-08" },
    { id: "t4", text: "Order new render software licenses", done: false, priority: "low", createdAt: "2026-05-12" },
  ],
  u5: [ // Riya (Designer)
    { id: "t1", text: "Finish Tennis Bracelet renders", done: false, priority: "urgent", dueDate: "2026-05-18", createdAt: "2026-05-14" },
    { id: "t2", text: "Update portfolio with last 3 designs", done: false, priority: "low", createdAt: "2026-05-10" },
    { id: "t3", text: "Order new design pencils", done: true, priority: "low", createdAt: "2026-05-08" },
    { id: "t4", text: "Watch Rhino 7 tutorial - multi-axis", done: false, priority: "medium", createdAt: "2026-05-13" },
  ],
  client: [ // Client role (Indi Jewels)
    { id: "t1", text: "Confirm budget for Bridal Necklace order", done: false, priority: "high", createdAt: "2026-05-13" },
    { id: "t2", text: "Send reference images to Aurum", done: true, priority: "medium", createdAt: "2026-05-10" },
    { id: "t3", text: "Schedule store fitting appointment", done: false, dueDate: "2026-05-25", priority: "medium", createdAt: "2026-05-14" },
  ],
};

// Helpers
// Resolves to the current user's id. Uses the Session layer when present
// (live login or demo role switcher); falls back to the legacy map otherwise.
function getCurrentUserId() {
  if (typeof Session !== "undefined") {
    if (Session.isPreviewing && Session.isPreviewing()) return null;
    if (Session.isClient && Session.isClient()) return "client";
    const id = Session.userId && Session.userId();
    if (id) return id;
  }
  const map = { owner: "u1", sales: "u2", hod: "u4", designer: "u5", client: "client" };
  return map[(typeof AppState !== "undefined" && AppState.role) || "owner"] || "u1";
}
function getMyTodos() {
  const uid = getCurrentUserId();
  return DATA.personalTodos[uid] || (DATA.personalTodos[uid] = []);
}

// Update computed metrics so they still include only board b1 (Custom Design Pipeline)
// for the existing dashboards
DATA.computed.cardsByStatus = DATA.boards[0].columns.map(s => ({
  ...s,
  count: cardsInColumn("b1", s.id).length
}));
DATA.computed.totalCards = cardsOnBoard("b1").length;

// Restore notifications saved from a previous session - the backend has no
// endpoint to create/list persisted notifications yet, so this uses the
// same localStorage approach already used elsewhere (approvals, designer
// board links, card media) to survive a page refresh for every role.
rehydrateNotifications();

// Owner's main board. Built after the demo metrics above, which still
// read the first pipeline board.
getOwnerOrdersBoard();