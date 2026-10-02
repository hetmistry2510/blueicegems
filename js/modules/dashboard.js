/* ===========================================
   Dashboard Module — role-specific
   =========================================== */

// ── XSS-safe HTML escape ──
function esc(str) {
  if (str == null) return "";
  const d = document.createElement("div");
  d.textContent = String(str);
  return d.innerHTML;
}

// ── Delay / risk status helper ──
function getDelayStatus(card) {
  if (!card.dueDate) return { label: "No Date", color: "gray" };

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dueDate = new Date(card.dueDate);
  dueDate.setHours(0, 0, 0, 0);

  const daysLeft = Math.ceil((dueDate - today) / (1000 * 60 * 60 * 24));

  const estHrs = card.estimateHrs || 0;
  const actHrs = card.actualHrs || 0;
  const progress = estHrs > 0 ? (actHrs / estHrs) * 100 : 0;

  if (daysLeft < 0) return { label: "Overdue", color: "red", days: Math.abs(daysLeft) };
  if (daysLeft <= 2 && progress < 80) return { label: "At Risk", color: "orange", days: daysLeft };
  if (daysLeft <= 2) return { label: "Due Soon", color: "amber", days: daysLeft };
  return { label: "On Track", color: "green", days: daysLeft };
}

// ── Dynamic date string ──
function todayLabel() {
  return new Date().toLocaleDateString("en-IN", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
}

// ── MTD revenue from payments ──
function mtdRevenue() {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  return DATA.payments
    .filter(p => { const d = new Date(p.date); return d.getFullYear() === y && d.getMonth() === m; })
    .reduce((s, p) => s + (p.amount || 0), 0);
}

// ── Category label from card labels ──
function categoryLabel(labels) {
  if (!labels || !labels.length) return "—";
  const map = {
    Necklace: "📿 Necklace", Ring: "💍 Ring", Earring: "💎 Earring",
    Pendant: "📍 Pendant", Bracelet: "💠 Bracelet", "Nose Pin": "💍 Nose Pin",
    Solitaire: "💎 Solitaire Halo",
  };
  return labels.map(l => map[l] || l).join(", ");
}

const Dashboard = {

  render(role) {
    if (role === "owner")      return Dashboard.renderOwner();
    if (role === "sales")      return Dashboard.renderSales();
    if (role === "hod")        return Dashboard.renderHOD();
    if (role === "designer")   return Dashboard.renderDesigner();
    if (role === "client")     return ClientPortal.renderDashboard();
    if (role === "accountant") return Dashboard.renderAccountant();
    return Dashboard.renderGeneric(role);
    
  },

  // ────────────────────────────────────────
  // Accountant: finance-focused
  // ────────────────────────────────────────
  renderAccountant() {
    const c = DATA.computed;
    const overdue = DATA.invoices.filter(i => i.status === "overdue");
    const userName = Session?.user ? Session.user.name.split(" ")[0] : "";
    
    
    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Finance Desk</h1>
          <div class="page-sub">Welcome${userName ? ", " + esc(userName) : ""} — invoices, payments &amp; collections</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="Forms.newInvoice()">+ New Invoice</button>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat">
          <span class="stat-icon">💰</span>
          <div class="stat-label">Outstanding</div>
          <div class="stat-value">${inr(c.totalReceivables)}</div>
          <div class="stat-delta down">${overdue.length} overdue</div>
        </div>
        <div class="stat">
          <span class="stat-icon">✅</span>
          <div class="stat-label">Collected (MTD)</div>
          <div class="stat-value">${inr(mtdRevenue())}</div>
        </div>
        <div class="stat">
          <span class="stat-icon">📄</span>
          <div class="stat-label">Invoices</div>
          <div class="stat-value">${DATA.invoices.length}</div>
        </div>
        <div class="stat">
          <span class="stat-icon">💳</span>
          <div class="stat-label">Payments Logged</div>
          <div class="stat-value">${DATA.payments.length}</div>
        </div>
      </div>

      <div class="row-2">
        <div class="card">
          <div class="card-title">Recent Invoices</div>
          ${Dashboard.invoiceMini(DATA.invoices.slice(-6).reverse())}
        </div>
        <div class="card">
          <div class="card-title">Overdue — Needs Follow-up</div>
          ${overdue.length === 0
            ? '<div class="empty"><div class="empty-icon">🎉</div>No overdue invoices</div>'
            : Dashboard.invoiceMini(overdue)}
        </div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ────────────────────────────────────────
  // Generic fallback for custom roles
  // ────────────────────────────────────────
  renderGeneric(role) {
    const myId = (typeof Session !== "undefined" && Session.userId()) || null;
    const myCards = DATA.cards.filter(c => (c.assignees || []).includes(myId) && !c.archived);
    const roleName = (typeof roleLabelFor === "function") ? roleLabelFor(role) : role;
    const userName = Session?.user ? Session.user.name.split(" ")[0] : "";

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Welcome${userName ? ", " + esc(userName) : ""} 👋</h1>
          <div class="page-sub">${esc(roleName)} workspace</div>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat"><div class="stat-label">My Cards</div><div class="stat-value">${myCards.length}</div></div>
        <div class="stat"><div class="stat-label">Boards</div><div class="stat-value">${(DATA.boards||[]).filter(b=>!b.archived && (!b.clientId || role === "sales")).length}</div></div>
        <div class="stat"><div class="stat-label">My To-Dos</div><div class="stat-value">${(getMyTodos()||[]).filter(t=>!t.done).length}</div></div>
      </div>

      <div class="card">
        <div class="card-title">Assigned to me</div>
        ${myCards.length === 0
          ? '<div class="empty"><div class="empty-icon">🎉</div>Nothing assigned right now</div>'
          : myCards.map(c => `
            <div style="display:flex;gap:12px;padding:12px 0;border-bottom:1px solid var(--color-border);align-items:center;cursor:pointer;"
                 onclick="Kanban.openCard('${esc(c.id)}','${esc(role)}')">
              <span style="font-size:22px;">${c.icon}</span>
              <div style="flex:1;">
                <strong>${esc(c.title)}</strong>
                <div style="font-size:11px;color:var(--color-text-muted);">${esc(c.id)}</div>
              </div>
              <span class="kcard-cover-prio prio-${c.priority}" style="position:static;">${c.priority.toUpperCase()}</span>
            </div>`).join("")}
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ────────────────────────────────────────
  // Helpers: resolve design-board columns
  // ────────────────────────────────────────
  _designBoard() {
    const id = (typeof Session !== "undefined" && Session.designBoardId && Session.designBoardId());
    return (DATA.boards || []).find(b => b.id === id)
        || (DATA.boards || []).find(b => b.name === "Custom Design Pipeline")
        || (DATA.boards || [])[0] || null;
  },

  _designColByName(name) {
    const b = Dashboard._designBoard();
    const col = b?.columns?.find(c => c.name.toLowerCase() === name.toLowerCase());
    return col ? col.id : name.toLowerCase().split(" ")[0];
  },

  _designColIds(namesOrIds) {
    const b = Dashboard._designBoard();
    const cols = b?.columns || [];
    const out = new Set();
    for (const key of namesOrIds) {
      const byName = cols.find(c => c.name.toLowerCase() === String(key).toLowerCase());
      if (byName) out.add(byName.id);
      const byId = cols.find(c => c.id === key);
      if (byId) out.add(byId.id);
    }
    return [...out];
  },

  // ────────────────────────────────────────
  // Owner dashboard
  // ────────────────────────────────────────
  renderOwner() {
    const c = DATA.computed;
    
    const userName = Session?.user ? Session.user.name.split(" ")[0] : "Aarav";
    const revenue = mtdRevenue();
    const activeDesigners = DATA.users.filter(u => u.role === "designer");

    // ── New design requests submitted by clients, awaiting Owner/Sales approval ──
    // Only cards a client actually submitted (voice order / client portal order)
    // carry approvalStatus — staff-created cards never get this field, so they
    // never show up here.
    const pendingRequests = DATA.cards.filter(c => !c.archived && c.approvalStatus === "pending");

    // ── Delay alerts ──
    const cardsWithDue = DATA.cards.filter(c => c.dueDate && !c.archived);
    const overdueCount = cardsWithDue.filter(c => getDelayStatus(c).label === "Overdue").length;
    const atRiskCount  = cardsWithDue.filter(c => getDelayStatus(c).label === "At Risk").length;

    const delayRows = cardsWithDue.map(card => {
      const risk = getDelayStatus(card);
      return `
        <tr>
          <td><strong>${esc(card.id)}</strong></td>
          <td>${esc(card.clientName || "—")}</td>
          <td>${esc(categoryLabel(card.labels))}</td>
          <td>${esc(card.dueDate)}</td>
          <td>
            <span class="delay-status ${risk.label.toLowerCase().replace(/\s+/g, '-')}">
              ● ${risk.label}${risk.days != null ? " (" + risk.days + "d)" : ""}
            </span>
          </td>
        </tr>`;
    }).join("");

    // ── Pipeline conversion from computed data ──
    const pipelineWinRate = c.totalCards > 0
      ? Math.round((c.cardsByStatus.filter(s => ["done","confirmed","shipping"].includes(s.id)).reduce((a,b) => a + b.count, 0) / c.totalCards) * 100)
      : 0;
       const activeOrdersPipeline = [
  {
    client: "Indi Jewels",
    orders: DATA.cards.filter(c => c.clientName === "Indi Jewels").length,
    stage: "Design In Progress",
    color: "#1ccbd1e8"
  },
  {
    client: "Tanvi Boutique",
    orders: DATA.cards.filter(c => c.clientName === "Tanvi Boutique").length,
    stage: "Design In Progress",
    color: "#2563eb"
  },
  {
    client: "Pearl & Stone Co.",
    orders: DATA.cards.filter(c => c.clientName === "Pearl & Stone Co.").length,
    stage: "Production",
    color: "#16a34a"
  },
  {
    client: "Lotus Bridal",
    orders: DATA.cards.filter(c => c.clientName === "Lotus Bridal").length,
    stage: "Quality Check",
    color: "#7c3aed"
  }
];

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Good morning, ${esc(userName)} 👋</h1>
          <div class="page-sub">Here's your business at a glance — ${esc(todayLabel())}</div>
        </div>
        <div class="page-actions">
          <button class="btn" onclick="generateReport()">📊 Generate report</button>
          <button class="btn btn-primary" onclick="Forms.newCard()">+ New Order</button>
        </div>
      </div>

      <!-- ── Stats Grid ── -->
      <div class="stats-grid">
        <div class="stat">
          <span class="stat-icon">💰</span>
          <div class="stat-label">Revenue (MTD)</div>
          <div class="stat-value">${inr(revenue)}</div>
          <div class="stat-delta">From ${DATA.payments.length} payments</div>
        </div>
        <div class="stat">
          <span class="stat-icon">📥</span>
          <div class="stat-label">Receivables</div>
          <div class="stat-value">${inr(c.totalReceivables)}</div>
          <div class="stat-delta down">${c.overdueCount} overdue invoices</div>
        </div>
        <div class="stat">
          <span class="stat-icon">📈</span>
          <div class="stat-label">Pipeline Value</div>
          <div class="stat-value">${inr(Math.round(c.pipelineValue))}</div>
          <div class="stat-delta">Weighted by opportunity %</div>
        </div>
        <div class="stat">
          <span class="stat-icon">🎨</span>
          <div class="stat-label">Active Designs</div>
          <div class="stat-value">${c.cardsByStatus.filter(s => ["progress","change","done"].includes(s.id)).reduce((a,b)=>a+b.count,0)}</div>
          <div class="stat-delta">Across ${activeDesigners.length} designers</div>
        </div>
        <div class="stat">
          <span class="stat-icon">⏱</span>
          <div class="stat-label">Design Hours Logged</div>
          <div class="stat-value">${c.totalDesignHours}h</div>
          <div class="stat-delta">This month</div>
        </div>
        <div class="stat">
          <span class="stat-icon">⚠️</span>
          <div class="stat-label">Delay Alerts</div>
          <div class="stat-value">${overdueCount + atRiskCount}</div>
          <div class="stat-delta down">${overdueCount} overdue · ${atRiskCount} at risk</div>
        </div>
      </div>

      ${pendingRequests.length > 0 ? `
      <!-- ── New Design Requests (from clients) ── -->
      <div class="card" style="margin-top:18px;border-left:4px solid var(--color-warning);">
        <div class="card-title">🆕 New Design Requests <span class="label-pill" style="margin-left:6px;">${pendingRequests.length} awaiting approval</span></div>
        <div class="design-requests-scroll" style="max-height:400px;overflow-y:auto;-webkit-overflow-scrolling:touch;padding-right:4px;">
          ${pendingRequests.map(c => `
            <div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--color-border);">
              <div style="width:42px;height:42px;border-radius:8px;background:linear-gradient(135deg,#f5e8a8,#d4af37);display:grid;place-items:center;font-size:20px;">${c.icon || "💎"}</div>
              <div style="flex:1;">
                <div style="font-weight:600;font-size:13.5px;">${esc(c.title)}</div>
                <div style="font-size:11.5px;color:var(--color-text-muted);">${esc(c.clientCode || clientById(c.clientId)?.code || clientLabel(c.clientId) || c.clientName || "")} · ${esc(c.id)} · ${esc(c.category || c.metal || "Custom")} · ${inr(c.budget)}</div>
              </div>
              <button class="btn btn-sm" onclick="Kanban.openCard('${esc(c.id)}','owner')">View</button>
              <button class="btn btn-sm btn-primary" onclick="Dashboard.quickApprove('${esc(c.id)}')">Approve</button>
              <button class="btn btn-sm" style="color:var(--color-danger);" onclick="Dashboard.rejectRequest('${esc(c.id)}')">Reject</button>
            </div>`).join("")}
        </div>
      </div>` : ""}

      <!-- ── Pipeline + Credit ── -->
      <div class="row-2">
        <div class="card">
          <div class="card-title">Card by status</div>
          <div class="bar-chart">
            ${c.cardsByStatus.map(s => `
              <div class="bar-row">
                <div class="bar-name">${esc(s.name)}</div>
                <div class="bar-track"><div class="bar-fill" style="width:${(s.count/c.totalCards*100)}%;background:${s.color};"></div></div>
                <div class="bar-value">${s.count} cards</div>
              </div>
              
            `).join("")}
          </div>
        </div>
        <div class="card">
          <div class="card-title">Credit Utilization (Top 5)</div>
          ${DATA.clients
            .filter(cl => cl.creditLimit > 0)
            .sort((a, b) => (b.outstanding/b.creditLimit) - (a.outstanding/a.creditLimit))
            .slice(0, 5)
            .map(cl => {
              const pct = Math.round((cl.outstanding / cl.creditLimit) * 100);
              const cls = pct >= 95 ? "danger" : (pct >= 80 ? "warn" : "");
              return `
                <div style="margin-bottom:14px;">
                  <div style="display:flex;justify-content:space-between;font-size:12.5px;">
                    <span>${esc(cl.name)}</span><span><strong>${pct}%</strong></span>
                  </div>
                  <div class="credit-meter"><div class="credit-meter-fill ${cls}" style="width:${pct}%"></div></div>
                  <div style="font-size:11px;color:var(--color-text-muted);">${inr(cl.outstanding)} of ${inr(cl.creditLimit)}</div>
                </div>`;
                
            }).join("")}
        </div>
      </div>
      <div class="card">
  <div class="card-title">📋 Active Orders Pipeline</div>

  ${activeOrdersPipeline.map(item => `
    <div style="margin-bottom:18px;">
      <div style="display:flex;justify-content:space-between;">
        <strong>${item.client}</strong>
        <strong>${item.orders} Active Orders</strong>
      </div>

      <div class="credit-meter">
        <div
          class="credit-meter-fill"
          style="width:${Math.min(item.orders * 20,100)}%; background:${item.color};">
        </div>
      </div>

      <div style="
        font-size:12px;
        color:var(--color-text-muted);
        margin-top:4px;">
        ${item.stage}
      </div>
    </div>
  `).join("")}
</div>

      <!-- ── Delay Alerts Table ── -->
      <div class="card delay-alerts" style="margin-top:18px;">
        <div class="card-title">⚠ Delivery Risk / Delay Alerts</div>
        ${cardsWithDue.length === 0
          ? '<div class="empty"><div class="empty-icon">✅</div>No cards with due dates</div>'
          : `
          <div class="delay-alerts-scroll" style="max-height:400px;overflow-y:auto;-webkit-overflow-scrolling:touch;padding-right:4px;">
            <table class="table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Client</th>
                  <th>Category</th>
                  <th>Due Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${delayRows}
              </tbody>
            </table>
          </div>`}
      </div>

      <!-- ── Recent Activity ── -->
      <div class="card" style="margin-top:18px;">
        <div class="card-title">Recent Activity</div>
        <div class="timeline" style="max-height:400px;overflow-y:auto;-webkit-overflow-scrolling:touch;padding-right:4px;">
          ${DATA.notifications.filter(n => !n.role || n.role === "owner").slice(0, 6).map(n => `
            <div class="timeline-item">
              <div class="timeline-dot" style="background:${n.level === 'danger' ? 'var(--color-danger)' : n.level === 'warning' ? 'var(--color-warning)' : n.level === 'success' ? 'var(--color-success)' : 'var(--color-primary)'};"></div>
              <div><div>${esc(n.text)}</div><div class="timeline-meta">${esc(n.time)}</div></div>
            </div>
          `).join("")}
        </div>
      </div>

      <!-- ── Recent Invoices ── -->
      <div class="card" style="margin-top:18px;">
        <div class="card-title">Recent Invoices</div>
        <div style="max-height:400px;overflow-y:auto;-webkit-overflow-scrolling:touch;padding-right:4px;">${Dashboard.invoiceMini(DATA.invoices.slice(-5).reverse())}</div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ────────────────────────────────────────
  // Invoice mini-table helper
  // ────────────────────────────────────────
  invoiceMini(invs) {
    if (!invs || invs.length === 0) {
      return '<div class="empty">No invoices to show</div>';
    }
    return `
      <div class="invoice-mini-scroll">
        <table class="table">
          <thead><tr><th>Invoice</th><th>Client</th><th>Date</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>
            ${invs.map(i => `
              <tr>
                <td><strong>${esc(i.id)}</strong></td>
                <td>${esc(i.clientName)}</td>
                <td>${fmtDate(i.date)}</td>
                <td>${inr(i.amount)}</td>
                <td><span class="status-pill status-${i.status}">${i.status.toUpperCase()}</span></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>`;
  },

  // ────────────────────────────────────────
  // Sales dashboard
  // ────────────────────────────────────────
  renderSales() {
    const meId = (typeof Session !== "undefined" && Session.userId()) || "u2";
    const me = userById(meId);
    const myCards = DATA.cards.filter(c => (c.assignees || []).includes(meId) && !c.archived);
    // Only cards a client actually submitted (voice order / client portal order)
    // carry approvalStatus — staff-created cards never get this field, so they
    // never show up here.
    const pending = DATA.cards.filter(c => !c.archived && c.approvalStatus === "pending");

    // ── Compute conversion rate ──
    const closedCards = DATA.cards.filter(c => {
      const doneCols = Dashboard._designColIds(["Design Done","Confirmed Order","Shipping Details","done","confirmed","shipping"]);
      return doneCols.includes(c.status);
    }).length;
    const totalCards = DATA.cards.filter(c => !c.archived).length;
    const conversionRate = totalCards > 0 ? Math.round((closedCards / totalCards) * 100) : 0;

    // ── Compute funnel proportional to actual counts ──
    const funnelStages = [
      { id: "new",        name: "New" },
      { id: "sales",      name: "Sales" },
      { id: "progress",   name: "In Progress" },
      { id: "done",       name: "Done" },
      { id: "confirmed",  name: "Confirmed" },
      { id: "shipping",   name: "Shipped" },
    ];
    const funnelMax = Math.max(1, ...funnelStages.map(f => DATA.cards.filter(c => c.status === f.id).length));
    const role = Session.role ? Session.role() : "owner";

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Sales Dashboard</h1>
          <div class="page-sub">Welcome, ${esc(me?.name || "")} — ${pending.length} approvals pending, ${myCards.length} active deals</div>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat">
          <span class="stat-icon">📋</span>
          <div class="stat-label">Pending Approval</div>
          <div class="stat-value">${pending.length}</div>
          <div class="stat-delta down">${pending.filter(c => { const d = new Date(c.createdAt); return (Date.now() - d) > 86400000; }).length} are >1 day old</div>
        </div>
        <div class="stat">
          <span class="stat-icon">💰</span>
          <div class="stat-label">My Pipeline</div>
          <div class="stat-value">${inr(myCards.reduce((s,c)=>s+(c.budget||0),0))}</div>
          <div class="stat-delta">${myCards.length} active deals</div>
        </div>
        <div class="stat">
          <span class="stat-icon">📊</span>
          <div class="stat-label">Weighted Pipeline</div>
          <div class="stat-value">${inr(Math.round(myCards.reduce((s,c)=>s + (c.budget||0)*(c.opportunity||0)/100, 0)))}</div>
          <div class="stat-delta up">By opportunity %</div>
        </div>
        <div class="stat">
          <span class="stat-icon">🎯</span>
          <div class="stat-label">Conversion Rate</div>
          <div class="stat-value">${conversionRate}%</div>
          <div class="stat-delta">${closedCards} closed of ${totalCards} total</div>
        </div>
      </div>

      <div class="row-2">
        <div class="card">
          <div class="card-title">Awaiting Your Approval</div>
          ${pending.length === 0
            ? '<div class="empty"><div class="empty-icon">✅</div>No pending approvals</div>'
            : `<div class="design-requests-scroll" style="max-height:400px;overflow-y:auto;-webkit-overflow-scrolling:touch;padding-right:4px;">
            ${pending.map(c => `
            <div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--color-border);">
              <div style="width:42px;height:42px;border-radius:8px;background:linear-gradient(135deg,#f5e8a8,#d4af37);display:grid;place-items:center;font-size:20px;">${c.icon}</div>
              <div style="flex:1;">
                <div style="font-weight:600;font-size:13.5px;">${esc(c.title)}</div>
                <div style="font-size:11.5px;color:var(--color-text-muted);">${esc(c.clientCode || clientById(c.clientId)?.code || clientLabel(c.clientId) || c.clientName || "")} · ${esc(c.id)} · ${esc(c.category || c.metal || "Custom")} · ${inr(c.budget)}</div>
              </div>
              <button class="btn btn-sm" onclick="Kanban.openCard('${esc(c.id)}','sales')">View</button>
              <button class="btn btn-sm btn-primary" onclick="Dashboard.quickApprove('${esc(c.id)}')">Approve</button>
              <button class="btn btn-sm" style="color:var(--color-danger);" onclick="Dashboard.rejectRequest('${esc(c.id)}')">Reject</button>
            </div>`).join("")}
            </div>`}
        </div>
        <div class="card">
          <div class="card-title">Pipeline Funnel</div>
          <div class="funnel">
            ${funnelStages.map(f => {
              const count = DATA.cards.filter(c => c.status === f.id).length;
              const widthPct = Math.max(20, Math.round((count / funnelMax) * 100));
              return `<div class="funnel-row" style="width:${widthPct}%;background:${statusMeta(f.id).color};">
                <span>${esc(f.name)}</span><span><strong>${count}</strong> cards</span>
              </div>`;
            }).join("")}
          </div>
          <div style="margin-top:14px;font-size:12px;color:var(--color-text-muted);">Total weighted pipeline: <strong>${inr(Math.round(DATA.computed.pipelineValue))}</strong></div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">Follow-up Reminders (auto)</div>
        <div class="notif-list">
          ${pending.slice(0, 3).map(c => `
            <div class="notif unread">
              <span style="font-size:18px;">⏰</span>
              <div>
                <div><strong>${esc(c.id)}</strong> — ${esc(c.title)} pending approval</div>
                <div class="notif-time">Client: ${esc(c.clientName || "Internal")} · ${inr(c.budget)}</div>
              </div>
            </div>`).join("")}
          ${pending.length === 0 ? '<div class="empty">No follow-ups needed 🎉</div>' : ""}
        </div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ── Quick-approve: send an approved design request to the Designer Board ──
  async quickApprove(cardId) {
    const card = DATA.cards.find(c => c.id === cardId);
    if (!card) return;
    if (typeof Session !== "undefined" && !Session.can("approve_designs")) {
      showToast("🔒 Only Owner/Sales can approve design requests");
      return;
    }

    const approverName = (typeof Session !== "undefined" && Session.display) ? Session.display().name : "Sales";
    const moved = moveCardToDesignerBoard(card, {
      approverName,
      activityText: `Approved by ${approverName} — moved to Designer Board`,
    });

    if (moved) {
      const targetColObj = (typeof getBoardColumn === "function")
        ? getBoardColumn(moved.designerBoard.id, moved.targetColumnId)
        : null;

      if (typeof notifyRoles === "function") {
        notifyRoles(["hod", "designer"], {
          type: "design_approved",
          level: "success",
          cardId: card.id,
          clientId: card.clientId,
          text: `${approverName} approved "${card.title}" (${card.id}) — it's now on the Designer Board, ready to assign`,
        });
      }

      // Notify the client by email that their order has entered the Designer Board.
      if (typeof notifyClientOfCardPhaseChange === "function") {
        notifyClientOfCardPhaseChange(card, moved.designerBoard, targetColObj);
      }

      showToast(`✓ ${cardId} approved → moved to Designer Board`);
    } else {
      showToast(`✓ ${cardId} approved`);
    }

    // Mark as approved so it drops off the Owner/Sales "awaiting approval" feed.
    card.approvalStatus = "approved";
    // Instant local reflection + offline-safe cache (small string, self-prunes
    // once the backend confirms it — see client-portal.js).
    if (typeof persistClientOrderDecision === "function") persistClientOrderDecision(card.id);

    // ROOT-CAUSE FIX: this used to stop here — approvalStatus only ever
    // lived in memory + localStorage, which is exactly why an approved
    // design fell back to "pending" and reappeared in this list after a
    // refresh or a cleared localStorage. approval_status is now a real
    // column (see migration 0002), so persist it for real.
    if (window.__AURUM_LIVE__ && window.API?.cards?.update && card.dbId) {
      try {
        await API.cards.update(card.dbId, {
          approval_status: "approved",
          _activity: "card_approved",
        });
      } catch (e) {
        console.warn("[Dashboard] Could not persist approval to backend", e);
        showToast("⚠ Approved locally, but saving to the server failed — it may revert on refresh.");
      }
    }

    AppState.refresh();
  },

  // ── Reject: ask for a reason, send the request back to the client with it ──
  rejectRequest(cardId) {
    const card = DATA.cards.find(c => c.id === cardId);
    if (!card) return;
    if (typeof Session !== "undefined" && !Session.can("approve_designs")) {
      showToast("🔒 Only Owner/Sales can reject design requests");
      return;
    }
    Forms.open(
      "Reject Design Request",
      `${esc(card.title)} — ${esc(card.id)}`,
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Reason (shown to the client)</label>
            <textarea id="f_rejectReason" rows="4" placeholder="Explain what needs to change so the client can resubmit…" required></textarea>
          </div>
        </div>
      `,
      "Reject &amp; Send Back",
      `Dashboard.submitReject('${esc(cardId)}')`
    );
  },

  async submitReject(cardId) {
    const card = DATA.cards.find(c => c.id === cardId);
    if (!card) return;
    const reason = (Forms.val("f_rejectReason") || "").trim();
    if (!reason) { showToast("A reason is required so the client knows what to change"); return; }

    const approverName = (typeof Session !== "undefined" && Session.display) ? Session.display().name : "Sales";

    card.approvalStatus = "rejected";
    card.rejectionReason = reason;
    card.activity = card.activity || [];
    card.activity.unshift({ time: "just now", text: `Rejected by ${approverName}: ${reason}` });

    // Instant local reflection + offline-safe cache.
    if (typeof persistClientOrderDecision === "function") persistClientOrderDecision(card.id);

    // ROOT-CAUSE FIX: approval_status/rejection_reason are now real columns
    // (migration 0002) — this used to be a documented, deliberate limitation
    // (see the removed comment below) because those columns didn't exist yet.
    if (window.__AURUM_LIVE__ && window.API?.cards?.update && card.dbId) {
      try {
        await API.cards.update(card.dbId, {
          approval_status: "rejected",
          rejection_reason: reason,
          _activity: "card_rejected",
        });
      } catch (e) {
        console.warn("[Dashboard] Could not persist rejection to backend", e);
        showToast("⚠ Rejected locally, but saving to the server failed — it may revert on refresh.");
      }
    }

    if (typeof notifyRoles === "function") {
      notifyRoles(["owner", "sales"], {
        type: "design_rejected",
        level: "warning",
        cardId: card.id,
        clientId: card.clientId,
        text: `${approverName} sent "${card.title}" (${card.id}) back to the client — ${reason}`,
      });
    }

    // Let the client know their design was sent back, and why, so they can
    // review the reason and resubmit from their portal.
    if (typeof notifyClientByEmail === "function") {
      notifyClientByEmail(card.clientId, {
        subject: `Action needed on your order ${card.id} — changes requested`,
        body:
          `Hi,\n\n` +
          `Your design request "${card.title}" (${card.id}) needs a few changes before we can proceed:\n\n` +
          `  ${reason}\n\n` +
          `Please review the note above and resubmit your order from your client portal.\n\n` +
          `— Aurum ERP`,
        cardId: card.id,
      });
    }

    if (!DATA.notifications) DATA.notifications = [];
    DATA.notifications.unshift({
      id: "NTF-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      type: "design_rejected",
      role: "client",
      level: "warning",
      cardId: card.id,
      clientId: card.clientId,
      text: `Your order "${card.title}" (${card.id}) needs changes — ${reason}`,
      unread: true,
      time: "Just now",
      createdAt: new Date().toISOString(),
    });

    closeModal();
    showToast(`↩ ${cardId} sent back to client with your notes`);
    AppState.refresh();
  },

  // ────────────────────────────────────────
  // HOD dashboard
  // ────────────────────────────────────────
  renderHOD() {
    const me = typeof Session !== "undefined" && Session.user ? userById(Session.userId()) : null;
    const designers = DATA.users.filter(u => u.role === "designer");
    const progressCols = Dashboard._designColIds(["Design in Progress","Design Changes","progress","change"]);
    const unassigned = DATA.cards.filter(c => progressCols.includes(c.status) && (!c.assignees || c.assignees.length === 0));
    const allActive = DATA.cards.filter(c => progressCols.includes(c.status));

    // ── Compute estimate accuracy ──
    const cardsWithActual = DATA.cards.filter(c => c.actualHrs > 0 && c.estimateHrs > 0);
    const avgAccuracy = cardsWithActual.length > 0
      ? Math.round(cardsWithActual.reduce((s, c) => s + Math.min(100, Math.round((c.estimateHrs / c.actualHrs) * 100)), 0) / cardsWithActual.length)
      : 0;

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Design Studio</h1>
          <div class="page-sub">Welcome, ${esc(me?.name || "")} — ${allActive.length} active designs across your team</div>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat">
          <span class="stat-icon">📥</span>
          <div class="stat-label">Awaiting Assignment</div>
          <div class="stat-value">${unassigned.length}</div>
          <div class="stat-delta">${unassigned.length === 0 ? "All assigned ✓" : "Drag to assign"}</div>
        </div>
        <div class="stat">
          <span class="stat-icon">🎨</span>
          <div class="stat-label">In Progress</div>
          <div class="stat-value">${allActive.length}</div>
        </div>
        <div class="stat">
          <span class="stat-icon">⏱</span>
          <div class="stat-label">Team Hours (logged)</div>
          <div class="stat-value">${DATA.computed.totalDesignHours}h</div>
        </div>
        <div class="stat">
          <span class="stat-icon">🎯</span>
          <div class="stat-label">Avg Estimate Accuracy</div>
          <div class="stat-value">${avgAccuracy}%</div>
          <div class="stat-delta">${cardsWithActual.length} cards with actuals</div>
        </div>
      </div>

      <div class="row-2">
        <div class="card">
          <div class="card-title">Workload by Designer</div>
          ${designers.map(d => {
            const cards = DATA.cards.filter(c => (c.assignees || []).includes(d.id) && progressCols.includes(c.status));
            const estHrs = cards.reduce((s,c) => s + (c.estimateHrs || 0), 0);
            const actHrs = cards.reduce((s,c) => s + (c.actualHrs || 0), 0);
            const pct = estHrs > 0 ? Math.round((actHrs / estHrs) * 100) : 0;
            return `
              <div style="margin-bottom:14px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                  <div style="display:flex;gap:10px;align-items:center;">
                    <div style="width:30px;height:30px;border-radius:50%;background:${d.color};color:white;display:grid;place-items:center;font-weight:600;font-size:11px;">${d.initials}</div>
                    <div>
                      <div style="font-weight:600;font-size:13px;">${esc(d.name)}</div>
                      <div style="font-size:11px;color:var(--color-text-muted);">${esc((d.specialty || []).join(", "))}</div>
                    </div>
                  </div>
                  <div style="text-align:right;font-size:12px;">
                    <div><strong>${cards.length}</strong> cards</div>
                    <div style="color:var(--color-text-muted);">${actHrs}h / ${estHrs}h est</div>
                  </div>
                </div>
                <div class="progress"><div class="progress-bar ${pct > 100 ? 'danger' : pct > 80 ? 'warn' : ''}" style="width:${Math.min(pct,100)}%"></div></div>
              </div>`;
          }).join("")}
        </div>
        <div class="card">
          <div class="card-title">Awaiting Assignment</div>
          ${unassigned.length === 0
            ? '<div class="empty"><div class="empty-icon">🎉</div>All designs assigned!</div>'
            : unassigned.map(c => `
            <div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--color-border);">
              <div style="width:42px;height:42px;border-radius:8px;background:linear-gradient(135deg,#f5e8a8,#d4af37);display:grid;place-items:center;font-size:20px;">${c.icon}</div>
              <div style="flex:1;">
                <div style="font-weight:600;font-size:13px;">${esc(c.title)}</div>
                <div style="font-size:11px;color:var(--color-text-muted);">${esc(c.id)} · ${c.estimateHrs || 0}h estimated</div>
              </div>
              <select class="btn-sm" style="padding:6px;border-radius:6px;border:1px solid var(--color-border);font-size:12px;"
                      onchange="Dashboard.assignDesigner('${esc(c.id)}', this.value)">
                <option value="">Assign to...</option>
                ${designers.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}
              </select>
            </div>`).join("")}
        </div>
      </div>

      <div class="card">
        <div class="card-title">Estimate vs Actual (this month)</div>
        <table class="table">
          <thead><tr><th>Card</th><th>Designer</th><th>Estimate</th><th>Actual</th><th>Variance</th></tr></thead>
          <tbody>
            ${DATA.cards.filter(c => c.actualHrs > 0).slice(0, 8).map(c => {
              const u = userById((c.assignees || [])[0]);
              const variance = (c.actualHrs || 0) - (c.estimateHrs || 0);
              return `<tr>
                <td><strong>${esc(c.id)}</strong> · ${esc(c.title)}</td>
                <td>${esc(u?.name || "—")}</td>
                <td>${c.estimateHrs || 0}h</td>
                <td>${c.actualHrs}h</td>
                <td style="color:${variance > 1 ? 'var(--color-danger)' : variance < -1 ? 'var(--color-success)' : 'var(--color-text-soft)'};">
                  ${variance > 0 ? '+' : ''}${variance.toFixed(1)}h
                </td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ── Assign designer to a card ──
  assignDesigner(cardId, designerId) {
    if (!designerId) return;
    const card = DATA.cards.find(c => c.id === cardId);
    if (!card) return;
    card.assignees = [designerId];
    card.watchers = card.watchers || [];
    if (!card.watchers.includes(designerId)) card.watchers.push(designerId);
    if (window.__AURUM_LIVE__ && window.API) {
      API.cards.update(cardId, { assignees: [designerId] }).catch(e => showToast("Saved locally (" + e.message + ")"));
    }
    const d = userById(designerId);
    showToast(`✓ ${cardId} assigned to ${d?.name || designerId}`);
    AppState.refresh();
  },

  // ────────────────────────────────────────
  // Designer dashboard
  // ────────────────────────────────────────
  renderDesigner() {
    const meId = (typeof Session !== "undefined" && Session.userId()) || "u5";
    const me = userById(meId);
    const myCards = DATA.cards.filter(c => (c.assignees || []).includes(meId) && !c.archived);
    const progressCols = Dashboard._designColIds(["Design in Progress","Design Changes","progress","change"]);
    const doneCols = Dashboard._designColIds(["Design Done","Confirmed Order","Shipping Details","done","confirmed","shipping"]);
    const active = myCards.filter(c => progressCols.includes(c.status));
    const done = myCards.filter(c => doneCols.includes(c.status));
    const totalHrs = myCards.reduce((s,c) => s + (c.actualHrs || 0), 0);

    // ── Compute on-time rate ──
    const completedWithDue = myCards.filter(c => doneCols.includes(c.status) && c.dueDate);
    const onTime = completedWithDue.filter(c => new Date(c.dueDate) >= new Date(c.updatedAt || c.createdAt));
    const onTimeRate = completedWithDue.length > 0 ? Math.round((onTime.length / completedWithDue.length) * 100) : 100;

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">My Designs</h1>
          <div class="page-sub">Welcome, ${esc(me?.name || "")} — ${active.length} active assignments</div>
        </div>
        <div class="page-actions">
          <button class="btn" onclick="Dashboard.logManualTime()">⏱ Add manual time</button>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat">
          <span class="stat-icon">📋</span>
          <div class="stat-label">Active Cards</div>
          <div class="stat-value">${active.length}</div>
        </div>
        <div class="stat">
          <span class="stat-icon">⏱</span>
          <div class="stat-label">Hours This Month</div>
          <div class="stat-value">${totalHrs}h</div>
        </div>
        <div class="stat">
          <span class="stat-icon">✅</span>
          <div class="stat-label">Completed</div>
          <div class="stat-value">${done.length}</div>
          <div class="stat-delta up">Excellent work!</div>
        </div>
        <div class="stat">
          <span class="stat-icon">🎯</span>
          <div class="stat-label">On-time Rate</div>
          <div class="stat-value">${onTimeRate}%</div>
        </div>
      </div>

      <div class="row-2">
        <div class="card">
          <div class="card-title">Active Assignments</div>
          ${active.length === 0
            ? '<div class="empty"><div class="empty-icon">🎉</div>No active assignments</div>'
            : active.map(c => {
              const estHrs = c.estimateHrs || 1;
              const actHrs = c.actualHrs || 0;
              const pct = Math.round((actHrs / estHrs) * 100);
              return `
            <div style="display:flex;gap:12px;padding:14px 0;border-bottom:1px solid var(--color-border);align-items:center;">
              <div style="width:60px;height:60px;border-radius:8px;background:linear-gradient(135deg,#eaecef,#b8bdc7);display:grid;place-items:center;font-size:28px;">${c.icon}</div>
              <div style="flex:1;">
                <div style="font-weight:600;">${esc(c.title)}</div>
                <div style="font-size:11.5px;color:var(--color-text-muted);">${esc(c.id)} · ${esc(clientLabel(c.clientId) || c.clientName || "")}</div>
                <div style="margin-top:6px;">
                  <div class="progress"><div class="progress-bar ${pct > 100 ? 'danger' : pct > 80 ? 'warn' : ''}" style="width:${Math.min(pct, 100)}%"></div></div>
                  <div style="font-size:11px;margin-top:3px;color:var(--color-text-soft);">${actHrs}h / ${estHrs}h estimated</div>
                </div>
              </div>
              <div style="text-align:right;display:flex;flex-direction:column;gap:6px;">
                <button class="btn btn-sm btn-primary" onclick="Kanban.openCard('${esc(c.id)}','designer')">Open</button>
              </div>
            </div>`;
            }).join("")}
        </div>
        <div class="card">
          <div class="card-title">My Time Log (this week)</div>
          ${myCards.flatMap(c => (c.timelogs || []).map(t => ({...t, cardId: c.id, cardTitle: c.title}))).slice(0, 8).map(t => `
            <div style="padding:8px 0;border-bottom:1px solid var(--color-border);font-size:13px;">
              <div style="display:flex;justify-content:space-between;">
                <strong>${esc(t.cardId)}</strong>
                <span>${t.hours}h ${t.billable ? '· 💰' : ''}</span>
              </div>
              <div style="font-size:11px;color:var(--color-text-muted);">${fmtDate(t.date)} · ${esc(t.note || "")}</div>
            </div>
          `).join("")}
          <div style="margin-top:10px;font-size:13px;display:flex;justify-content:space-between;">
            <span style="color:var(--color-text-muted);">Total this week</span>
            <strong>${totalHrs}h</strong>
          </div>
        </div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ── Log manual time stub ──
  logManualTime() {
    const meId = (typeof Session !== "undefined" && Session.userId()) || "u5";
    Forms.open(
      "Add Manual Time",
      "Log hours against a card",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Card *</label>
            <select id="f_card" required>
              ${DATA.cards.filter(c => (c.assignees || []).includes(meId)).map(c => `<option value="${esc(c.id)}">${esc(c.id)} — ${esc(c.title)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label>Hours *</label>
            <input id="f_hours" type="number" placeholder="2.5" min="0.25" step="0.25" required />
          </div>
          <div class="form-field">
            <label>Date</label>
            <input id="f_date" type="date" value="${new Date().toISOString().slice(0,10)}" />
          </div>
          <div class="form-field full">
            <label>Note</label>
            <input id="f_note" placeholder="What did you work on?" />
          </div>
        </div>
      `,
      "Log Time",
      "Dashboard.submitManualTime"
    );
  },

  submitManualTime() {
    const cardId = Forms.val("f_card");
    const hours = parseFloat(Forms.val("f_hours"));
    const date = Forms.val("f_date") || new Date().toISOString().slice(0, 10);
    const note = Forms.val("f_note");
    const meId = (typeof Session !== "undefined" && Session.userId()) || "u5";

    if (!cardId || !hours || hours <= 0) {
      showToast("✗ Please select a card and enter valid hours");
      return;
    }

    const card = DATA.cards.find(c => c.id === cardId);
    if (!card) return;

    if (!card.timelogs) card.timelogs = [];
    card.timelogs.push({ user: meId, hours, date, note, billable: true });
    card.actualHrs = (card.actualHrs || 0) + hours;

    if (window.__AURUM_LIVE__ && window.API) {
      API.cards.addTimelog(cardId, { userId: meId, hours, date, note, billable: true }).catch(e => showToast("Saved locally (" + e.message + ")"));
    }

    closeModal();
    showToast(`✓ ${hours}h logged on ${cardId}`);
    AppState.refresh();
  },
};