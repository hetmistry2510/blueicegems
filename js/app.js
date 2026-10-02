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
      const uid = getCurrentUserId();
      const cards = DATA.cards.filter(c => (c.assignees || []).includes(uid) && !c.archived).length;
      const todos = (DATA.personalTodos?.[uid] || []).filter(t => !t.done).length;
      return cards + todos;
    } },
  ]},
  { section: "Business", items: [
    { id: "clients", label: "Clients", icon: "👥", count: () => DATA.clients.length, perm: "view_clients", ownerOnly: true },
    { id: "catalog", label: "Catalog", icon: "💎", count: () => DATA.catalog.length, perm: "view_catalog" },
    { id: "team", label: "Team & Permissions", icon: "🧑‍🎨" }, // visible to all staff (read-only unless manage_roles)
  ]},
  { section: "Finance", items: [
    { id: "finance", label: "Finance Overview", icon: "💰", perm: "view_invoices" },
    { id: "finance.invoices", label: "Invoices", icon: "🧾", count: () => DATA.invoices.length, perm: "view_invoices" },
    { id: "finance.payments", label: "Payments", icon: "💳", perm: "view_invoices" },
    { id: "finance.credit", label: "Credit Limits", icon: "🔐", perm: "set_credit_limits", ownerOnly: true },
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
    this.role = role;
    document.body.className = "role-" + role + (role === "client" ? " client-mode" : "");
    this.view = "dashboard";
    this.subroute = null;
    this.updateUserChip();
    this.render();
  },

  // Show the "View as" switcher only when not logged in, or when the logged-in
  // user is the Owner (who can preview other roles). Add a logout control.
  _syncRoleSwitcher() {
    const live = (typeof Session !== "undefined" && Session.isLive);
    const isOwner = (typeof Session !== "undefined" && Session.isOwner());
    const isSubUser = (typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser());
    const wrap = document.querySelector(".role-switcher");
    if (wrap) {
      if (isSubUser) wrap.style.display = "none"; // team members can't preview other roles
      else if (live && !isOwner) wrap.style.display = "none";
      else wrap.style.display = "";
      const label = wrap.querySelector(".role-label");
      if (label) label.textContent = live ? "Preview as" : "View as";
    }
    // Add a logout button to the topbar (once) — for real logins AND team-member sessions
    if ((live || isSubUser) && !document.getElementById("logoutBtn")) {
      const right = document.querySelector(".topbar-right");
      if (right) {
        const b = document.createElement("button");
        b.id = "logoutBtn";
        b.className = "icon-btn";
        b.title = "Sign out";
        b.textContent = "⎋";
        b.onclick = () => Auth.signOut();
        right.appendChild(b);
      }
    }
    if (!live && !isSubUser) {
      document.getElementById("logoutBtn")?.remove();
    }
  },

  updateUserChip() {
    const chip = document.getElementById("userChip");
    if (!chip) return;
    const d = (typeof Session !== "undefined" && Session.display)
      ? Session.display()
      : (() => { const u = DEFAULT_USERS[this.role]; return { name: u.name, roleLabel: u.role, initials: u.initials, color: u.color }; })();
    chip.innerHTML = `
      <div class="avatar" style="background:${d.color};">${d.initials}</div>
      <div>
        <div class="user-name">${d.name}</div>
        <div class="user-role">${d.roleLabel}</div>
      </div>
    `;
  },

  navigate(view, sub = null) {
    this.view = view;
    this.subroute = sub;
    this.render();
  },

  refresh() { this.render(); },

  render() {
    this.renderNav();
    this.renderContent();
  },

  renderNav() {
    const nav = (this.role === "client") ? NAV_CLIENT : NAV_INTERNAL;
    console.log("NAV =", nav);
    const html = nav.map(section => {
      const items = (section.items || [])
        .filter(item => !item.ownerOnly || this.role === "owner")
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
   if (view === "kanban") return Kanban.render(role);
    if (view === "clients") {
      if (role !== "owner") return renderLocked("Clients data is restricted", "Only the Owner can view client information (names, contact details, credit profiles). Everyone else sees client codes only.");
      return Clients.render(role);
    }
    if (view === "catalog") return Catalog.render(role);
    if (view === "team") return Team.render(role);
    if (view === "reports") return Reports.render(role);
    if (view === "finance") return Finance.render(role);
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

function closeModal() {
  document.getElementById("modalBackdrop").hidden = true;
  document.getElementById("modal").innerHTML = "";
}

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(window._toastT);
  window._toastT = setTimeout(() => { t.hidden = true; }, 2400);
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
// ago", "2 days ago") from a real timestamp — recalculated every render,
// instead of a static string frozen at the moment a notification was created.
function notificationRelativeTime(n) {
  const iso = n?.createdAt;
  if (!iso) return n?.time || "";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return n?.time || "";
  const diffMs = Date.now() - then;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  const weeks = Math.floor(days / 7);
  return `${weeks} week${weeks === 1 ? "" : "s"} ago`;
}

// Notification page
function renderNotifications() {
  const role = AppState.role;
  // Notifications with no role tag are global (shown to everyone).
  // Role-tagged notifications show only to that specific role — and for the
  // "client" role, only the notifications belonging to the logged-in client.
  const myClientId = (role === "client" && typeof Session !== "undefined" && Session.clientId) ? Session.clientId() : null;
  const visible = (DATA.notifications || []).filter(n => {
    if (n.role && n.role !== role) return false;
    if (role === "client" && n.clientId && n.clientId !== myClientId) return false;
    return true;
  });
  const html = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Notifications</h1>
        <div class="page-sub">${visible.filter(n => n.unread).length} unread</div>
      </div>
      <div class="page-actions">
        <button class="btn">Mark all read</button>
        <button class="btn">⚙️ Preferences</button>
      </div>
    </div>
    <div class="card">
      <div class="notif-list">
        ${visible.map(n => `
          <div class="notif ${n.unread ? 'unread' : ''}" style="border-left-color:${n.level === 'danger' ? 'var(--color-danger)' : n.level === 'warning' ? 'var(--color-warning)' : n.level === 'success' ? 'var(--color-success)' : 'var(--color-primary)'};">
            <span style="font-size:18px;">${n.level === 'danger' ? '🚨' : n.level === 'warning' ? '⚠️' : n.level === 'success' ? '✅' : 'ℹ️'}</span>
            <div>
              <div>${n.text}</div>
              <div class="notif-time">${notificationRelativeTime(n)}</div>
            </div>
          </div>
        `).join("")}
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
              <div><strong>${a.card}</strong> · ${a.title} — ${a.text}</div>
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
  const cards = DATA.cards.filter(c => c.dueDate);
  const html = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Calendar View</h1>
        <div class="page-sub">Cards plotted by due date · May–July 2026</div>
      </div>
    </div>
    <div class="card">
      <div class="card-title">Upcoming Deadlines</div>
      <div class="scroll-list">
      ${cards.sort((a,b) => new Date(a.dueDate) - new Date(b.dueDate)).map(c => {
        const days = daysFromNow(c.dueDate);
        const overdue = days < 0;
        const board = getBoard(c.boardId);
        const col = getBoardColumn(c.boardId, c.status);
        const colColor = col?.color || "#6b7280";
        const colName = col?.name || c.status;
        return `
          <div style="display:flex;gap:14px;padding:12px 0;border-bottom:1px solid var(--color-border);align-items:center;cursor:pointer;" onclick="Kanban.openCard('${c.id}', AppState.role)">
            <div style="width:60px;text-align:center;">
              <div style="font-size:22px;font-weight:700;color:${overdue ? 'var(--color-danger)' : 'var(--color-primary)'};">${new Date(c.dueDate).getDate()}</div>
              <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">${new Date(c.dueDate).toLocaleDateString("en", {month:"short"})}</div>
            </div>
            <div style="width:40px;height:40px;border-radius:8px;background:linear-gradient(135deg,#f5e8a8,#d4af37);display:grid;place-items:center;font-size:20px;">${c.icon}</div>
            <div style="flex:1;">
              <div style="font-weight:600;">${c.title}</div>
              <div style="font-size:12px;color:var(--color-text-muted);">${c.clientName} · ${c.id} · ${board?.icon || ''} ${board?.name || ''}</div>
            </div>
            <div style="font-size:12px;color:${overdue ? 'var(--color-danger)' : 'var(--color-text-soft)'};">
              ${overdue ? Math.abs(days) + ' days overdue' : days === 0 ? 'Today' : 'in ' + days + ' days'}
            </div>
            <span class="status-pill" style="background:${colColor}22;color:${colColor};">${colName}</span>
          </div>
        `;
      }).join("")}
      </div>
    </div>
  `;
  document.getElementById("content").innerHTML = html;
}

function renderMyTasks() {
  const role = AppState.role;
  const userId = getCurrentUserId();
  const user = DEFAULT_USERS[role];
  const myCards = DATA.cards.filter(c => (c.assignees || []).includes(userId) && !c.archived);
  const todos = getMyTodos();
  const pendingTodos = todos.filter(t => !t.done);
  const doneTodos = todos.filter(t => t.done);

  const html = `
    <div class="page-header">
      <div>
        <h1 class="page-title">My Tasks</h1>
        <div class="page-sub">${user.name} · ${myCards.length} cards assigned · ${pendingTodos.length} personal to-do${pendingTodos.length === 1 ? "" : "s"} pending</div>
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
                      <td data-label="Due">${fmtDate(c.dueDate) || "—"}</td>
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

// ===== Init =====
function _initApp() {
  const roleSelect = document.getElementById("roleSelect");
  if (!roleSelect) return; // DOM not ready yet
  roleSelect.addEventListener("change", e => {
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
  }

  // Also close the generic popup modal (e.g. the phase/order view opened
  // from the Client Dashboard's "Sent to Customer" / "Awaiting Confirmation"
  // / "Order Confirmed" tiles). closeModal() previously never touched this
  // element, so its × button appeared to do nothing.
  const popupBackdrop = document.getElementById("popupBackdrop");
  if (popupBackdrop) popupBackdrop.hidden = true;
}
function showNotifications() {
  const role = AppState.role;

  // Client: open the full Notifications screen instead of the small popup.
  if (role === "client") {
    navigate("notifications");
    return;
  }

  const myClientId = (role === "client" && typeof Session !== "undefined" && Session.clientId) ? Session.clientId() : null;
  const visible = (DATA.notifications || []).filter(n => {
    if (n.role && n.role !== role) return false;
    if (role === "client" && n.clientId && n.clientId !== myClientId) return false;
    return true;
  });

  const html = `
    <div class="modal-content" style="max-width:380px;">
      <button class="modal-close" aria-label="Close" onclick="closeModal()">×</button>
      <h2 style="margin:0 0 12px;font-size:16px;">🔔 Notifications</h2>
      <div class="notif-list" style="max-height:400px;overflow-y:auto;">
        ${visible.length === 0
          ? `<div style="padding:20px 0;text-align:center;color:var(--color-text-muted);font-size:13px;">No notifications yet</div>`
          : visible.map(n => `
            <div class="notif ${n.unread ? 'unread' : ''}" style="border-left-color:${n.level === 'danger' ? 'var(--color-danger)' : n.level === 'warning' ? 'var(--color-warning)' : n.level === 'success' ? 'var(--color-success)' : 'var(--color-primary)'};">
              <span style="font-size:18px;">${n.level === 'danger' ? '🚨' : n.level === 'warning' ? '⚠️' : n.level === 'success' ? '✅' : 'ℹ️'}</span>
              <div>
                <div>${n.text}</div>
                <div class="notif-time">${notificationRelativeTime(n)}</div>
              </div>
            </div>
          `).join("")}
      </div>
    </div>
  `;
  document.getElementById("modal").innerHTML = html;
  document.getElementById("modalBackdrop").hidden = false;

  // Anchor this popup beside the bell icon instead of centering it.
  const modal = document.getElementById("modal");
  const btn = document.querySelector(".notification-btn");
  if (modal && btn) {
    const rect = btn.getBoundingClientRect();
    modal.style.position = "fixed";
    modal.style.margin = "0";
    modal.style.top = (rect.bottom + 8) + "px";
    const desiredLeft = rect.right - 380; // align popup's right edge under the bell
    modal.style.left = Math.max(8, desiredLeft) + "px";
  }
}
window.generateReport = function () {
    alert(
`📊 REPORT GENERATED

Revenue (MTD): $14,30,000
Receivables: $22,75,500
Pipeline Value: $21,60,000
Gross Margin: 42.8%

Generated Successfully ✅

Date: ${new Date().toLocaleString()}`
    );
};