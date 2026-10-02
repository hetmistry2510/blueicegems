/* ===========================================
   Roles, Departments & Permissions
   Dynamic team management data
   =========================================== */

// --- Permission catalog (organized by category) ---
DATA.permissionCatalog = [
  {
    category: "Workspace & Boards",
    icon: "📋",
    items: [
      { key: "view_all_boards",     label: "View all boards",        sensitive: false },
      { key: "create_boards",       label: "Create boards",          sensitive: false },
      { key: "edit_boards",         label: "Edit board settings",    sensitive: false },
      { key: "delete_boards",       label: "Delete boards",          sensitive: true },
      { key: "create_cards",        label: "Create cards",           sensitive: false },
      { key: "edit_cards",          label: "Edit any card",          sensitive: false },
      { key: "delete_cards",        label: "Delete cards",           sensitive: true },
      { key: "assign_designers",    label: "Assign cards to members",sensitive: false },
      { key: "approve_designs",     label: "Approve designs / move stages", sensitive: false },
      { key: "manage_columns",      label: "Add/edit/delete columns",sensitive: false },
    ]
  },
  {
    category: "Clients",
    icon: "👥",
    items: [
      { key: "view_clients",        label: "View clients",            sensitive: false },
      { key: "create_clients",      label: "Add new clients",         sensitive: false },
      { key: "edit_clients",        label: "Edit client info",        sensitive: false },
      { key: "delete_clients",      label: "Delete clients",          sensitive: true },
      { key: "view_opportunity",    label: "View opportunity value %",sensitive: false },
    ]
  },
  {
    category: "Finance",
    icon: "💰",
    items: [
      { key: "view_invoices",       label: "View invoices",           sensitive: false },
      { key: "create_invoices",     label: "Create invoices",         sensitive: false },
      { key: "edit_invoices",       label: "Edit invoices",           sensitive: false },
      { key: "record_payments",     label: "Record payments",         sensitive: false },
      { key: "issue_refunds",       label: "Issue refunds",           sensitive: true },
      { key: "set_credit_limits",   label: "Set/change credit limits",sensitive: true },
      { key: "override_credit_hold",label: "Override credit hold",    sensitive: true },
      { key: "view_cost_data",      label: "View cost data (sensitive)",sensitive: true },
      { key: "view_margin",         label: "View margin / profit",    sensitive: true },
    ]
  },
  {
  category: "Workflow",
  icon: "📦",
  items: [
    { key: "view_boards", label: "View Boards", sensitive: false },
    { key: "move_to_design", label: "Move To Design", sensitive: false },
    { key: "move_to_production", label: "Move To Production", sensitive: false },
    { key: "approve_qc", label: "Approve Quality Check", sensitive: false },
    { key: "mark_delivered", label: "Mark Delivered", sensitive: false }
  ]
},
  {
    category: "Catalog",
    icon: "💎",
    items: [
      { key: "view_catalog",        label: "View catalog",            sensitive: false },
      { key: "manage_catalog",      label: "Add/edit/delete products",sensitive: false },
      { key: "manage_pricing_tiers",label: "Configure pricing tiers", sensitive: true },
    ]
  },
  {
    category: "Reports",
    icon: "📊",
    items: [
      { key: "view_reports",        label: "Access reports",          sensitive: false },
      { key: "view_pnl",            label: "View P&L (sensitive)",    sensitive: true },
      { key: "view_gst",            label: "View GST / tax reports",  sensitive: false },
      { key: "export_data",         label: "Export reports",          sensitive: false },
    ]
  },
  {
    category: "Team Management",
    icon: "👥",
    items: [
      { key: "invite_members",      label: "Invite new members",      sensitive: true },
      { key: "edit_members",        label: "Edit member profiles",    sensitive: true },
      { key: "remove_members",      label: "Remove members",          sensitive: true },
      { key: "manage_roles",        label: "Create/edit/delete roles",sensitive: true },
      { key: "manage_departments",  label: "Manage departments",      sensitive: true },
      { key: "view_salary",         label: "View hourly rates/salary",sensitive: true },
    ]
  },
  {
    category: "Automation & System",
    icon: "⚙️",
    items: [
      { key: "manage_automations",  label: "Create/edit automations", sensitive: true },
      { key: "view_audit_log",      label: "View audit log",          sensitive: false },
      { key: "manage_settings",     label: "System settings",         sensitive: true },
    ]
  },
];

// Helper to get all permission keys
function allPermissionKeys() {
  return DATA.permissionCatalog.flatMap(cat => cat.items.map(p => p.key));
}

// --- Roles (preset starting point; user can add more) ---
DATA.roles = [
  {
    id: "owner",
    name: "Owner",
    icon: "👑",
    color: "#1e2a5e",
    description: "Full system access. Business owner.",
    isSystem: true,
    permissions: allPermissionKeys(), // everything
  },
  {
    id: "sales",
    name: "Sales",
    icon: "💼",
    color: "#b46b00",
    description: "Handles client requests, approvals, follow-ups.",
    isSystem: false,
    permissions: [
      "view_all_boards","create_cards","edit_cards","approve_designs","manage_columns",
      "view_clients","create_clients","edit_clients","view_opportunity",
      "view_invoices","create_invoices","edit_invoices","record_payments",
      "view_catalog",
      "view_reports","view_gst","export_data",
      "view_audit_log",
    ]
  },
  {
    id: "hod",
    name: "Head of Design",
    icon: "🎨",
    color: "#6d28d9",
    description: "Assigns work, tracks designer workload and progress.",
    isSystem: false,
    permissions: [
      "view_all_boards","create_cards","edit_cards","assign_designers","manage_columns",
      "view_clients",
      "view_catalog",
      "view_reports","export_data",
    ]
  },
  {
    id: "designer",
    name: "Designer",
    icon: "✏️",
    color: "#117a4d",
    description: "Executes assigned designs, logs time, uploads files.",
    isSystem: false,
    permissions: [
      "view_all_boards","create_cards","edit_cards",
      "view_catalog",
    ]
  },
  {
    id: "accountant",
    name: "Accountant",
    icon: "📊",
    color: "#1a5fb4",
    description: "Manages invoices, payments, reconciliation, tax reports.",
    isSystem: false,
    permissions: [
      "view_invoices","create_invoices","edit_invoices","record_payments","issue_refunds",
      "view_clients",
      "view_reports","view_gst","export_data",
      "view_audit_log",
    ]
  },
  {
    id: "client",
    name: "Client",
    icon: "🙋",
    color: "#c9a86c",
    description: "External customer — submits orders, tracks progress, pays online.",
    isSystem: true,
    permissions: [
      "view_catalog",
    ]
  },
];

// --- Departments ---
DATA.departments = [
  { id: "d1", name: "Executive",      icon: "👑", color: "#1e2a5e", description: "Business leadership & ownership", manager: "u1" },
  { id: "d2", name: "Sales & CRM",    icon: "💼", color: "#b46b00", description: "Client relationships, deals, follow-ups", manager: "u2" },
  { id: "d3", name: "Design Studio",  icon: "🎨", color: "#6d28d9", description: "Creative design team — CAD, sketches, prototyping", manager: "u4" },
  { id: "d4", name: "Production",     icon: "🏭", color: "#a87a1e", description: "Manufacturing — wax, casting, setting, polish, QC", manager: null },
  { id: "d5", name: "Finance & Admin",icon: "📊", color: "#1a5fb4", description: "Accounts, tax, invoicing, operations", manager: "u9" },
];

// --- Assign each user a department & role-id (matches role string already used) ---
const _userDeptMap = {
  u1: { roleId: "owner",      departmentId: "d1" },
  u2: { roleId: "sales",      departmentId: "d2" },
  u3: { roleId: "sales",      departmentId: "d2" },
  u4: { roleId: "hod",        departmentId: "d3" },
  u5: { roleId: "designer",   departmentId: "d3" },
  u6: { roleId: "designer",   departmentId: "d3" },
  u7: { roleId: "designer",   departmentId: "d3" },
  u8: { roleId: "designer",   departmentId: "d3" },
  u9: { roleId: "accountant", departmentId: "d5" },
};
DATA.users.forEach(u => {
  const m = _userDeptMap[u.id];
  if (m) {
    u.roleId = m.roleId;
    u.departmentId = m.departmentId;
  } else {
    // Newly created users (after data load): default to their existing role string + no dept
    u.roleId = u.role;
    u.departmentId = null;
  }
});

// --- Helpers ---
function getRole(id)        { return DATA.roles.find(r => r.id === id); }
function getDepartment(id)  { return DATA.departments.find(d => d.id === id); }
function roleById(id)       { return getRole(id); }
function usersInRole(rid)   { return DATA.users.filter(u => (u.roleId || u.role) === rid); }
function usersInDepartment(did) { return DATA.users.filter(u => u.departmentId === did); }
function hasPermission(roleId, permKey) {
  const r = getRole(roleId);
  return r ? r.permissions.includes(permKey) : false;
}
function permissionMeta(key) {
  for (const cat of DATA.permissionCatalog) {
    const p = cat.items.find(i => i.key === key);
    if (p) return { ...p, category: cat.category };
  }
  return null;
}

// Color/icon palettes for new roles/departments
const ROLE_COLORS = ["#1e2a5e","#b46b00","#6d28d9","#117a4d","#1a5fb4","#b3261e","#0f766e","#a87a1e","#475569","#d63b32"];
const ROLE_ICONS = ["👑","💼","🎨","✏️","📊","🛠","🔧","🏭","📞","🛒","💎","🎯","🚀","⚙️","🙋"];

// =============================================================
// PRIVACY: Client data is OWNER-ONLY. Other internal users see
// only client codes. Clients see employees as codes only too.
// =============================================================

// Assign codes to every user (EMP-001, EMP-002...)
DATA.users.forEach((u, i) => {
  if (!u.code) u.code = "EMP-" + String(i + 1).padStart(3, "0");
});

// Privacy helpers ----------------------------------------------
function isPrivilegedForClientData() {
  // Owner sees full client info. Everyone else sees only the code.
  return AppState && AppState.role === "owner";
}

function isClientView() {
  return AppState && AppState.role === "client";
}

// Returns the client display name for the current viewer
function clientLabel(clientId) {
  const cl = clientById(clientId);
  if (!cl) return "—";
  if (isPrivilegedForClientData()) return cl.name;
  if (isClientView()) return cl.name; // viewing themselves — fine
  return cl.code; // Sales / HOD / Designer / Accountant see code only
}

// Returns the employee display name for the current viewer
function userLabel(userId) {
  const u = userById(userId);
  if (!u) return "—";
  if (isClientView()) return u.code || "EMP-?"; // Client sees employee code
  return u.name;
}

// Initials/avatar text — for client viewers, show code-style chars
function userInitialsForView(userId) {
  const u = userById(userId);
  if (!u) return "?";
  if (isClientView()) {
    const c = u.code || "EMP-?";
    return c.split("-").pop().slice(-2);
  }
  return u.initials;
}

// Avatar color — keep consistent across views but neutralize for client
function userColorForView(userId) {
  const u = userById(userId);
  if (!u) return "#888";
  if (isClientView()) return "#6b7280"; // Neutral gray for all employees, hides identity
  return u.color;
}

// For inline tooltips on avatars / mentions
function userTooltip(userId) {
  const u = userById(userId);
  if (!u) return "";
  if (isClientView()) return `${u.code} · ${u.roleId || u.role}`;
  return u.name;
}
