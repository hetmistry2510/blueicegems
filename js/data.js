/* ===========================================
   Aurum ERP - workspace data
   Starts empty. Live data replaces these arrays after sign-in.
   =========================================== */

try {
  if (typeof localStorage !== "undefined" && localStorage.getItem("aurum_workspace_reset_v1") !== "1") {
    const drop = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (
        key.startsWith("aurum_client_") ||
        key === "aurum_notifications_v1" ||
        key === "aurum_automations" ||
        key === "invoiceCounter"
      ) drop.push(key);
    }
    drop.forEach(k => localStorage.removeItem(k));
    localStorage.setItem("aurum_workspace_reset_v1", "1");
  }
} catch (e) { /* private mode */ }

const DATA = {
  users: [],
  attendance: [],
  clientTasks: [],
  clients: [],

  pricingTiers: [
    { id: "retail", name: "Retail", discount: 0 },
    { id: "ws-a", name: "Wholesale-A", discount: 10 },
    { id: "ws-b", name: "Wholesale-B", discount: 15 },
    { id: "vip", name: "VIP", discount: 22 },
  ],

  catalog: [],
  cards: [],
  invoices: [],
  payments: [],
  notifications: [],

  automations: [
    { id: "a1", trigger: "Sales approves design", action: "Move to 'New Design Request' → Notify HOD", active: true },
    { id: "a2", trigger: "Sales approval pending > 1 day", action: "Send reminder to assigned salesperson", active: true },
    { id: "a3", trigger: "Sales approval pending > 2 days", action: "Escalate to manager + Owner", active: true },
    { id: "a4", trigger: "Designer marks Done", action: "Move to 'Design Done' → Notify Sales", active: true },
    { id: "a5", trigger: "Client confirms order", action: "Move to 'Confirmed Order' → Auto-generate invoice", active: true },
    { id: "a6", trigger: "Customer reaches 80% credit", action: "Notify Owner + Sales", active: true },
    { id: "a7", trigger: "Customer exceeds credit limit", action: "Block order → Set 'Credit Hold' → Notify Owner", active: true },
    { id: "a8", trigger: "Payment received", action: "Update outstanding + auto-release held orders", active: true },
    { id: "a9", trigger: "Invoice overdue", action: "Send reminder day 1, 7, 14, 30", active: true },
    { id: "a10", trigger: "Shipping tracking added", action: "Notify client via SMS + Email", active: true },
  ],
};

const STATUS_COLUMNS = [
  { id: "new", name: "New Design", color: "#6b7280" },
  { id: "sales", name: "Sales Approval", color: "#b46b00" },
  { id: "progress", name: "Design in Progress", color: "#1a5fb4" },
  { id: "done", name: "Design Done", color: "#117a4d" },
  { id: "change", name: "Design Changes", color: "#b3261e" },
  { id: "confirmed", name: "Confirmed Order", color: "#6d28d9" },
  { id: "shipping", name: "Shipping Details", color: "#0f766e" },
];

function inr(n) {
  if (n == null) return "-";
  return "$" + Number(n).toLocaleString("en-US");
}
const usd = inr;
const fmtCurrency = inr;
function userById(id) { return DATA.users.find(u => u.id === id); }
function clientById(id) { return DATA.clients.find(c => c.id === id); }
function statusMeta(id) { return STATUS_COLUMNS.find(s => s.id === id); }

// A stored YYYY-MM-DD is a calendar day, not midnight UTC. Reading it with
// new Date() shifts that day backward in the US and forward of midnight in India.
function calendarParts(value) {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return { y: value.getFullYear(), m: value.getMonth() + 1, d: value.getDate() };
  }
  const s = String(value).trim();
  const dateOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) return { y: +dateOnly[1], m: +dateOnly[2], d: +dateOnly[3] };
  const midnight = s.match(/^(\d{4})-(\d{2})-(\d{2})T00:00:00(?:\.0+)?Z?$/);
  if (midnight) return { y: +midnight[1], m: +midnight[2], d: +midnight[3] };
  const dt = new Date(s);
  if (Number.isNaN(dt.getTime())) return null;
  return { y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate() };
}
function calendarKey(value) {
  const p = calendarParts(value);
  if (!p) return "";
  return String(p.y).padStart(4, "0") + "-" + String(p.m).padStart(2, "0") + "-" + String(p.d).padStart(2, "0");
}
function parseAppDate(value) {
  const p = calendarParts(value);
  if (!p) return null;
  return new Date(p.y, p.m - 1, p.d);
}
function isBeforeToday(value) {
  const key = calendarKey(value);
  if (!key) return false;
  return key < calendarKey(new Date());
}
function fmtDate(d) {
  if (!d) return "";
  const dt = parseAppDate(d);
  if (!dt) return "";
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}
function daysFromNow(d) {
  if (!d) return 0;
  const dt = parseAppDate(d);
  const today = parseAppDate(new Date());
  if (!dt || !today) return 0;
  return Math.round((dt - today) / 86400000);
}

// Opportunity is a win-chance percent. It is not a dollar amount.
function cardPriceAmount(c) {
  if (!c) return 0;
  const raw = [c.budget, c.finalPrice, c.totalPrice, c.price];
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i];
    if (v == null || v === "") continue;
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}
function priorityToken(value) {
  const p = String(value || "").toLowerCase();
  return ["urgent", "high", "medium", "low"].includes(p) ? p : "medium";
}

DATA.computed = {
  totalCards: 0,
  cardsByStatus: STATUS_COLUMNS.map(s => ({ ...s, count: 0 })),
  totalReceivables: 0,
  totalRevenue: 0,
  overdueCount: 0,
  pipelineValue: 0,
  totalDesignHours: 0,
};

function calculatePayroll(user) {
  const records = DATA.attendance.filter(a => a.userId === user.id);
  const presentDays = records.length;
  const absentDays = Math.max(0, 26 - presentDays);
  const totalWorkedHours = records.reduce((sum, r) => sum + Number(r.workedHours || 0), 0);
  const requiredHours = 26 * 8;
  const hourlyRate = requiredHours ? (user.monthlysalary || 0) / requiredHours : 0;
  const payableSalary = Math.round(hourlyRate * totalWorkedHours);
  return { presentDays, absentDays, totalWorkedHours, payableSalary };
}

const METALS = [
  { value: "925-silver", label: "925 Silver" },
  { value: "9k", label: "9K Gold" },
  { value: "10k", label: "10K Gold" },
  { value: "14k", label: "14K Gold" },
  { value: "18k", label: "18K Gold" },
  { value: "22k", label: "22K Gold" },
  { value: "platinum", label: "Platinum" },
  { value: "titanium", label: "Titanium" },
  { value: "brass", label: "Brass" },
  { value: "steel", label: "Steel" },
];

const METAL_LABELS = {
  yellow: "Yellow Gold",
  white: "White Gold",
  rose: "Rose Gold",
  silver: "Silver",
  gold: "Gold",
};
METALS.forEach(m => { METAL_LABELS[m.value] = m.label; });

function metalLabel(value) {
  if (!value) return "";
  const key = String(value);
  if (METAL_LABELS[key]) return METAL_LABELS[key];
  const lower = key.toLowerCase();
  const hit = METALS.find(m => m.value === lower || m.label.toLowerCase() === lower);
  return hit ? hit.label : key;
}

function metalOptions(selected) {
  const current = selected || "";
  const items = METALS.slice();
  if (current && !items.some(m => m.value === current)) {
    items.unshift({ value: current, label: metalLabel(current) });
  }
  return items.map(m => {
    const safe = String(m.value).replace(/"/g, "&quot;");
    return `<option value="${safe}"${m.value === current ? " selected" : ""}>${m.label}</option>`;
  }).join("");
}

const STONE_TYPES = [
  "CZ",
  "Moissanite",
  "CVD",
  "Natural A3",
  "Natural A4",
  "Black Natural",
];

const DIAMOND_TYPES = [
  "Natural",
  "Lab-grown",
  "Polki",
  "Moissanite",
  "CZ",
  "CVD",
  "Natural A3",
  "Natural A4",
  "Black Natural",
  "None",
];

function _optionList(items, selected, placeholder) {
  const current = selected || "";
  const list = items.slice();
  if (current && !list.includes(current)) list.unshift(current);
  const blank = placeholder
    ? `<option value=""${!current ? " selected" : ""}>${placeholder}</option>`
    : "";
  return blank + list.map(s => {
    const safe = String(s).replace(/"/g, "&quot;");
    return `<option value="${safe}"${s === current ? " selected" : ""}>${s}</option>`;
  }).join("");
}

function stoneTypeOptions(selected) {
  return _optionList(STONE_TYPES, selected, "Choose stone type");
}

function diamondTypeOptions(selected) {
  const items = DIAMOND_TYPES.slice();
  if (!items.includes("-")) items.push("-");
  return _optionList(items, selected || "Natural");
}
