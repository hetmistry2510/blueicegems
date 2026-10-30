/* ===========================================
   App Router + State
   =========================================== */

const NAV_INTERNAL = [
  { section: "Workspace", items: [
  { id: "dashboard", label: "Dashboard", icon: "🏠" },
  { id: "attendance", label: "Attendance", icon: "🕒" },
  { id: "kanban", label: "Boards", icon: "📋" },
  { id: "calendar", label: "Calendar", icon: "📅" },
    
    { id: "mytasks", label: "My Tasks", icon: "✅", count: () => {
      if (typeof Session !== "undefined" && Session.isPreviewing && Session.isPreviewing()) {
        const ids = Session.scopeIds();
        return DATA.cards.filter(c => !c.archived && (c.assignees || []).some(id => ids.includes(id))).length;
      }
      const uid = getCurrentUserId();
      const cards = DATA.cards.filter(c => (c.assignees || []).includes(uid) && !c.archived).length;
      const todos = (DATA.personalTodos?.[uid] || []).filter(t => !t.done).length;
      return cards + todos;
    } },
  ]},
  { section: "Business", items: [
    { id: "clients", label: "Clients", icon: "👥", count: () => DATA.clients.length, perm: "view_clients", ownerOnly: true },
    { id: "catalog", label: "Catalog", icon: "💎", count: () => DATA.catalog.length, perm: "view_catalog" },
    { id: "team", label: "Team & Permissions", icon: "🧑‍🎨", hideFor: ["designer", "production"] },
  ]},
  { section: "Orders", items: [
    { id: "quotes", label: "Quotes", icon: "📝", perm: "view_invoices" },
    { id: "shipping", label: "Shipping", icon: "📦" },
  ]},
  { section: "Finance", items: [
    { id: "finance", label: "Finance Overview", icon: "💰", perm: "view_invoices" },
    { id: "finance.invoices", label: "Invoices", icon: "🧾", count: () => DATA.invoices.length, perm: "view_invoices" },
    { id: "finance.payments", label: "Payments", icon: "💳", perm: "view_invoices" },
    { id: "finance.memos", label: "Credit Memos", icon: "↩", perm: "view_invoices" },
    { id: "finance.statements", label: "Statements", icon: "📬", perm: "view_invoices" },
    { id: "finance.credit", label: "Credit Limits", icon: "🔐", perm: "set_credit_limits", ownerOnly: true },
  ]},
  { section: "Jewelry Floor", items: [
    { id: "floor", label: "Floor", icon: "⚒️", hideFor: ["designer", "production"] },
  ]},
  { section: "Insights", items: [
    { id: "reports", label: "Reports", icon: "📊", perm: "view_reports" },
    { id: "activity", label: "Activity Log", icon: "📜", perm: "view_audit_log" },
  ]},
];
const NAV_CLIENT = [
  { section: "Order Boards", items: [
    { id: "dashboard", label: "Dashboard", icon: "🏠" },
    { id: "client-boards", label: "My Boards", icon: "📦" },
    { id: "calendar", label: "Calendar", icon: "📅" },
    { id: "client-mytasks", label: "My Tasks", icon: "✅" },
  ]},
  { section: "Client Portal", items: [
    { id: "client-finance", label: "Payments & Invoices", icon: "💰", clientPerm: ["invoice","payment"] },
    { id: "client-team", label: "Team & Permissions", icon: "🔐", primaryOnly: true },
  ]},
];
// Default users per role
const DEFAULT_USERS = {
  owner: { name: "Aarav Mehta", role: "Owner", initials: "AM", color: "#1e2a5e" },
  sales: { name: "Priya Shah", role: "Sales", initials: "PS", color: "#b46b00" },
  hod:   { name: "Neha Kapoor", role: "Head of Design", initials: "NK", color: "#6d28d9" },
  designer: { name: "Riya Patel", role: "Designer", initials: "RP", color: "#117a4d" },
  production: { name: "Vikram Verma", role: "Production", initials: "VV", color: "#b45309" },
  client: { name: "Rakesh Indi", role: "Client · Indi Jewels", initials: "RI", color: "#c9a86c" },
};

const AppState = {
  role: "owner",
  view: "dashboard",
  subroute: null,

  // Enter the app after login (or demo). Sets role, syncs the role switcher, renders.
  enterApp(role) {
    this.setRole(role || (typeof Session !== "undefined" ? Session.roleId() : "owner"));
    this._syncRoleSwitcher();
  },

  setRole(role) {
    const norm = (role || "").toLowerCase();
    this.role = norm;
    document.body.className = "role-" + norm + (norm === "client" ? " client-mode" : "");
    this.view = "dashboard";
    this.subroute = null;
    if (typeof PhoneBack !== "undefined") PhoneBack.reset("dashboard", null);
    if (typeof Kanban !== "undefined") {
      Kanban.view = "projects";
      Kanban.currentBoardId = null;
    }
    this.updateUserChip();
    this.render();
    this._syncRoleSwitcher();
    if (typeof Notifications !== 'undefined') Notifications.updateBadge();
    if (typeof SearchUI !== "undefined") SearchUI.consumePending();
  },

  // Only the signed-in owner can preview other departments. It stays available
  // while they are previewing, so they can switch back.
  _syncRoleSwitcher() {
    const wrap = document.querySelector(".role-switcher");
    const realOwner = typeof Session !== "undefined"
      && Session.user
      && Session.user.roleId === "owner"
      && !(Session.isSubUser && Session.isSubUser());
    if (wrap) wrap.style.display = realOwner ? "" : "none";
    const select = document.getElementById("roleSelect");
    if (select && realOwner && this.role) select.value = this.role;
    document.getElementById("logoutBtn")?.remove();
  },

  updateUserChip() {
    const chip = document.getElementById("userChip");
    const sidebarBox = document.getElementById("sidebarUserBox");
    const d = (typeof Session !== "undefined" && Session.display)
      ? Session.display()
      : (() => { const u = DEFAULT_USERS[this.role]; return { name: u.name, roleLabel: u.role, initials: u.initials, color: u.color }; })();

    if (chip) {
      chip.innerHTML = `
        <div class="avatar" style="background:${d.color};">${d.initials}</div>
        <div>
          <div class="user-name">${d.name}</div>
          <div class="user-role">${d.roleLabel}</div>
        </div>
        <span class="user-menu-caret" aria-hidden="true">▾</span>
      `;
    }

    if (sidebarBox) {
      sidebarBox.innerHTML = `
        <div class="sidebar-user-card">
          <div class="sidebar-user-avatar" style="background:${d.color};">${d.initials}</div>
          <div class="sidebar-user-info">
            <div class="sidebar-user-name">${d.name}</div>
            <div class="sidebar-user-role">${d.roleLabel}</div>
          </div>
          <button class="sidebar-logout-btn" id="sidebarLogoutBtn" title="Sign out" aria-label="Sign out" onclick="if(window.Auth && typeof Auth.signOut === 'function') { Auth.signOut(); } else { AppState.enterApp('owner'); }">
            <span class="sidebar-logout-icon">⎋</span>
          </button>
        </div>
      `;
    }
  },

  navigate(view, sub = null) {
    if (view === "boards") view = "kanban";
    this.view = view;
    this.subroute = sub;
    if (typeof PhoneBack !== "undefined") PhoneBack.record(view, sub);
    this.render();
  },

  refresh() { this.render(); },

  render() {
    this.renderNav();
    this.renderContent();
    if (typeof Notifications !== 'undefined') Notifications.updateBadge();
  },

  renderNav() {
    const nav = (this.role === "client") ? NAV_CLIENT : NAV_INTERNAL;
    const html = nav.map(section => {
      const items = (section.items || [])
        .filter(item => !item.ownerOnly || this.role === "owner")
        .filter(item => !item.hideFor || !item.hideFor.includes(this.role))
        .filter(item => !item.primaryOnly || !(typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser()))
        .filter(item => {
          if (!item.clientPerm) return true;
          if (typeof Session === "undefined" || !Session.hasClientPerm) return true;
          const perms = Array.isArray(item.clientPerm) ? item.clientPerm : [item.clientPerm];
          return perms.some(p => Session.hasClientPerm(p));
        })
        .filter(item => {
          // Permission gate (only enforced in live/login mode; demo shows everything for the role)
          if (!item.perm) return true;
          if (typeof Session === "undefined") return true;
          if (!Session.isLive) return true;       // demo: rely on role-based content
          return Session.can(item.perm);
        })
        .map(item => {
          let id = item.id;
          let active = false;
          if (id.includes(".")) {
            const [base, sub] = id.split(".");
            active = this.view === base && this.subroute === sub;
          } else {
            active = this.view === id;
          }
          const count = typeof item.count === "function" ? item.count() : null;
          return `
            <div class="nav-item ${active ? 'active' : ''}" onclick="navigate('${id}')">
              <span class="nav-icon">${item.icon}</span>
              <span>${item.label}</span>
              ${count !== null ? `<span class="nav-count">${count}</span>` : ''}
            </div>
          `;
        }).join("");
      return items ? `
        <div class="nav-section">
          <div class="nav-section-title">${section.section}</div>
          ${items}
        </div>
      ` : "";
    }).join("");
    document.getElementById("nav").innerHTML = html;
  },

  renderContent() {
    const view = this.view;
    const role = this.role;

    // Internal views
   if (view === "dashboard") return Dashboard.render(role);
   if (view === "attendance") return Attendance.render();
   if (view === "kanban" || view === "boards") return Kanban.render(role);
    if (view === "clients") {
      if (role !== "owner") return renderLocked("Clients data is restricted", "Only the Owner can view client information (names, contact details, credit profiles). Everyone else sees client codes only.");
      return Clients.render(role);
    }
    if (view === "catalog") return Catalog.render(role);
    if (view === "team") {
      if (role === "designer" || role === "production") return renderLocked("Team & Permissions is not available", "This page is hidden for Designer and Production.");
      return Team.render(role);
    }
    if (view === "reports") return Reports.render(role);
    if (view === "finance") return Finance.render(role);
    if (view === "quotes") return Commerce.renderQuotes();
    if (view === "shipping") return Commerce.renderShipping();
    if (view === "floor") {
      if (role === "designer" || role === "production") return renderLocked("Floor is not available", "This page is hidden for Designer and Production.");
      return Commerce.renderFloor();
    }
    if (view === "voice-order") {
      if (typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser() && !Session.hasClientPerm("editor")) {
        return renderLocked("You don't have permission to submit orders", "Ask your account owner to grant you Editor access to submit new design requests.");
      }
      return VoiceOrder.render(role);
    }
    if (view === "watch-orders") return ClientPortal.renderWatchOrders();
    if (view === "client-boards") return ClientPortal.renderMyBoards();
    if (view === "client-mytasks") return ClientPortal.renderMyTasks();
    if (view === "client-order-board") return ClientPortal.openClientBoard(); // legacy id, kept working
    if (view === "create-client-board") {
      const cl = (typeof ClientPortal !== "undefined" && ClientPortal.getClient) ? ClientPortal.getClient() : null;
      return Forms.newBoard(null, { clientId: cl ? cl.id : null });
    }
    if (view === "client-finance") {
      if (typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser()
          && !Session.hasClientPerm("invoice") && !Session.hasClientPerm("payment")) {
        return renderLocked("You don't have access to Payments & Invoices", "Ask your account owner to grant you Invoice or Payment access.");
      }
      return ClientPortal.renderFinance();
    }
    if (view === "client-team") {
      if (typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser()) {
        return renderLocked("Owner-only", "Only your account owner can view or manage team member access. Contact them if you need a permission changed.");
      }
      return ClientPortal.renderTeam();
    }
    if (view === "notifications") return renderNotifications();
    if (view === "activity") return renderActivity();
    if (view === "calendar") return renderCalendar();
    if (view === "mytasks") return renderMyTasks();

    // Default
    Dashboard.render(role);
  },
};

// ===== Global helpers =====
function navigate(viewOrId) {
  if (viewOrId === "boards") viewOrId = "kanban";
  if (viewOrId.includes(".")) {
    const [base, sub] = viewOrId.split(".");
    AppState.navigate(base, sub);
  } else {
    AppState.navigate(viewOrId);
  }
}

function navigateSub(view, sub) {
  AppState.navigate(view, sub);
}

function profileText(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

// Desktop account menu on the top-bar name (See profile / Log out).
const UserMenu = {
  toggle(e) {
    if (e && typeof e.stopPropagation === "function") e.stopPropagation();
    const pop = document.getElementById("userMenuPopover");
    if (!pop) return;
    if (pop.hidden) this.open();
    else this.close();
  },

  open() {
    const pop = document.getElementById("userMenuPopover");
    const chip = document.getElementById("userChip");
    if (!pop) return;
    if (typeof Notifications !== "undefined" && Notifications.closePopover) Notifications.closePopover();
    pop.hidden = false;
    chip?.setAttribute("aria-expanded", "true");
    if (!this._outside) {
      this._outside = (ev) => {
        const wrap = document.getElementById("userMenu");
        if (wrap && !wrap.contains(ev.target)) UserMenu.close();
      };
      setTimeout(() => {
        if (this._outside) document.addEventListener("click", this._outside);
      }, 0);
    }
    if (!this._onEsc) {
      this._onEsc = (ev) => { if (ev.key === "Escape") UserMenu.close(); };
      document.addEventListener("keydown", this._onEsc);
    }
  },

  close() {
    const pop = document.getElementById("userMenuPopover");
    const chip = document.getElementById("userChip");
    if (pop) pop.hidden = true;
    chip?.setAttribute("aria-expanded", "false");
    if (this._outside) {
      document.removeEventListener("click", this._outside);
      this._outside = null;
    }
    if (this._onEsc) {
      document.removeEventListener("keydown", this._onEsc);
      this._onEsc = null;
    }
  },

  seeProfile() {
    this.close();
    const esc = profileText;
    const money = (n) => (typeof inr === "function" ? inr(Math.round(Number(n) || 0)) : String(Math.round(Number(n) || 0)));
    const p = UserMenu._currentProfile();
    const email = ((p.rows || []).find((r) => r[0] === "Email") || [])[1] || "";
    const f = UserMenu._figures();
    const modal = document.getElementById("modal");
    const backdrop = document.getElementById("modalBackdrop");
    if (!modal || !backdrop) return;

    const detailRows = (p.rows || []).filter((r) => r[1] != null && String(r[1]).trim() !== "").map(([k, v]) => `
      <div class="profile-row">
        <dt>${esc(k)}</dt>
        <dd>${esc(v)}</dd>
      </div>`).join("");

    const stats = [
      { label: "Total orders", value: String(f.totalOrders), sub: "On the boards" },
      { label: "Revenue", value: money(f.revenue), sub: f.revenueMtd ? `This month ${money(f.revenueMtd)}` : "Collected so far" },
      { label: "Receivables", value: money(f.receivables), sub: f.overdue ? `${f.overdue} overdue` : "Still to collect" },
      { label: "Clients", value: String(f.clientCount), sub: `${f.invoiceCount} invoices` },
      { label: "Pipeline", value: money(f.pipeline), sub: "Weighted order value" },
      { label: "Payments", value: String(f.paymentCount), sub: "Recorded receipts" },
    ];

    const statHtml = stats.map((s) => `
      <div class="profile-stat">
        <div class="profile-stat-label">${esc(s.label)}</div>
        <div class="profile-stat-value">${esc(s.value)}</div>
        ${s.sub ? `<div class="profile-stat-sub">${esc(s.sub)}</div>` : ""}
      </div>`).join("");

    const orderRows = f.orders.map((c) => {
      const value = Number(c.budget || c.price || c.orderValue || c.amount || 0);
      return `<tr>
        <td><strong>${esc(c.title || c.name || "Order")}</strong><div class="profile-order-id">${esc(c.id || "")}</div></td>
        <td>${esc(c.clientName || "—")}</td>
        <td>${esc(UserMenu._statusLabel(c))}</td>
        <td>${value > 0 ? esc(money(value)) : "—"}</td>
      </tr>`;
    }).join("");

    const revenueRows = f.revenueRows.map((inv) => `<tr>
        <td><strong>${esc(inv.id || "Invoice")}</strong></td>
        <td>${esc(inv.clientName || "—")}</td>
        <td>${esc(money(inv.amount))}</td>
        <td>${esc(inv.status || "open")}</td>
      </tr>`).join("");

    modal.style.maxWidth = "760px";
    modal.innerHTML = `
      <div class="modal-header">
        <div>
          <h2 class="modal-title">Profile</h2>
          <div class="modal-subtitle">${esc(p.name)} · ${esc(p.roleLabel)}</div>
        </div>
        <button class="modal-close" type="button" onclick="closeModal()" aria-label="Close">×</button>
      </div>
      <div class="modal-body">
        <div class="profile-sheet">
          <div class="profile-sheet-avatar" style="background:${UserMenu._color(p.color)};">${esc(p.initials)}</div>
          <div>
            <div class="profile-sheet-name">${esc(p.name)}</div>
            <div class="profile-sheet-role">${esc(p.roleLabel)}${email ? " · " + esc(email) : ""}</div>
          </div>
        </div>
        <div class="profile-stats">${statHtml}</div>
        <h3 class="profile-block-title">Orders</h3>
        <div class="profile-table-wrap">
          ${orderRows ? `<table class="profile-orders">
            <thead><tr><th>Order name</th><th>Client</th><th>Status</th><th>Value</th></tr></thead>
            <tbody>${orderRows}</tbody>
          </table>` : `<div class="profile-empty">No orders yet.</div>`}
        </div>
        <h3 class="profile-block-title">Revenue</h3>
        <div class="profile-table-wrap">
          ${revenueRows ? `<table class="profile-orders">
            <thead><tr><th>Invoice</th><th>Client</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>${revenueRows}</tbody>
          </table>` : `<div class="profile-empty">No revenue recorded yet.</div>`}
        </div>
        ${detailRows ? `<dl class="profile-rows">${detailRows}</dl>` : ""}
        <div style="display:flex;justify-content:flex-end;margin-top:16px;">
          <button type="button" class="btn" onclick="closeModal()">Close</button>
        </div>
      </div>`;
    backdrop.hidden = false;
  },

  logout() {
    this.close();
    if (window.Auth && typeof Auth.signOut === "function") Auth.signOut();
    else AppState.enterApp("owner");
  },

  _color(c) {
    return /^#[0-9a-fA-F]{3,8}$/.test(c || "") ? c : "#1e2a5e";
  },

  _statusLabel(card) {
    if (!card) return "Open";
    if (typeof getBoardColumn === "function" && card.boardId && card.status) {
      const col = getBoardColumn(card.boardId, card.status);
      if (col?.name) return col.name;
    }
    if (typeof statusMeta === "function") {
      const meta = statusMeta(card.status);
      if (meta?.name) return meta.name;
    }
    const raw = String(card.status || "Open").replace(/[_-]+/g, " ");
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  },

  _figures() {
    const role = (typeof Session !== "undefined" && Session.roleId) ? Session.roleId() : (AppState.role || "owner");
    const allCards = (DATA.cards || []).filter((c) => !c.archived);
    const allInvoices = DATA.invoices || [];
    const allClients = DATA.clients || [];
    let cards = allCards;
    let invoices = allInvoices;
    let clientCount = allClients.length;

    const isClient = role === "client" || (typeof Session !== "undefined" && Session.subUser);
    if (isClient && typeof Session !== "undefined" && Session.clientId) {
      const cid = Session.clientId();
      cards = allCards.filter((c) => c.clientId === cid);
      invoices = allInvoices.filter((i) => i.clientId === cid);
      clientCount = 1;
    } else if (role === "designer" || role === "production" || role === "hod") {
      const uid = (typeof Session !== "undefined" && Session.userId) ? Session.userId() : null;
      const mine = uid ? allCards.filter((c) => (c.assignees || []).includes(uid)) : [];
      if (mine.length) cards = mine;
    }

    const revenue = invoices.reduce((sum, inv) => sum + (Number(inv.paid) || 0), 0);
    const receivables = invoices.reduce((sum, inv) => sum + Math.max(0, (Number(inv.amount) || 0) - (Number(inv.paid) || 0)), 0);
    const overdue = invoices.filter((inv) => inv.status === "overdue").length;
    const useCompanyPipeline = !isClient && (role === "owner" || role === "sales") && DATA.computed && DATA.computed.pipelineValue;
    const pipeline = useCompanyPipeline
      ? Number(DATA.computed.pipelineValue) || 0
      : cards.reduce((sum, c) => sum + (Number(c.budget) || Number(c.price) || 0), 0);
    const payments = isClient && typeof Session !== "undefined" && Session.clientId
      ? (DATA.payments || []).filter((pay) => pay.clientId === Session.clientId())
      : (DATA.payments || []);
    const revenueMtd = (!isClient && typeof mtdRevenue === "function") ? mtdRevenue() : 0;
    const orders = cards.slice().sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))).slice(0, 8);
    const revenueRows = invoices.slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).slice(0, 6);

    return {
      totalOrders: cards.length,
      openOrders: cards.length,
      revenue,
      revenueMtd,
      receivables,
      overdue,
      clientCount,
      invoiceCount: invoices.length,
      paymentCount: payments.length,
      pipeline,
      orders,
      revenueRows,
    };
  },

  _currentProfile() {
    const display = (typeof Session !== "undefined" && Session.display)
      ? Session.display()
      : (() => {
          const u = DEFAULT_USERS[AppState.role] || DEFAULT_USERS.owner;
          return { name: u.name, roleLabel: u.role, initials: u.initials, color: u.color };
        })();

    if (typeof Session !== "undefined" && Session.subUser) {
      const cl = Session.client ? Session.client() : null;
      return {
        name: display.name,
        roleLabel: display.roleLabel,
        initials: display.initials,
        color: display.color,
        rows: [
          ["Email", Session.subUser.email],
          ["Company", cl?.name],
          ["Account", "Client team member"],
        ],
      };
    }

    if (typeof Session !== "undefined" && Session.isClient && Session.isClient()) {
      const cl = Session.client ? Session.client() : null;
      return {
        name: display.name,
        roleLabel: display.roleLabel,
        initials: display.initials,
        color: display.color,
        rows: [
          ["Company", cl?.name],
          ["Email", cl?.email || (Session.user && Session.user.email)],
          ["Phone", cl?.phone],
          ["City", cl?.city],
        ],
      };
    }

    const live = typeof Session !== "undefined" && Session.user && Session.isPreviewing && !Session.isPreviewing();
    const uid = live ? Session.user.id : (typeof Session !== "undefined" && Session.userId ? Session.userId() : null);
    const u = (uid && typeof userById === "function") ? userById(uid) : null;
    const dept = (u && typeof getDepartment === "function") ? getDepartment(u.departmentId) : null;
    const role = (u && typeof getRole === "function") ? getRole(u.roleId || u.role) : null;
    const rows = [
      ["Email", (live && Session.user.email) || u?.email],
      ["Code", (live && Session.user.code) || u?.code],
      ["Role", role ? `${role.icon} ${role.name}` : display.roleLabel],
      ["Department", dept ? `${dept.icon} ${dept.name}` : null],
      ["Specialty", (u?.specialty || []).join(", ") || null],
    ];
    if (typeof Session !== "undefined" && Session.user && Session.isPreviewing && Session.isPreviewing()) {
      rows.unshift(["Signed in as", Session.user.name]);
    }
    return {
      name: display.name,
      roleLabel: display.roleLabel,
      initials: display.initials,
      color: display.color,
      rows,
    };
  },
};
window.UserMenu = UserMenu;

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(window._toastT);
  window._toastT = setTimeout(() => { t.hidden = true; }, 2400);
}

// Short notice under the top bar. Also kept in the bell for the owner
// and whoever is signed in, so it can be read after the banner goes away.
function showActivityBanner({ title, text, type = "info", level = "info", cardId = null, clientId = null } = {}) {
  const el = document.getElementById("activityBanner");
  if (!el || !text) return;

  const icon = type === "client_added" ? "👤" : "📌";
  el.replaceChildren();
  const iconEl = document.createElement("div");
  iconEl.className = "activity-banner-icon";
  iconEl.textContent = icon;
  const copy = document.createElement("div");
  copy.className = "activity-banner-copy";
  const titleEl = document.createElement("div");
  titleEl.className = "activity-banner-title";
  titleEl.textContent = title || "Update";
  const textEl = document.createElement("div");
  textEl.className = "activity-banner-text";
  textEl.textContent = text;
  copy.append(titleEl, textEl);
  el.append(iconEl, copy);

  el.hidden = false;
  el.classList.remove("is-in");
  void el.offsetWidth;
  el.classList.add("is-in");
  el.onclick = () => {
    el.hidden = true;
    const role = (AppState.role || "owner");
    if (cardId && typeof Kanban !== "undefined" && Kanban.openCard) Kanban.openCard(cardId, role);
    else if (clientId && typeof Clients !== "undefined" && Clients.openProfile) Clients.openProfile(clientId, role);
  };

  clearTimeout(window._activityBannerT);
  window._activityBannerT = setTimeout(() => { el.hidden = true; }, 4500);

  const role = (AppState.role || "owner").toLowerCase();
  const roles = role === "owner" ? ["owner"] : ["owner", role];
  if (typeof notifyRoles === "function") {
    notifyRoles(roles, { title: title || "Update", text, type, level, cardId, clientId });
  }
  if (typeof Notifications !== "undefined") {
    Notifications.updateBadge();
    const popover = document.getElementById("notificationsPopover");
    if (popover && popover.style.display !== "none") {
      Notifications.renderPopover(Notifications.currentTab || "all");
    }
  }
  if (AppState.view === "notifications" && typeof renderNotifications === "function") {
    renderNotifications();
  }
}

function announceCardMoved(card, fromBoardId, fromColId, toBoardId, toColId) {
  if (!card || (fromBoardId === toBoardId && fromColId === toColId)) return;
  const fromCol = typeof getBoardColumn === "function" ? getBoardColumn(fromBoardId, fromColId) : null;
  const toCol = typeof getBoardColumn === "function" ? getBoardColumn(toBoardId, toColId) : null;
  const fromBoard = typeof getBoard === "function" ? getBoard(fromBoardId) : null;
  const toBoard = typeof getBoard === "function" ? getBoard(toBoardId) : null;
  const fromName = fromCol?.name || "its list";
  const toName = toCol?.name || "another list";
  const fromLabel = fromBoardId !== toBoardId && fromBoard?.name ? `${fromBoard.name} · ${fromName}` : fromName;
  const toLabel = fromBoardId !== toBoardId && toBoard?.name ? `${toBoard.name} · ${toName}` : toName;
  const name = card.title || card.id || "Card";
  showActivityBanner({
    title: "Card moved",
    text: `"${name}" moved from ${fromLabel} to ${toLabel}.`,
    type: "card_moved",
    cardId: card.id,
    clientId: card.clientId || null,
  });
}

function announceClientAdded(client) {
  if (!client) return;
  showActivityBanner({
    title: "New client added",
    text: `${client.name || "A client"} was added.`,
    type: "client_added",
    level: "success",
    clientId: client.id || null,
  });
}

// Locked / no-permission page
function renderLocked(title, message) {
  const html = `
    <div class="page-header">
      <div>
        <h1 class="page-title">🔒 ${title}</h1>
      </div>
    </div>
    <div class="card" style="text-align:center;padding:40px 24px;">
      <div style="font-size:60px;margin-bottom:14px;">🔒</div>
      <div style="font-size:14px;color:var(--color-text-soft);max-width:520px;margin:0 auto;">${message}</div>
      <button class="btn btn-primary" style="margin-top:18px;" onclick="navigate('dashboard')">← Back to Dashboard</button>
    </div>
  `;
  document.getElementById("content").innerHTML = html;
}

// Compute a human-friendly relative time ("Just now", "5 min ago", "3 hours
// ago", "2 days ago") from a real timestamp - recalculated every render,
// instead of a static string frozen at the moment a notification was created.
function notificationRelativeTime(n) {
  const iso = n?.createdAt;
  if (!iso) return n?.time || "Recent";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return n?.time || "Recent";
  const diffMs = Date.now() - then;
  if (diffMs < 0) return "Just now";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  if (days < 28) {
    const weeks = Math.floor(days / 7);
    return `${weeks}w ago`;
  }
  return typeof fmtDate === "function" ? fmtDate(iso) : iso.slice(0, 10);
}


// =============================================================
// Notifications Manager & Dropdown Popover
// =============================================================
const Notifications = {
  _STORAGE_KEY: "aurum_read_notifications",
  currentTab: "all",
  _outsideClickListener: null,
  _escListener: null,

  _getReadIds() {
    try {
      return JSON.parse(localStorage.getItem(this._STORAGE_KEY) || "[]");
    } catch (e) {
      return [];
    }
  },

  _saveReadIds(ids) {
    try {
      localStorage.setItem(this._STORAGE_KEY, JSON.stringify(ids));
    } catch (e) {}
  },

  isRead(id) {
    return this._getReadIds().includes(id);
  },

  markRead(id) {
    const readIds = this._getReadIds();
    if (!readIds.includes(id)) {
      readIds.push(id);
      this._saveReadIds(readIds);
    }
    if (DATA.notifications) {
      const item = DATA.notifications.find(n => n.id === id);
      if (item) item.unread = false;
    }
    this.updateBadge();
    const popover = document.getElementById("notificationsPopover");
    if (popover && popover.style.display !== "none") {
      this.renderPopover(this.currentTab || "all");
    }
    if (AppState.view === "notifications") {
      renderNotifications();
    }
  },

  markAllRead() {
    const role = (AppState.role || "owner").toLowerCase();
    const list = this.getForRole(role);
    const readIds = this._getReadIds();
    list.forEach(n => {
      n.unread = false;
      if (!readIds.includes(n.id)) readIds.push(n.id);
    });
    this._saveReadIds(readIds);
    this.updateBadge();
    showToast("✓ All notifications marked as read");
    if (AppState.view === "notifications") {
      renderNotifications();
    }
    const popover = document.getElementById("notificationsPopover");
    if (popover && popover.style.display !== "none") {
      this.renderPopover(this.currentTab || "all");
    }
  },

  togglePopover(event) {
    if (event && typeof event.stopPropagation === "function") {
      event.stopPropagation();
    }
    const popover = document.getElementById("notificationsPopover");
    if (!popover) return;
    const isVisible = popover.style.display === "flex" || popover.style.display === "block";
    if (isVisible) {
      this.closePopover();
    } else {
      this.openPopover();
    }
  },

  openPopover() {
    const popover = document.getElementById("notificationsPopover");
    if (!popover) return;
    this.renderPopover(this.currentTab || "all");
    popover.style.display = "flex";

    // Auto-adjust right position to prevent viewport overflow
    const bellBtn = document.getElementById("notifBellBtn");
    if (bellBtn) {
      const bellRect = bellBtn.getBoundingClientRect();
      const naturalRight = bellRect.right + 80;
      if (naturalRight > window.innerWidth - 14) {
        const excess = naturalRight - (window.innerWidth - 14);
        popover.style.right = `${-80 + excess}px`;
      } else {
        popover.style.right = "-80px";
      }
    }

    if (!this._outsideClickListener) {
      this._outsideClickListener = (e) => {
        const wrap = document.getElementById("notifWrapper");
        if (wrap && !wrap.contains(e.target)) {
          Notifications.closePopover();
        }
      };
      setTimeout(() => {
        if (this._outsideClickListener) {
          document.addEventListener("click", this._outsideClickListener);
        }
      }, 10);
    }
    if (!this._escListener) {
      this._escListener = (e) => {
        if (e.key === "Escape") {
          Notifications.closePopover();
        }
      };
      document.addEventListener("keydown", this._escListener);
    }
  },

  closePopover() {
    const popover = document.getElementById("notificationsPopover");
    if (popover) {
      popover.style.display = "none";
    }
    if (this._outsideClickListener) {
      document.removeEventListener("click", this._outsideClickListener);
      this._outsideClickListener = null;
    }
    if (this._escListener) {
      document.removeEventListener("keydown", this._escListener);
      this._escListener = null;
    }
  },

  setTab(tab) {
    this.currentTab = tab;
    this.renderPopover(tab);
  },

  renderPopover(tab = "all") {
    const popover = document.getElementById("notificationsPopover");
    if (!popover) return;
    this.currentTab = tab;
    const role = (AppState.role || "owner").toLowerCase();
    const allList = this.getForRole(role);
    const unreadCount = allList.filter(n => n.unread).length;
    const totalCount = allList.length;
    const list = tab === "unread" ? allList.filter(n => n.unread) : allList;
    const roleInfo = DEFAULT_USERS[role] || { role: (role.charAt(0).toUpperCase() + role.slice(1)), color: "var(--color-primary)" };
    const roleLabel = roleInfo.role;
    const roleColor = roleInfo.color || "var(--color-primary)";

    const html = `
      <div class="notif-header">
        <div class="notif-header-top">
          <div class="notif-header-title">
            <span style="font-size:16px;">🔔</span>
            <span style="font-weight:700; font-size:14px; color:var(--color-text);">Notifications</span>
            <span class="label-pill" style="font-size:10px; text-transform:uppercase; font-weight:700; padding:2px 8px; border-radius:12px; background:${roleColor}; color:#fff;">${esc(roleLabel)}</span>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            ${unreadCount > 0 ? `
              <button class="btn btn-sm btn-ghost" onclick="Notifications.markAllRead()" style="font-size:11px; padding:3px 8px; color:var(--color-primary); font-weight:600;">
                ✓ Mark all read
              </button>
            ` : ""}
            <button class="notif-close-btn" onclick="Notifications.closePopover()" aria-label="Close notifications">✕</button>
          </div>
        </div>
        <div class="notif-tabs">
          <button class="notif-tab ${tab === 'all' ? 'active' : ''}" onclick="Notifications.setTab('all')">
            All <span style="opacity:0.85; margin-left:2px;">(${totalCount})</span>
          </button>
          <button class="notif-tab ${tab === 'unread' ? 'active' : ''}" onclick="Notifications.setTab('unread')">
            Unread <span style="opacity:0.85; margin-left:2px;">(${unreadCount})</span>
          </button>
        </div>
      </div>

      <div class="notif-list-scroll">
        ${list.length === 0 ? `
          <div style="padding:36px 16px; text-align:center; color:var(--color-text-muted);">
            <div style="font-size:32px; margin-bottom:8px;">🎉</div>
            <strong style="font-size:13.5px; color:var(--color-text); display:block; margin-bottom:4px;">
              ${tab === 'unread' ? 'No unread notifications' : 'All caught up!'}
            </strong>
            <div style="font-size:12px;">
              ${tab === 'unread' ? 'You have read all your notifications.' : `No notifications for ${esc(roleLabel)} right now.`}
            </div>
          </div>
        ` : list.map(n => {
          const isDanger = n.level === 'danger';
          const isWarn = n.level === 'warning';
          const isSuccess = n.level === 'success';

          const iconColor = isDanger ? 'var(--color-danger)' : isWarn ? 'var(--color-warning)' : isSuccess ? 'var(--color-success)' : 'var(--color-primary)';
          const iconBg = isDanger ? 'rgba(239, 68, 68, 0.12)' : isWarn ? 'rgba(245, 158, 11, 0.12)' : isSuccess ? 'rgba(16, 185, 129, 0.12)' : 'rgba(59, 130, 246, 0.12)';

          let icon = 'ℹ️';
          if (n.type === 'card_moved') icon = '📌';
          else if (n.type === 'client_added') icon = '👤';
          else if (n.type === 'approval') icon = '📋';
          else if (n.type === 'invoice') icon = '💳';
          else if (n.type === 'credit') icon = '⚠️';
          else if (n.type === 'order') icon = '💎';
          else if (n.type === 'design') icon = '🎨';
          else if (n.type === 'assignment') icon = '👤';
          else if (n.type === 'payment') icon = '💵';
          else if (n.type === 'qc') icon = '🔍';
          else if (n.type === 'production') icon = '🏭';
          else if (isDanger) icon = '🚨';
          else if (isWarn) icon = '⚠️';
          else if (isSuccess) icon = '✅';

          let clickAction = `Notifications.markRead('${n.id}');`;
          if (n.cardId) {
            clickAction = `Notifications.closePopover(); Kanban.openCard('${esc(n.cardId)}','${esc(role)}'); Notifications.markRead('${n.id}');`;
          } else if (n.invoiceId) {
            clickAction = `Notifications.closePopover(); navigate('finance'); Notifications.markRead('${n.id}');`;
          } else if (n.clientId) {
            clickAction = `Notifications.closePopover(); Clients.openProfile('${esc(n.clientId)}','${esc(role)}'); Notifications.markRead('${n.id}');`;
          }

          return `
            <div class="notif-item ${n.unread ? 'unread' : ''}" onclick="${clickAction}" style="border-left: 3.5px solid ${iconColor};">
              <div class="notif-icon-wrap" style="background:${iconBg}; color:${iconColor};">
                ${icon}
              </div>
              <div style="flex:1; min-width:0;">
                <div style="display:flex; justify-content:space-between; align-items:baseline; gap:6px; margin-bottom:2px;">
                  <strong style="font-size:12.5px; color:var(--color-text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                    ${esc(n.title || 'Notification')}
                  </strong>
                  <span style="font-size:10.5px; color:var(--color-text-muted); flex-shrink:0;">
                    ${esc(n.time || (typeof notificationRelativeTime === 'function' ? notificationRelativeTime(n) : 'Recent'))}
                  </span>
                </div>
                <div style="font-size:11.8px; color:var(--color-text-soft); line-height:1.35; word-break:break-word;">
                  ${esc(n.text)}
                </div>
              </div>
              ${n.unread ? `
                <div style="width:7px; height:7px; border-radius:50%; background:var(--color-primary); flex-shrink:0; margin-top:4px;" title="Unread"></div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>

      <div class="notif-footer">
        <span style="color:var(--color-text-muted);">Viewing as <strong>${esc(roleLabel)}</strong></span>
        <button class="btn btn-sm btn-ghost" onclick="Notifications.closePopover(); navigate('notifications');" style="font-size:11.5px; padding:3px 8px; font-weight:600; color:var(--color-primary);">
          View full page →
        </button>
      </div>
    `;

    popover.innerHTML = html;
  },

  getForRole(role) {
    role = (role || AppState.role || "owner").toLowerCase();
    const readIds = this._getReadIds();
    const list = [];
    const myClientId = (role === "client" && typeof Session !== "undefined" && Session.clientId) ? Session.clientId() : null;

    if (role === "owner" || role === "admin") {
      // Pending client design approvals
      (DATA.cards || []).filter(c => !c.archived && c.approvalStatus === "pending").forEach(c => {
        list.push({
          id: `notif-appr-${c.id}`,
          type: "approval",
          level: "warning",
          role: "owner",
          title: "New Design Request",
          text: `Client submitted "${c.title}" (${c.id}) awaiting Owner approval · ${inr(c.budget)}`,
          time: c.createdAt ? fmtDate(c.createdAt) : "Recent",
          createdAt: c.createdAt || new Date().toISOString(),
          cardId: c.id,
          unread: !readIds.includes(`notif-appr-${c.id}`)
        });
      });

      // Overdue invoices
      (DATA.invoices || []).filter(i => i.status === "overdue").slice(0, 5).forEach(i => {
        list.push({
          id: `notif-inv-${i.id}`,
          type: "invoice",
          level: "danger",
          role: "owner",
          title: "Invoice Overdue",
          text: `Invoice ${i.id} for ${i.clientName} (${inr(i.amount - (i.paid || 0))}) is overdue for payment`,
          time: i.dueDate ? `Due ${fmtDate(i.dueDate)}` : "Overdue",
          createdAt: i.date || new Date().toISOString(),
          invoiceId: i.id,
          unread: !readIds.includes(`notif-inv-${i.id}`)
        });
      });

      // Clients on credit hold
      (DATA.clients || []).filter(cl => cl.status === "credit-hold").forEach(cl => {
        list.push({
          id: `notif-hold-${cl.id}`,
          type: "credit",
          level: "danger",
          role: "owner",
          title: "Credit Hold Active",
          text: `Client "${cl.name}" is on credit hold (${inr(cl.outstanding)} outstanding)`,
          time: "Active",
          createdAt: new Date().toISOString(),
          clientId: cl.id,
          unread: !readIds.includes(`notif-hold-${cl.id}`)
        });
      });
    } else if (role === "sales") {
      // Pending order requests awaiting sales review
      (DATA.cards || []).filter(c => !c.archived && (c.approvalStatus === "pending" || c.status === "sales")).forEach(c => {
        list.push({
          id: `notif-sales-req-${c.id}`,
          type: "approval",
          level: "warning",
          role: "sales",
          title: "Order Request for Review",
          text: `Review submitted order: ${c.title} (${c.id}) · ${inr(c.budget)}`,
          time: c.createdAt ? fmtDate(c.createdAt) : "Recent",
          createdAt: c.createdAt || new Date().toISOString(),
          cardId: c.id,
          unread: !readIds.includes(`notif-sales-req-${c.id}`)
        });
      });

      // High priority sales deals
      (DATA.cards || []).filter(c => !c.archived && c.priority === "high").slice(0, 4).forEach(c => {
        list.push({
          id: `notif-sales-high-${c.id}`,
          type: "order",
          level: "info",
          role: "sales",
          title: "High Priority Deal",
          text: `Priority deal active: ${c.title} (${c.id}) · ${inr(c.budget)}`,
          time: "Active",
          createdAt: c.createdAt || new Date().toISOString(),
          cardId: c.id,
          unread: !readIds.includes(`notif-sales-high-${c.id}`)
        });
      });

      // Pending collection follow-up
      (DATA.invoices || []).filter(i => (i.amount || 0) > (i.paid || 0)).slice(0, 4).forEach(i => {
        list.push({
          id: `notif-sales-inv-${i.id}`,
          type: "payment",
          level: "info",
          role: "sales",
          title: "Payment Follow-up",
          text: `Invoice ${i.id} (${i.clientName}): pending balance of ${inr(i.amount - (i.paid || 0))}`,
          time: i.dueDate ? `Due ${fmtDate(i.dueDate)}` : "Recent",
          createdAt: i.date || new Date().toISOString(),
          invoiceId: i.id,
          unread: !readIds.includes(`notif-sales-inv-${i.id}`)
        });
      });
    } else if (role === "production") {
      // Production orders in progress or awaiting action
      (DATA.cards || []).filter(c => !c.archived && (c.boardId === "b2" || ["queue", "cad", "wax", "casting", "setting", "polishing", "qc"].includes(c.status))).slice(0, 6).forEach(c => {
        const isQc = c.status === "qc";
        const isHigh = c.priority === "high";
        list.push({
          id: `notif-prod-card-${c.id}`,
          type: isQc ? "qc" : "production",
          level: isHigh ? "danger" : isQc ? "warning" : "info",
          role: "production",
          title: isQc ? "Quality Check Ready" : isHigh ? "Priority Production Job" : "Production Job",
          text: `Job ${c.id}: "${c.title}" is in ${c.status?.toUpperCase() || "Production"}`,
          time: c.dueDate ? `Due ${fmtDate(c.dueDate)}` : "Active",
          createdAt: c.createdAt || new Date().toISOString(),
          cardId: c.id,
          unread: !readIds.includes(`notif-prod-card-${c.id}`)
        });
      });
    } else if (role === "designer") {
      const ids = (typeof Session !== "undefined" && Session.isPreviewing && Session.isPreviewing() && Session.scopeIds)
        ? Session.scopeIds()
        : [(typeof Session !== "undefined" && Session.userId && Session.userId()) || "u5"];
      (DATA.cards || []).filter(c => !c.archived && ((c.assignees || []).some(id => ids.includes(id)) || c.status === "change" || c.status === "progress")).slice(0, 6).forEach(c => {
        const isChange = c.status === "change";
        list.push({
          id: `notif-des-card-${c.id}`,
          type: "design",
          level: isChange ? "warning" : "info",
          role: "designer",
          title: isChange ? "Design Revision Requested" : "Design in Progress",
          text: `Design ${c.id}: "${c.title}" · ${isChange ? "Client requested changes" : "CAD work active"}`,
          time: c.dueDate ? `Due ${fmtDate(c.dueDate)}` : "Active",
          createdAt: c.createdAt || new Date().toISOString(),
          cardId: c.id,
          unread: !readIds.includes(`notif-des-card-${c.id}`)
        });
      });
    } else if (role === "hod") {
      (DATA.cards || []).filter(c => !c.archived && (!c.assignees || c.assignees.length === 0)).slice(0, 5).forEach(c => {
        list.push({
          id: `notif-hod-unassigned-${c.id}`,
          type: "assignment",
          level: "warning",
          role: "hod",
          title: "Unassigned Design Job",
          text: `Design ${c.id} ("${c.title}") needs designer assignment`,
          time: "Needs assignment",
          createdAt: c.createdAt || new Date().toISOString(),
          cardId: c.id,
          unread: !readIds.includes(`notif-hod-unassigned-${c.id}`)
        });
      });
    } else if (role === "accountant") {
      (DATA.invoices || []).filter(i => (i.amount || 0) > (i.paid || 0)).slice(0, 5).forEach(i => {
        list.push({
          id: `notif-acc-inv-${i.id}`,
          type: "invoice",
          level: i.status === "overdue" ? "danger" : "warning",
          role: "accountant",
          title: i.status === "overdue" ? "Invoice Overdue" : "Pending Collection",
          text: `Invoice ${i.id} (${i.clientName}): balance ${inr(i.amount - (i.paid || 0))}`,
          time: i.dueDate ? fmtDate(i.dueDate) : "Pending",
          createdAt: i.date || new Date().toISOString(),
          invoiceId: i.id,
          unread: !readIds.includes(`notif-acc-inv-${i.id}`)
        });
      });
    } else if (role === "client") {
      (DATA.cards || []).filter(c => !c.archived && (!myClientId || c.clientId === myClientId)).slice(0, 5).forEach(c => {
        const col = (typeof getBoardColumn === "function" && getBoardColumn(c.boardId, c.status)) || null;
        list.push({
          id: `notif-cli-order-${c.id}`,
          type: "order",
          level: "info",
          role: "client",
          title: "Order Update",
          text: `Your order "${c.title}" (${c.id}) is in ${col?.name || "Processing"}`,
          time: "Active",
          createdAt: c.createdAt || new Date().toISOString(),
          cardId: c.id,
          clientId: c.clientId,
          unread: !readIds.includes(`notif-cli-order-${c.id}`)
        });
      });
    }

    // Append runtime custom notifications from DATA.notifications
    (DATA.notifications || []).forEach(n => {
      if (n.role && n.role !== role) return;
      if (role === "client" && n.clientId && n.clientId !== myClientId) return;
      const id = n.id || `notif-dyn-${n.text}`;
      if (!list.some(existing => existing.id === id)) {
        list.push({
          ...n,
          id,
          unread: !readIds.includes(id) && (n.unread !== false)
        });
      }
    });

    list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return list;
  },

  updateBadge() {
    const role = (AppState.role || "owner").toLowerCase();
    const list = this.getForRole(role);
    const unreadCount = list.filter(n => n.unread).length;
    const badge = document.getElementById("notifCount");
    const btn = document.querySelector(".notification-btn");
    if (badge) {
      badge.textContent = unreadCount;
      badge.style.display = unreadCount > 0 ? "inline-flex" : "none";
    }
    if (btn) {
      btn.setAttribute("aria-label", unreadCount > 0 ? `Notifications - ${unreadCount} unread` : "Notifications");
    }
  }
};
window.Notifications = Notifications;

// Notification page
function renderNotifications() {
  const role = (AppState.role || "owner").toLowerCase();
  const visible = Notifications.getForRole(role);
  const unreadCount = visible.filter(n => n.unread).length;
  const roleInfo = DEFAULT_USERS[role] || { role: (role.charAt(0).toUpperCase() + role.slice(1)), color: "var(--color-primary)" };
  const roleLabel = roleInfo.role;
  const roleColor = roleInfo.color || "var(--color-primary)";

  const html = `
    <div style="max-width: 900px; margin: 0 auto; padding-bottom: 40px;">
      <div class="page-header" style="margin-bottom: 20px;">
        <div>
          <h1 class="page-title" style="display:flex; align-items:center; gap:10px;">
            <span>🔔</span> Notifications
            <span class="label-pill" style="font-size:11px; background:${roleColor}; color:#fff; text-transform:uppercase; font-weight:700; padding:2px 10px; border-radius:12px;">
              ${esc(roleLabel)}
            </span>
          </h1>
          <div class="page-sub">${unreadCount} unread alert${unreadCount === 1 ? '' : 's'} for your account</div>
        </div>
        <div class="page-actions" style="display:flex; gap:10px;">
          ${unreadCount > 0 ? `
            <button class="btn btn-primary" onclick="Notifications.markAllRead()" style="font-weight:600;">
              ✓ Mark all read
            </button>
          ` : ""}
          <button class="btn btn-ghost" onclick="navigate('dashboard')">
            ← Back to Dashboard
          </button>
        </div>
      </div>

      <div class="card" style="padding: 16px 20px; border-radius: 16px;">
        <div class="notif-list-scroll" style="max-height: none; padding: 0; gap: 10px;">
          ${visible.length === 0 ? `
            <div style="padding:48px 16px; text-align:center; color:var(--color-text-muted);">
              <div style="font-size:42px; margin-bottom:12px;">🎉</div>
              <strong style="font-size:16px; color:var(--color-text); display:block; margin-bottom:6px;">All caught up!</strong>
              <div style="font-size:13px;">No notifications for ${esc(roleLabel)} at this time.</div>
            </div>
          ` : visible.map(n => {
            const isDanger = n.level === 'danger';
            const isWarn = n.level === 'warning';
            const isSuccess = n.level === 'success';

            const iconColor = isDanger ? 'var(--color-danger)' : isWarn ? 'var(--color-warning)' : isSuccess ? 'var(--color-success)' : 'var(--color-primary)';
            const iconBg = isDanger ? 'rgba(239, 68, 68, 0.12)' : isWarn ? 'rgba(245, 158, 11, 0.12)' : isSuccess ? 'rgba(16, 185, 129, 0.12)' : 'rgba(59, 130, 246, 0.12)';

            let icon = 'ℹ️';
            if (n.type === 'card_moved') icon = '📌';
            else if (n.type === 'client_added') icon = '👤';
            else if (n.type === 'approval') icon = '📋';
            else if (n.type === 'invoice') icon = '💳';
            else if (n.type === 'credit') icon = '⚠️';
            else if (n.type === 'order') icon = '💎';
            else if (n.type === 'design') icon = '🎨';
            else if (n.type === 'assignment') icon = '👤';
            else if (n.type === 'payment') icon = '💵';
            else if (n.type === 'qc') icon = '🔍';
            else if (n.type === 'production') icon = '🏭';
            else if (isDanger) icon = '🚨';
            else if (isWarn) icon = '⚠️';
            else if (isSuccess) icon = '✅';

            let clickAction = `Notifications.markRead('${n.id}');`;
            if (n.cardId) {
              clickAction = `Kanban.openCard('${esc(n.cardId)}','${esc(role)}'); Notifications.markRead('${n.id}');`;
            } else if (n.invoiceId) {
              clickAction = `navigate('finance'); Notifications.markRead('${n.id}');`;
            } else if (n.clientId) {
              clickAction = `Clients.openProfile('${esc(n.clientId)}','${esc(role)}'); Notifications.markRead('${n.id}');`;
            }

            return `
              <div class="notif-item ${n.unread ? 'unread' : ''}" onclick="${clickAction}" style="border-left: 4px solid ${iconColor}; padding: 14px 16px;">
                <div class="notif-icon-wrap" style="background:${iconBg}; color:${iconColor}; width:38px; height:38px; font-size:18px;">
                  ${icon}
                </div>
                <div style="flex:1; min-width:0;">
                  <div style="display:flex; justify-content:space-between; align-items:baseline; gap:8px; margin-bottom:4px;">
                    <strong style="font-size:13.5px; color:var(--color-text);">
                      ${esc(n.title || 'Notification')}
                    </strong>
                    <span style="font-size:11.5px; color:var(--color-text-muted); flex-shrink:0;">
                      ${esc(notificationRelativeTime(n))}
                    </span>
                  </div>
                  <div style="font-size:12.5px; color:var(--color-text-soft); line-height:1.4;">
                    ${esc(n.text)}
                  </div>
                </div>
                ${n.unread ? `
                  <div style="width:8px; height:8px; border-radius:50%; background:var(--color-primary); flex-shrink:0; align-self:center;" title="Unread"></div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
  document.getElementById("content").innerHTML = html;
}
function exportActivityCSV() {
  const items = DATA.cards.flatMap(c => (c.activity || []).map(a => ({...a, card: c.id, title: c.title})));
  Exporter.csv("activity-log", ["Card","Title","Action","When"], items.map(a => [a.card, a.title, a.text, a.time]));
}

function renderActivity() {
  const items = DATA.cards.flatMap(c => (c.activity || []).map(a => ({...a, card: c.id, title: c.title})));
  const html = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Activity Log</h1>
        <div class="page-sub">Immutable audit trail of every action across the system</div>
      </div>
      <div class="page-actions">
        <button class="btn" onclick="exportActivityCSV()">📥 Export</button>
      </div>
    </div>
    <div class="card">
      <div class="timeline" style="max-height:70vh;overflow-y:auto;-webkit-overflow-scrolling:touch;padding-right:4px;">
        ${items.map(a => `
          <div class="timeline-item">
            <div class="timeline-dot"></div>
            <div>
              <div><strong>${a.card}</strong> · ${a.title} - ${a.text}</div>
              <div class="timeline-meta">${a.time}</div>
            </div>
          </div>
        `).join("")}
      </div>
    </div>
  `;
  document.getElementById("content").innerHTML = html;
}

function renderCalendar() {
  const Cal = (typeof Calendar !== "undefined" && Calendar) || (typeof window !== "undefined" && window.Calendar);
  if (Cal && typeof Cal.render === "function") {
    try { return Cal.render(); } catch (e) { console.error(e); }
  }
  setTimeout(() => {
    const C = (typeof Calendar !== "undefined" && Calendar) || (typeof window !== "undefined" && window.Calendar);
    if (C && typeof C.render === "function") C.render();
  }, 120);
  if (false) {
    return Calendar.render();
  }
}

function renderMyTasks() {
  const role = AppState.role;
  const preview = typeof Session !== "undefined" && Session.isPreviewing && Session.isPreviewing();
  const dept = preview && Session.departmentForRole ? Session.departmentForRole(role) : null;
  const ids = preview && Session.scopeIds ? Session.scopeIds() : [getCurrentUserId()].filter(Boolean);
  const user = DEFAULT_USERS[role];
  const myCards = DATA.cards.filter(c => !c.archived && (c.assignees || []).some(id => ids.includes(id)));
  const todos = getMyTodos();
  const pendingTodos = todos.filter(t => !t.done);
  const doneTodos = todos.filter(t => t.done);

  const html = `
    <div class="page-header">
      <div>
        <h1 class="page-title">My Tasks</h1>
        <div class="page-sub">${preview ? `${dept?.name || "Department"} · ${myCards.length} cards in this department` : `${user.name} · ${myCards.length} cards assigned · ${pendingTodos.length} personal to-do${pendingTodos.length === 1 ? "" : "s"} pending`}</div>
      </div>
    </div>

    <div class="row-2">
      <div>
        <div class="card-title" style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">
          <span>📌 Assigned to me (${myCards.length})</span>
          <span style="font-size:11px;color:var(--color-text-muted);font-weight:normal;">From boards across the workspace</span>
        </div>
        <div class="card">
          ${myCards.length === 0
            ? `<div class="empty"><div class="empty-icon">🎉</div>No cards assigned to you right now</div>`
            : `<table class="table">
                <thead><tr><th>Task</th><th>Board</th><th>Status</th><th>Priority</th><th>Due</th></tr></thead>
                <tbody>
                  ${myCards.map(c => {
                    const board = getBoard(c.boardId);
                    const col = getBoardColumn(c.boardId, c.status);
                    return `<tr onclick="Kanban.openCard('${c.id}','${role}')" style="cursor:pointer;">
                      <td>
                        <div style="display:flex;align-items:center;gap:8px;">
                          <span style="font-size:20px;">${c.icon}</span>
                          <div>
                            <strong>${c.title}</strong>
                            <div style="font-size:11px;color:var(--color-text-muted);">${c.id} · ${clientLabel(c.clientId) || c.clientName}</div>
                          </div>
                        </div>
                      </td>
                      <td data-label="Board"><span class="label-pill">${board?.icon || ''} ${board?.name || ''}</span></td>
                      <td data-label="Status"><span class="status-pill" style="background:${col?.color}22;color:${col?.color};">${col?.name || c.status}</span></td>
                      <td data-label="Priority"><span class="kcard-cover-prio prio-${c.priority}" style="position:static;">${c.priority.toUpperCase()}</span></td>
                      <td data-label="Due">${fmtDate(c.dueDate) || "-"}</td>
                    </tr>`;
                  }).join("")}
                </tbody>
              </table>`
          }
        </div>
      </div>

      <div>
        <div class="card-title" style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">
          <span>✅ My To-Do (${pendingTodos.length})</span>
          <span style="font-size:11px;color:var(--color-text-muted);font-weight:normal;">Personal · only you see this</span>
        </div>
        <div class="card">
          <div id="todo_composer_wrap">
            ${TodoList.composer()}
          </div>

          <div style="margin-top:10px;">
            ${pendingTodos.length === 0 && doneTodos.length === 0 ? `<div class="empty" style="padding:20px;"><div class="empty-icon">📝</div>No personal tasks yet.<br><span style="font-size:11px;">Add one above to get started.</span></div>` : ""}
            ${pendingTodos.map(t => TodoList.renderItem(t)).join("")}

            ${doneTodos.length > 0 ? `
              <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--color-border);">
                <div style="font-size:11px;color:var(--color-text-muted);font-weight:600;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px;">
                  Completed (${doneTodos.length})
                </div>
                ${doneTodos.map(t => TodoList.renderItem(t)).join("")}
                <button class="btn btn-sm btn-ghost" onclick="TodoList.clearCompleted()" style="margin-top:6px;">Clear completed</button>
              </div>
            ` : ""}
          </div>
        </div>
      </div>
    </div>
  `;
  document.getElementById("content").innerHTML = html;
}

// ===== Personal To-Do list =====
const TodoList = {
  composerOpen: false,

  composer() {
    if (!TodoList.composerOpen) {
      return `<button class="btn btn-primary" style="width:100%;" onclick="TodoList.openComposer()">+ Add a task</button>`;
    }
    return `
      <div class="todo-composer">
        <textarea id="todo_input"
                  placeholder="What needs doing?"
                  onkeydown="TodoList.composerKey(event)"></textarea>
        <div class="todo-composer-actions">
          <select id="todo_priority" title="Priority">
            <option value="low">Low</option>
            <option value="medium" selected>Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
          <input id="todo_due" type="date" title="Due date" />
          <button class="btn btn-sm btn-primary" onclick="TodoList.submit()">Add</button>
          <button class="btn-ghost composer-close" onclick="TodoList.closeComposer()">✕</button>
        </div>
      </div>
    `;
  },

  openComposer() {
    TodoList.composerOpen = true;
    AppState.refresh();
    setTimeout(() => document.getElementById("todo_input")?.focus(), 0);
  },

  closeComposer() {
    TodoList.composerOpen = false;
    AppState.refresh();
  },

  composerKey(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      TodoList.submit();
    } else if (e.key === "Escape") {
      TodoList.closeComposer();
    }
  },

  async submit() {
    const ta = document.getElementById("todo_input");
    if (!ta || !ta.value.trim()) return;
    const todos = getMyTodos();
    const text = ta.value.trim();
    const priority = document.getElementById("todo_priority")?.value || "medium";
    const dueDate = document.getElementById("todo_due")?.value || null;
    ta.value = "";
    if (document.getElementById("todo_due")) document.getElementById("todo_due").value = "";

    if (window.__AURUM_LIVE__ && window.API && (typeof Session === "undefined" || !Session.isClient())) {
      try {
        const row = await API.todos.create({ text, priority, due_date: dueDate });
        todos.unshift({ id: row.id, text: row.text, done: row.done, priority: row.priority, dueDate: row.due_date, createdAt: (row.created_at||"").slice(0,10) });
        showToast("✓ Task saved");
        AppState.refresh();
        setTimeout(() => document.getElementById("todo_input")?.focus(), 0);
        return;
      } catch (e) { showToast("✗ " + e.message); }
    }

    todos.unshift({ id: "t" + Date.now(), text, done: false, priority, dueDate, createdAt: "2026-06-10" });
    showToast("✓ Task added");
    AppState.refresh();
    setTimeout(() => document.getElementById("todo_input")?.focus(), 0);
  },

  // Load the logged-in user's todos from Supabase
  async loadFromServer() {
    if (!window.__AURUM_LIVE__ || !window.API) return;
    if (typeof Session !== "undefined" && Session.isClient && Session.isClient()) return;
    try {
      const { todos } = await API.todos.list();
      const uid = getCurrentUserId();
      DATA.personalTodos[uid] = (todos || []).map(t => ({
        id: t.id, text: t.text, done: t.done, priority: t.priority,
        dueDate: t.due_date, createdAt: (t.created_at||"").slice(0,10),
      }));
    } catch (e) { /* keep seeded todos */ }
  },

  renderItem(t) {
    const overdue = t.dueDate && daysFromNow(t.dueDate) < 0 && !t.done;
    return `
      <div class="todo-item ${t.done ? 'done' : ''}">
        <input type="checkbox" ${t.done ? 'checked' : ''} onchange="TodoList.toggle('${t.id}')" />
        <div class="todo-text">
          <div>${t.text}</div>
          <div class="todo-meta">
            <span class="todo-priority prio-${t.priority}">${t.priority}</span>
            ${t.dueDate ? `<span class="todo-due ${overdue ? 'overdue' : ''}">📅 ${fmtDate(t.dueDate)}${overdue ? ' (overdue)' : ''}</span>` : ""}
          </div>
        </div>
        <div class="todo-actions">
          <button class="btn-ghost" onclick="TodoList.edit('${t.id}')" title="Edit">✎</button>
          <button class="btn-ghost" onclick="TodoList.remove('${t.id}')" title="Delete">🗑</button>
        </div>
      </div>
    `;
  },

  async toggle(id) {
    const todos = getMyTodos();
    const t = todos.find(x => x.id === id);
    if (!t) return;
    t.done = !t.done;
    if (t.done) showToast("✓ Completed");
    if (window.__AURUM_LIVE__ && window.API && /^[0-9a-f-]{36}$/i.test(id)) {
      try { await API.todos.update(id, { done: t.done }); } catch (e) {}
    }
    AppState.refresh();
  },

  async remove(id) {
    const todos = getMyTodos();
    const idx = todos.findIndex(x => x.id === id);
    if (idx >= 0) todos.splice(idx, 1);
    showToast("🗑 Deleted");
    if (window.__AURUM_LIVE__ && window.API && /^[0-9a-f-]{36}$/i.test(id)) {
      try { await API.todos.delete(id); } catch (e) {}
    }
    AppState.refresh();
  },

  async edit(id) {
    const todos = getMyTodos();
    const t = todos.find(x => x.id === id);
    if (!t) return;
    const newText = prompt("Edit task:", t.text);
    if (newText && newText.trim()) {
      t.text = newText.trim();
      if (window.__AURUM_LIVE__ && window.API && /^[0-9a-f-]{36}$/i.test(id)) {
        try { await API.todos.update(id, { text: t.text }); } catch (e) {}
      }
      AppState.refresh();
    }
  },

  async clearCompleted() {
    const uid = getCurrentUserId();
    DATA.personalTodos[uid] = (DATA.personalTodos[uid] || []).filter(t => !t.done);
    showToast("✓ Completed tasks cleared");
    if (window.__AURUM_LIVE__ && window.API) {
      try { await API.todos.clearCompleted(); } catch (e) {}
    }
    AppState.refresh();
  },
};

// Phone / browser Back.
// Screens inside the app go back one step. Back on the home screen asks
// before leaving the site, because a phone's return button would otherwise
// drop straight out of Aurum.
const PhoneBack = {
  stack: [],
  depth: 0,
  _asking: false,
  _leaving: false,
  _gone: false,
  _listening: false,
  _silent: false,

  install() {
    if (this._installed) return;
    this._installed = true;
    if (!this.stack.length) {
      this.stack = [{ view: AppState.view || "dashboard", sub: AppState.subroute || null }];
    }
    this.listen();
    this.arm();
    window.addEventListener("pageshow", (e) => {
      if (!e.persisted && !this._leaving) return;
      this._leaving = false;
      this._gone = false;
      this.listen();
      this.arm();
    });
  },

  listen() {
    if (this._listening) return;
    this._bound = () => this.onBack();
    window.addEventListener("popstate", this._bound);
    this._listening = true;
  },

  unlisten() {
    if (!this._listening) return;
    window.removeEventListener("popstate", this._bound);
    this._listening = false;
  },

  arm() {
    if (this._leaving) return;
    try {
      history.pushState({ aurumBack: 1 }, "");
      this.depth += 1;
    } catch (e) { /* ignore */ }
  },

  reset(view, sub) {
    this.stack = [{ view: view || "dashboard", sub: sub || null }];
  },

  record(view, sub) {
    if (this._silent) return;
    const entry = { view, sub: sub || null };
    const last = this.stack[this.stack.length - 1];
    if (last && last.view === entry.view && last.sub === entry.sub) return;
    this.stack.push(entry);
    if (this.stack.length > 30) this.stack.splice(0, this.stack.length - 30);
  },

  onBack() {
    if (this._leaving) return;
    this.depth = Math.max(0, this.depth - 1);

    // Back again while the question is open: they mean it, leave.
    if (this._asking) {
      this.leave();
      return;
    }

    if (this.closeLayer()) {
      this.arm();
      return;
    }

    if (this.stack.length > 1) {
      this.arm();
      this.stepInApp();
      return;
    }

    this.ask();
  },

  // Close whatever is sitting on top of the page. Returns true if it did.
  closeLayer() {
    const lightbox = document.getElementById("imgLightbox");
    if (lightbox && !lightbox.hidden && typeof BoardView !== "undefined" && BoardView.closeImagePreview) {
      BoardView.closeImagePreview();
      return true;
    }

    const modal = document.getElementById("modalBackdrop");
    if (modal && !modal.hidden) {
      closeModal();
      return true;
    }
    const popup = document.getElementById("popupBackdrop");
    if (popup && !popup.hidden) {
      closeModal();
      return true;
    }

    if (document.querySelector(".topbar")?.classList.contains("search-open") && typeof SearchUI !== "undefined") {
      SearchUI.close();
      return true;
    }

    const notif = document.getElementById("notificationsPopover");
    if (notif && notif.style.display && notif.style.display !== "none" && typeof Notifications !== "undefined") {
      Notifications.closePopover();
      return true;
    }

    const userPop = document.getElementById("userMenuPopover");
    if (userPop && !userPop.hidden && typeof UserMenu !== "undefined") {
      UserMenu.close();
      return true;
    }

    const sidebar = document.getElementById("sidebar");
    if (sidebar?.classList.contains("open") && typeof window.closeSidebar === "function") {
      window.closeSidebar();
      return true;
    }

    if (typeof Kanban !== "undefined" && AppState.view === "kanban" && Kanban.view === "board" && Kanban.currentBoardId) {
      const role = (AppState.role || "").toLowerCase();
      if (role !== "designer" && role !== "production") {
        this._silent = true;
        try { Kanban.backToProjects(); }
        finally { this._silent = false; }
        return true;
      }
    }
    return false;
  },

  stepInApp() {
    if (this.stack.length < 2) return;
    this.stack.pop();
    const prev = this.stack[this.stack.length - 1];
    this._silent = true;
    try {
      AppState.navigate(prev.view, prev.sub);
    } finally {
      this._silent = false;
    }
  },

  ensureDialog() {
    let el = document.getElementById("leaveBackdrop");
    if (el) return el;
    el = document.createElement("div");
    el.id = "leaveBackdrop";
    el.className = "leave-backdrop";
    el.hidden = true;
    el.innerHTML = `
      <div class="leave-dialog" role="dialog" aria-modal="true" aria-labelledby="leaveTitle">
        <h2 id="leaveTitle">Leave Aurum?</h2>
        <p id="leaveCopy">Do you really want to go outside?</p>
        <div class="leave-actions">
          <button type="button" class="btn" id="leaveStay">Stay</button>
          <button type="button" class="btn btn-danger" id="leaveGo">Leave</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    el.addEventListener("click", (e) => { if (e.target === el) this.stay(); });
    el.querySelector("#leaveStay").addEventListener("click", () => this.stay());
    el.querySelector("#leaveGo").addEventListener("click", () => this.leave());
    return el;
  },

  ask() {
    this._asking = true;
    const el = this.ensureDialog();
    const copy = el.querySelector("#leaveCopy");
    if (copy) copy.textContent = "Do you really want to go outside?";
    el.hidden = false;
    el.querySelector("#leaveStay")?.focus();
    if (!this._onKey) {
      this._onKey = (e) => {
        if (e.key === "Escape" && this._asking) {
          e.preventDefault();
          this.stay();
        }
      };
      document.addEventListener("keydown", this._onKey);
    }
  },

  hide() {
    const el = document.getElementById("leaveBackdrop");
    if (el) el.hidden = true;
  },

  stay() {
    if (!this._asking) return;
    this._asking = false;
    this.hide();
    this.arm();
  },

  leave() {
    this._asking = false;
    this._leaving = true;
    this.hide();
    this.unlisten();
    window.addEventListener("pagehide", () => { this._gone = true; }, { once: true });
    history.back();
    // Opened Aurum as the first page: the browser will not close the tab
    // from script. The trap is already gone, so the next phone back leaves.
    setTimeout(() => {
      if (this._gone) return;
      if (typeof showToast === "function") showToast("Press back once more to leave");
    }, 450);
  },
};

// ===== Init =====
function _initApp() {
  document.getElementById("roleSelect")?.addEventListener("change", (e) => {
    const realOwner = typeof Session !== "undefined" && Session.user && Session.user.roleId === "owner";
    if (!realOwner) {
      e.target.value = (typeof Session !== "undefined" && Session.roleId) ? Session.roleId() : "owner";
      return;
    }
    AppState.setRole(e.target.value);
  });
  document.getElementById("modalBackdrop").addEventListener("click", (e) => {
    if (e.target.id === "modalBackdrop") closeModal();
  });
  document.getElementById("popupBackdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "popupBackdrop") closeModal();
  });

  // ----- Mobile menu toggle -----
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebarBackdrop");
  const menuBtn = document.getElementById("menuToggle");

  function openSidebar() {
    sidebar?.classList.add("open");
    backdrop?.classList.add("active");
    document.body.style.overflow = "hidden";
  }
  function closeSidebar() {
    sidebar?.classList.remove("open");
    backdrop?.classList.remove("active");
    document.body.style.overflow = "";
  }
  menuBtn?.addEventListener("click", () => {
    sidebar.classList.contains("open") ? closeSidebar() : openSidebar();
  });

  const userChip = document.getElementById("userChip");
  userChip?.addEventListener("click", (e) => UserMenu.toggle(e));
  userChip?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      UserMenu.toggle(e);
    }
  });
  backdrop?.addEventListener("click", closeSidebar);
  // Auto-close sidebar when a nav item is clicked (on small screens)
  document.getElementById("nav")?.addEventListener("click", (e) => {
    if (window.matchMedia("(max-width: 640px)").matches && e.target.closest(".nav-item")) {
      closeSidebar();
    }
  });
  // Close sidebar with Escape
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSidebar();
  });
  // Expose for other modules if needed
  window.closeSidebar = closeSidebar;

  if (typeof SearchUI !== "undefined") SearchUI.bind();
  const params = new URLSearchParams(location.search);
  if (params.get("tag")) sessionStorage.setItem("aurum_pending_tag", params.get("tag"));
  if (params.get("pay")) sessionStorage.setItem("aurum_pending_pay", params.get("pay"));

  PhoneBack.install();

  // Boot via Auth (login flow). Falls back to demo-owner if Auth is unavailable.
  if (window.Auth && typeof Auth.boot === "function") {
    Auth.boot();
  } else {
    AppState.enterApp("owner");
  }
}

// Run immediately if DOM is already parsed (case when scripts are dynamically loaded),
// otherwise wait for DOMContentLoaded.
if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", _initApp);
} else {
  _initApp();
  if (typeof Notifications !== 'undefined') Notifications.updateBadge();
}
function openModal(message) {
    alert(message);
}

function closeModal() {
  const backdrop = document.getElementById("modalBackdrop");
  const modal = document.getElementById("modal");

  if (backdrop) backdrop.hidden = true;
  if (modal) {
    modal.innerHTML = "";
    // Undo the notifications-popup positioning below, so the next modal
    // (Forms, card detail, etc.) opens centered as usual.
    modal.style.position = "";
    modal.style.top = "";
    modal.style.left = "";
    modal.style.margin = "";
    modal.style.maxWidth = "";
  }

  // Also close the generic popup modal (e.g. the phase/order view opened
  // from the Client Dashboard's "Sent to Customer" / "Awaiting Confirmation"
  // / "Order Confirmed" tiles). closeModal() previously never touched this
  // element, so its × button appeared to do nothing.
  const popupBackdrop = document.getElementById("popupBackdrop");
  if (popupBackdrop) popupBackdrop.hidden = true;
  if (typeof Notifications !== "undefined" && Notifications.closePopover) Notifications.closePopover();
}
function showNotifications(event) {
  Notifications.togglePopover(event);
}
window.generateReport = function () {
  if (typeof navigate === 'function') {
    navigate('reports');
  } else {
    showToast('Opening Reports...');
  }
};