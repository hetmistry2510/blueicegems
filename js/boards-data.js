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
    members: [],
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
    members: [],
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
    members: [],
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
    members: [],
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
    members: [],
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
    members: [], // HOD + designers
    columns: [
      { id: "in_designer",           name: "In Designer",            color: "#64748b", wipLimit: null },
      { id: "designer_request",      name: "Designer Request",       color: "#6b7280", wipLimit: null },
      { id: "design_revision",       name: "Design Revision",        color: "#a855f7", wipLimit: null },
      { id: "design_in_progress",    name: "Design in Progress",     color: "#1a5fb4", wipLimit: 6 },
      { id: "design_completed",      name: "Design Completed",       color: "#117a4d", wipLimit: null },
      { id: "sent_to_customer",      name: "Sent to Customer",       color: "#0ea5e9", wipLimit: null },
      { id: "awaiting_confirmation", name: "Awaiting Confirmation",  color: "#eab308", wipLimit: null },
      { id: "on_hold",               name: "On Hold",                color: "#b46b00", wipLimit: null },
      { id: "cancelled",             name: "Cancelled",              color: "#b3261e", wipLimit: null },
      { id: "order_confirmed",       name: "Order Confirmed",        color: "#16a34a", wipLimit: null },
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
      members: [],
      columns: [
        { id: "in_designer",           name: "In Designer",            color: "#64748b", wipLimit: null },
        { id: "designer_request",      name: "Designer Request",       color: "#6b7280", wipLimit: null },
        { id: "design_revision",       name: "Design Revision",        color: "#a855f7", wipLimit: null },
        { id: "design_in_progress",    name: "Design in Progress",     color: "#1a5fb4", wipLimit: 6 },
        { id: "design_completed",      name: "Design Completed",       color: "#117a4d", wipLimit: null },
        { id: "sent_to_customer",      name: "Sent to Customer",       color: "#0ea5e9", wipLimit: null },
        { id: "awaiting_confirmation", name: "Awaiting Confirmation",  color: "#eab308", wipLimit: null },
        { id: "on_hold",               name: "On Hold",                color: "#b46b00", wipLimit: null },
        { id: "cancelled",             name: "Cancelled",              color: "#b3261e", wipLimit: null },
        { id: "order_confirmed",       name: "Order Confirmed",        color: "#16a34a", wipLimit: null },
      ],
    };
    DATA.boards.push(board);
  } else {
    // Live board may still have the short 4-column list. Expand it locally
    // so the designer pipeline is complete even before the next API sync.
    const wanted = [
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
    const norm = (n) => String(n || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
    const aliases = {
      "new design request": "designer request",
      "in progress": "design in progress",
      "changes requested": "design revision",
    };
    const have = new Map((board.columns || []).map(c => [norm(c.name), c]));
    const next = [];
    wanted.forEach((w, i) => {
      let col = have.get(norm(w.name));
      if (!col) {
        for (const [from, to] of Object.entries(aliases)) {
          if (to === norm(w.name) && have.has(from)) { col = have.get(from); break; }
        }
      }
      if (col) {
        col.name = w.name;
        col.color = w.color;
        next.push(col);
      } else {
        next.push({ id: "des_" + i + "_" + Date.now().toString(36), name: w.name, color: w.color, wipLimit: null });
      }
    });
    board.columns = next;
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
    if (!c || c.archived || !c.clientId || cardWaitsForApproval(c)) return false;
    return _isOwnerOrderSourceBoard(byId.get(c.boardId), main.id);
  });
  if (typeof ensureConfirmedOrdersOnProduction === "function") ensureConfirmedOrdersOnProduction();
  // One card per order. Keep the copy that has gone the furthest, so an
  // order confirmed on the design board is not hidden by an older client
  // copy still sitting in an earlier step. When both copies are on the
  // same step, the client card stays, which is what already shows.
  const parent = candidates.map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      if (!_sameOwnerOrder(candidates[i], candidates[j])) continue;
      const a = find(i);
      const b = find(j);
      if (a !== b) parent[a] = b;
    }
  }
  const groups = new Map();
  candidates.forEach((card, i) => {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(card);
  });
  const unique = [...groups.values()].map(group => group.reduce((best, card) => _preferOwnerCard(best, card)));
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
      members: [],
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

  // First intake steps share aliases across old and new Designer Board names.
  const aliases = {
    "new design request": ["new design", "new", "designer request", "in designer"],
    "new design": ["new design request", "new", "designer request", "in designer"],
    "new": ["new design request", "new design", "designer request", "in designer"],
    "designer request": ["new design request", "new design", "new", "in designer"],
    "in designer": ["designer request", "new design request", "new design", "new"],
  }[normalizedTarget] || [];
  const aliasMatch = targetBoard.columns?.find(col => aliases.includes(normalizeBoardColumnName(col.name)));
  if (aliasMatch) return aliasMatch;
  if (["new design request", "new design", "new", "designer request", "in designer"].includes(normalizedTarget)) {
    return null;
  }

  const fallback = targetBoard.columns?.find(col => normalizeBoardColumnName(col.name) === normalizeBoardColumnName("Design in Progress"));
  return fallback || targetBoard.columns?.[0] || null;
}

function findNewDesignRequestColumn(board) {
  if (!board) return null;
  const names = ["designer request", "in designer", "new design request", "new design", "new"];
  return (board.columns || []).find(col => names.includes(normalizeBoardColumnName(col.name))) || null;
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
  "in designer",
  "designer request",
  "new design request",
  "design revision",
  "design in progress",
  "design completed",
  "sent to customer",
  "awaiting confirmation",
  "on hold",
  "cancelled",
  "canceled",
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
    // A copy that never landed on Production Floor (or points at a column
    // this board does not have) is why a confirmed order can be missing
    // while the others already there stay put. Cards already in a real
    // Production Floor column, including later steps, are left alone.
    const onThisBoard = productionCard.boardId === productionBoard.id;
    const statusOk = onThisBoard && (productionBoard.columns || []).some(col => col.id === productionCard.status);
    if (!statusOk) {
      productionCard.boardId = productionBoard.id;
      productionCard.status = targetColumn.id;
      productionCard.archived = false;
      productionCard.hiddenFromDesigner = true;
      productionCard.sourceCardId = productionCard.sourceCardId || sourceCard.id;
      productionCard.linkedCardId = sourceCard.id;
    }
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
// Orders already sitting in Order Confirmed before a hand-off ran never
// got a Production Floor card. Create the missing one. A copy that is
// already on Production Floor in a real column is not moved.
function ensureConfirmedOrdersOnProduction() {
  if (typeof getProductionFloorBoard !== "function" || typeof handOffToProductionFloor !== "function") return;
  if (typeof isOrderConfirmedPhase !== "function" || typeof getBoardColumn !== "function") return;
  const productionBoard = getProductionFloorBoard();
  if (!productionBoard) return;
  const seen = new Set();
  (DATA.cards || []).forEach(card => {
    if (!card || card.archived || card.boardId === productionBoard.id) return;
    if ((card.labels || []).some(l => String(l).startsWith("handoff:"))) return;
    const col = getBoardColumn(card.boardId, card.status);
    if (!col || !isOrderConfirmedPhase(col.name)) return;
    const source = card.sourceCardId
      ? ((DATA.cards || []).find(c => c.id === card.sourceCardId) || card)
      : card;
    if (!source || source.boardId === productionBoard.id || seen.has(source.id)) return;
    seen.add(source.id);
    const marker = source.dbId ? `handoff:${source.dbId}` : null;
    const prodId = (source.id || "") + "-PROD";
    const existing = (DATA.cards || []).find(p =>
      p && !p.archived && p.boardId === productionBoard.id && (
        p.id === prodId ||
        p.sourceCardId === source.id ||
        (marker && (p.labels || []).includes(marker))
      )
    );
    if (existing && (productionBoard.columns || []).some(column => column.id === existing.status)) return;
    handOffToProductionFloor(source, card !== source && card.sourceCardId ? card : null);
  });
}

function _ownerPhaseRank(card) {
  const key = ownerOrderPhaseKey(card);
  const order = OWNER_ORDER_PHASES.map(step => normalizeBoardColumnName(step.name));
  const idx = order.indexOf(key);
  if (idx < 0) return -1;
  // On Hold / Cancelled sit at the end of the list. A stale copy there must
  // not hide the live order that has reached Order Confirmed.
  if (key === "on hold" || key === "cancelled") return idx - OWNER_ORDER_PHASES.length;
  return idx;
}

function _sameOwnerOrder(a, b) {
  if (!a || !b || a === b || a.id === b.id) return false;
  if (a.sourceCardId && (a.sourceCardId === b.id || a.sourceCardId === b.dbId)) return true;
  if (b.sourceCardId && (b.sourceCardId === a.id || b.sourceCardId === a.dbId)) return true;
  const aBase = String(a.id || "").replace(/-PROD$/, "").replace(/-DES$/, "");
  const bBase = String(b.id || "").replace(/-PROD$/, "").replace(/-DES$/, "");
  if (aBase && aBase !== a.id && (aBase === b.id || aBase === bBase)) return true;
  if (bBase && bBase !== b.id && bBase === a.id) return true;
  return !!(a.dbId && a.dbId === b.dbId && (a.sourceCardId || b.sourceCardId));
}

function _preferOwnerCard(current, next) {
  const currentRank = _ownerPhaseRank(current);
  const nextRank = _ownerPhaseRank(next);
  if (nextRank > currentRank) return next;
  if (nextRank < currentRank) return current;
  const currentClient = !!(typeof getBoard === "function" && getBoard(current.boardId)?.clientId);
  const nextClient = !!(typeof getBoard === "function" && getBoard(next.boardId)?.clientId);
  if (nextClient && !currentClient) return next;
  return current;
}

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

  const targetColumn = findNewDesignRequestColumn(designerBoard) || designerBoard.columns?.[0] || null;
  const targetColumnId = targetColumn?.id || null;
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
  const homeColumn = findNewDesignRequestColumn(fromBoard);
  if (homeColumn) card.status = homeColumn.id;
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
  const firstColumn = targetColumn;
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

// share: false keeps it on this device only (the server is not told).
function notifyRoles(roles, { text, title = "", level = "info", cardId = null, clientId = null, type = "info", share = true } = {}) {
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
  if (share && typeof LiveNotifications !== "undefined") {
    LiveNotifications.share(list, { title, text, level, cardId, clientId });
  }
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
    `- Blueice Gems`;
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

// New work is created in the app. Nothing is preloaded.
DATA.cards.forEach(c => {
  if (!c.boardId && DATA.boards[0]) c.boardId = DATA.boards[0].id;
  c.attachments = c.attachments || [];
  c.checklists = c.checklists || [];
  c.watchers = c.watchers || [...(c.assignees || [])];
  if (c.archived == null) c.archived = false;
});

// --- Board helpers ---
function getBoard(id) { return DATA.boards.find(b => b.id === id); }
function getBoardColumn(boardId, colId) {
  const b = getBoard(boardId);
  return b ? b.columns.find(c => c.id === colId) : null;
}
function cardsOnBoard(boardId) {
  return DATA.cards.filter(c => c.boardId === boardId && !c.archived);
}

// A client submission stays off every working board until Owner/Sales
// approves it. Approval drops it into New Design Request. The client who
// sent it can still see the pending or rejected card on their own board.
function cardWaitsForApproval(card) {
  const status = card && card.approvalStatus;
  return status === "pending" || status === "rejected";
}

function cardsReadyForBoard(cards, board, role) {
  const r = String(role || "").toLowerCase();
  const clientOwn = r === "client" && board && board.clientId;
  if (clientOwn) return cards || [];
  return (cards || []).filter(c => c && !cardWaitsForApproval(c));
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
DATA.personalTodos = {};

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