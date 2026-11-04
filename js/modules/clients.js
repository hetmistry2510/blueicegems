/* ===========================================
   Clients Module
   =========================================== */

const Clients = {
  // Filter state
  q: "", tier: "", city: "", status: "", sortBy: "name",

  setFilter(key, val) {
    Clients[key] = val;
    AppState.refresh();
    Clients._refocus(key);
  },

  _searchTimer: null,
  debouncedSearch(val) {
    Clients.q = val;
    clearTimeout(Clients._searchTimer);
    Clients._searchTimer = setTimeout(() => {
      AppState.refresh();
      Clients._refocus("q");
    }, 250);
  },

  _refocus(key) {
    if (key !== "q") return;
    setTimeout(() => {
      const inp = document.getElementById("clientSearch");
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }, 0);
  },

  filtered() {
    let list = DATA.clients.slice();

    // Search
    if (Clients.q) {
      const q = Clients.q.toLowerCase();
      list = list.filter(c =>
        (c.name || "").toLowerCase().includes(q) ||
        (c.code || "").toLowerCase().includes(q) ||
        (c.contact || "").toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.address || "").toLowerCase().includes(q)
      );
    }

    // Filters
    if (Clients.tier)   list = list.filter(c => c.tier === Clients.tier || c.tier === Clients.tier);
    if (Clients.city)   list = list.filter(c => c.city === Clients.city);
    if (Clients.status) list = list.filter(c => c.status === Clients.status);

    // Sort
    if (Clients.sortBy === "name")        list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    if (Clients.sortBy === "outstanding") list.sort((a, b) => (b.outstanding || 0) - (a.outstanding || 0));
    if (Clients.sortBy === "credit")      list.sort((a, b) => (b.creditLimit || 0) - (a.creditLimit || 0));
    if (Clients.sortBy === "recent")      list.sort((a, b) => (b.since || "").localeCompare(a.since || ""));

    return list;
  },

  // ── Pre-compute card counts per client (avoids N×M filter in table rows) ──
  _cardCounts() {
    const counts = {};
    for (const c of DATA.cards) {
      if (c.archived) continue;
      counts[c.clientId] = (counts[c.clientId] || 0) + 1;
    }
    return counts;
  },

  // ── CSV Export with proper escaping ──
  exportCSV() {
    const list = Clients.filtered();
    if (list.length === 0) { showToast("No clients to export"); return; }

    const headers = ["Code","Name","Contact","Email","Phone","Address","City","Tier","Credit Limit","Outstanding","Available Credit","Terms","Status"];
    const rows = list.map(c => [
      c.code || "", c.name || "", c.contact || "", c.email || "", c.phone || "",
      c.address || "", c.city || "", c.tier || "",
      c.creditLimit || 0, c.outstanding || 0,
      Math.max(0, (c.creditLimit || 0) - (c.outstanding || 0)),
      c.terms || "", c.status || "",
    ].map(v => Clients._csvCell(v)));

    Exporter.csv("clients", headers, rows);
    showToast(`✓ Exported ${list.length} clients`);
  },

  _csvCell(val) {
    const s = String(val);
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  },

  render(role) {
    const list = Clients.filtered();
    const cardCounts = Clients._cardCounts();
    const totalActive = DATA.clients.filter(c => c.status === "active").length;
    const totalHold = DATA.clients.filter(c => c.status === "credit-hold").length;
    const totalSuspended = DATA.clients.filter(c => c.status === "suspended").length;
    const cities = [...new Set(DATA.clients.map(c => c.city).filter(Boolean))].sort();

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Clients</h1>
          <div class="page-sub">${list.length} of ${DATA.clients.length} clients · ${totalHold} on credit hold · ${totalSuspended} suspended</div>
        </div>
        <div class="page-actions">
          <button class="btn" onclick="Clients.exportCSV()">📥 Export</button>
          ${role === "owner" ? `<button class="btn btn-primary" onclick="Forms.newClient()">+ Add Client</button>` : ""}
        </div>
      </div>

      <div class="toolbar">
        <input id="clientSearch" placeholder="Search by name, code, contact, email, phone..." value="${esc(Clients.q)}" oninput="Clients.debouncedSearch(this.value)" />
        <select onchange="Clients.setFilter('tier', this.value)">
          <option value="">All tiers</option>
          ${DATA.pricingTiers.map(t => `<option value="${esc(t.name)}" ${Clients.tier===t.name?'selected':''}>${esc(t.name)}</option>`).join("")}
        </select>
        <select onchange="Clients.setFilter('city', this.value)">
          <option value="">All cities</option>
          ${cities.map(c => `<option value="${esc(c)}" ${Clients.city===c?'selected':''}>${esc(c)}</option>`).join("")}
        </select>
        <select onchange="Clients.setFilter('status', this.value)">
          <option value="">All status</option>
          <option value="active" ${Clients.status==='active'?'selected':''}>Active (${totalActive})</option>
          <option value="credit-hold" ${Clients.status==='credit-hold'?'selected':''}>Credit Hold (${totalHold})</option>
          <option value="suspended" ${Clients.status==='suspended'?'selected':''}>Suspended (${totalSuspended})</option>
        </select>
        <select onchange="Clients.setFilter('sortBy', this.value)">
          <option value="name" ${Clients.sortBy==='name'?'selected':''}>Sort: Name</option>
          <option value="outstanding" ${Clients.sortBy==='outstanding'?'selected':''}>Outstanding ↓</option>
          <option value="credit" ${Clients.sortBy==='credit'?'selected':''}>Credit Limit ↓</option>
          <option value="recent" ${Clients.sortBy==='recent'?'selected':''}>Newest first</option>
        </select>
      </div>

      ${list.length === 0
        ? `<div class="empty"><div class="empty-icon">🔍</div>No clients match your filters</div>`
        : `
      <table class="table">
        <thead><tr>
          <th>Client</th><th>Code</th><th>Contact</th><th>City</th>
          <th>Tier</th><th>Credit Limit</th><th>Outstanding</th>
          <th>Active Cards</th><th>Status</th><th></th>
        </tr></thead>
        <tbody>
          ${list.map(cl => {
            const activeCards = cardCounts[cl.id] || 0;
            const creditPct = cl.creditLimit > 0 ? Math.round((cl.outstanding / cl.creditLimit) * 100) : 0;
            const initials = (cl.name || "??").split(' ').map(w => w[0]).slice(0, 2).join('');
            return `<tr onclick="Clients.openProfile('${esc(cl.id)}','${esc(role)}')" style="cursor:pointer;">
              <td>
                <div style="display:flex;align-items:center;gap:10px;">
                  <div style="width:34px;height:34px;border-radius:50%;background:var(--color-accent);color:white;display:grid;place-items:center;font-weight:600;font-size:11px;">${esc(initials)}</div>
                  <div>
                    <strong>${esc(cl.name)}</strong>
                    <div style="font-size:11px;color:var(--color-text-muted);">${esc(cl.contact || "")}</div>
                  </div>
                </div>
              </td>
              <td data-label="Code"><code style="font-size:11px;background:var(--color-surface-2);padding:2px 6px;border-radius:4px;">${esc(cl.code || "")}</code></td>
              <td data-label="Contact">
                <div style="font-size:12px;">${esc(cl.email || "-")}</div>
                <div style="font-size:11px;color:var(--color-text-muted);">${esc(cl.phone || "")}</div>
              </td>
              <td data-label="City">${esc(cl.city || "-")}</td>
              <td data-label="Tier"><span class="label-pill">${esc(cl.tier || "-")}</span></td>
              <td data-label="Credit Limit">${inr(cl.creditLimit)}</td>
              <td data-label="Outstanding">
                <strong style="${creditPct >= 80 ? 'color:var(--color-danger);' : creditPct >= 60 ? 'color:var(--color-warning);' : ''}">${inr(cl.outstanding)}</strong>
                ${creditPct >= 80 ? `<div style="font-size:10px;color:var(--color-danger);">${creditPct}% utilized</div>` : ""}
              </td>
              <td data-label="Active Cards">${activeCards}</td>
              <td data-label="Status">${
                cl.status === 'credit-hold'
                  ? '<span class="status-pill status-hold">HOLD</span>'
                  : cl.status === 'suspended'
                    ? '<span class="status-pill status-suspended">SUSPENDED</span>'
                    : '<span class="status-pill status-active">ACTIVE</span>'
              }</td>
              <td class="actions-cell">
                <button class="btn btn-sm" onclick="event.stopPropagation();Clients.openProfile('${esc(cl.id)}','${esc(role)}')">View</button>
                ${role === "owner" ? `<button class="btn btn-sm" onclick="event.stopPropagation();Forms.editClient('${esc(cl.id)}')">Edit</button>` : ""}
              </td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>`}
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ============================================================
  // Client Profile Modal
  // ============================================================
  openProfile(cid, role) {
    const cl = clientById(cid);
    if (!cl) return;
    const cards = DATA.cards.filter(c => c.clientId === cid);
    const activeCards = cards.filter(c => !c.archived);
    const invs = DATA.invoices.filter(i => i.clientId === cid);
    const pmts = DATA.payments.filter(p => p.clientId === cid);
    const totalSpent = pmts.reduce((s, p) => s + (p.amount || 0), 0);
    const totalInvoiced = invs.reduce((s, i) => s + (i.amount || 0), 0);
    const pct = cl.creditLimit > 0 ? Math.round((cl.outstanding / cl.creditLimit) * 100) : 0;
    const cls = pct >= 95 ? "danger" : pct >= 80 ? "warn" : "";
    const initials = (cl.name || "??").split(' ').map(w => w[0]).slice(0, 2).join('');
    const subUsers = cl.subUsers || [];

    const html = `
      <div class="modal-header">
        <div>
          <div style="display:flex;align-items:center;gap:14px;">
            <div style="width:54px;height:54px;border-radius:50%;background:var(--color-accent);color:white;display:grid;place-items:center;font-weight:700;font-size:18px;">${esc(initials)}</div>
            <div>
              <h2 class="modal-title">${esc(cl.name)}</h2>
              <div class="modal-subtitle">${esc(cl.code || "")} · ${esc(cl.contact || "")} · ${esc(cl.tier || "")} · Since ${fmtDate(cl.since)}</div>
            </div>
          </div>
        </div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body">
        <div class="stats-grid">
          <div class="stat">
            <span class="stat-icon">💳</span>
            <div class="stat-label">Credit Limit</div>
            <div class="stat-value">${inr(cl.creditLimit)}</div>
          </div>
          <div class="stat">
            <span class="stat-icon">📥</span>
            <div class="stat-label">Outstanding</div>
            <div class="stat-value" style="${pct >= 80 ? 'color:var(--color-danger);' : ''}">${inr(cl.outstanding)}</div>
          </div>
          <div class="stat">
            <span class="stat-icon">📊</span>
            <div class="stat-label">Utilization</div>
            <div class="stat-value">${pct}%</div>
            <div class="credit-meter" style="margin-top:6px;"><div class="credit-meter-fill ${cls}" style="width:${pct}%"></div></div>
          </div>
          <div class="stat">
            <span class="stat-icon">💰</span>
            <div class="stat-label">Lifetime Value</div>
            <div class="stat-value">${inr(totalSpent)}</div>
            <div class="stat-delta">${inr(totalInvoiced)} invoiced</div>
          </div>
        </div>

        <div class="detail-section">
          <h4>Contact</h4>
          <div class="detail-row"><span class="label">Email</span><span class="value">${esc(cl.email || "-")}</span></div>
          <div class="detail-row"><span class="label">Phone</span><span class="value">${esc(cl.phone || "-")}</span></div>
          <div class="detail-row"><span class="label">Address</span><span class="value" style="white-space:pre-line;">${esc(cl.address || "-")}</span></div>
          <div class="detail-row"><span class="label">City</span><span class="value">${esc(cl.city || "-")}</span></div>
          <div class="detail-row"><span class="label">Payment terms</span><span class="value">${esc(cl.terms || "-")}</span></div>
          <div class="detail-row"><span class="label">Status</span><span class="value">${
            cl.status === 'credit-hold'
              ? '<span class="status-pill status-hold">CREDIT HOLD</span>'
              : cl.status === 'suspended'
                ? '<span class="status-pill status-suspended">SUSPENDED</span>'
                : '<span class="status-pill status-active">ACTIVE</span>'
          }</span></div>
        </div>

        ${role === "owner" ? `
        <div style="display:flex;gap:8px;margin-top:12px;padding-top:12px;border-top:1px solid var(--color-border);">
          <button class="btn btn-sm btn-primary" onclick="Forms.editClient('${esc(cl.id)}')">✎ Edit Client</button>
          ${cl.status === 'credit-hold' ? `<button class="btn btn-sm" onclick="Clients.releaseHold('${esc(cl.id)}')">✅ Release from Hold</button>` : ""}
          ${cl.status === 'active' ? `<button class="btn btn-sm btn-danger" style="background:#dc2626;color:#ffffff;border-color:#dc2626;font-weight:600;" onmouseover="this.style.background='#b91c1c';this.style.color='#ffffff';" onmouseout="this.style.background='#dc2626';this.style.color='#ffffff';" onclick="Clients.placeOnHold('${esc(cl.id)}')">🔒 Place on Credit Hold</button>` : ""}
          ${cl.status === 'suspended' ? `<button class="btn btn-sm" onclick="Clients.reactivate('${esc(cl.id)}')">✅ Reactivate</button>` : ""}
          <button class="btn btn-sm" onclick="navigate('client-portal')">👁 View as Client</button>
          <button class="btn btn-sm btn-danger" style="margin-left:auto;background:#ef4444;color:#ffffff;border-color:#ef4444;font-weight:600;" onmouseover="this.style.background='#dc2626';this.style.color='#ffffff';" onmouseout="this.style.background='#ef4444';this.style.color='#ffffff';" onclick="Clients.removeClient('${esc(cl.id)}')">🗑️ Remove Client</button>
        </div>
        ` : ""}

        <div class="detail-section" style="margin-top:16px;">
          <h4>Sub-Users (${subUsers.length})</h4>
          ${subUsers.length === 0
            ? '<div style="font-size:12.5px;color:var(--color-text-muted);">No sub-users invited yet.</div>'
            : subUsers.map(s => `
            <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--color-border);font-size:13px;">
              <div><strong>${esc(s.name)}</strong><div style="font-size:11px;color:var(--color-text-muted);">${esc(s.email || "")}</div></div>
              <span class="label-pill">${esc(s.role || "")}</span>
            </div>
          `).join("")}
        </div>

        <div class="detail-section">
          <h4>Cards (${activeCards.length} active · ${cards.length} total)</h4>
          ${cards.length === 0
            ? '<div style="font-size:12.5px;color:var(--color-text-muted);">No cards linked to this client.</div>'
            : `
          <table class="table">
            <thead><tr><th>Card</th><th>Status</th><th>Budget</th><th>Due</th></tr></thead>
            <tbody>
              ${cards.map(c => {
                const col = (typeof getBoardColumn === "function" && getBoardColumn(c.boardId, c.status))
                         || (typeof statusMeta === "function" && statusMeta(c.status)) || null;
                const color = col?.color || "#6b7280";
                const name = col?.name || c.status || "-";
                return `<tr style="cursor:pointer;" onclick="event.stopPropagation();Kanban.openCard('${esc(c.id)}','${esc(role)}')">
                  <td><strong>${esc(c.id)}</strong> · ${esc(c.title)}</td>
                  <td data-label="Status"><span class="status-pill" style="background:${color}33;color:${color};">${esc(name)}</span></td>
                  <td data-label="Budget">${inr(c.budget)}</td>
                  <td data-label="Due">${fmtDate(c.dueDate) || "-"}</td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>`}
        </div>

        <div class="detail-section">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <h4 style="margin:0;">Invoices (${invs.length})</h4>
            <button class="btn btn-sm btn-primary" onclick="Forms.newInvoice('${esc(cl.id)}')">+ Invoice</button>
          </div>
          ${invs.length === 0
            ? '<div style="font-size:12.5px;color:var(--color-text-muted);">No invoices for this client.</div>'
            : Clients._invoiceMiniTable(invs)}
        </div>

        <div class="detail-section">
          <h4>Payments (${pmts.length})</h4>
          ${pmts.length === 0
            ? '<div style="font-size:12.5px;color:var(--color-text-muted);">No payments recorded.</div>'
            : `
          <table class="table">
            <thead><tr><th>Receipt</th><th>Date</th><th>Invoice</th><th>Mode</th><th>Amount</th></tr></thead>
            <tbody>
              ${pmts.map(p => `<tr>
                <td><strong>${esc(p.id)}</strong></td>
                <td data-label="Date">${fmtDate(p.date)}</td>
                <td data-label="Invoice">${esc(p.invoice || "-")}</td>
                <td data-label="Mode">${esc(p.mode || "-")}</td>
                <td data-label="Amount">${inr(p.amount)}</td>
              </tr>`).join("")}
            </tbody>
          </table>`}
        </div>
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
    document.getElementById("modalBackdrop").hidden = false;
  },

  // ── Inline invoice table (avoids dependency on Finance module) ──
  _invoiceMiniTable(invs) {
    return `
      <table class="table">
        <thead><tr><th>Invoice</th><th>Date</th><th>Due</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead>
        <tbody>
          ${invs.map(i => {
            const bal = (i.amount || 0) - (i.paid || 0);
            const status = String(i.status || "unpaid").toLowerCase();
            return `<tr>
              <td><strong>${esc(i.id)}</strong></td>
              <td data-label="Date">${fmtDate(i.date)}</td>
              <td data-label="Due">${fmtDate(i.dueDate)}</td>
              <td data-label="Amount">${inr(i.amount)}</td>
              <td data-label="Paid">${inr(i.paid)}</td>
              <td data-label="Balance"><strong style="${bal > 0 ? "color:var(--color-danger);" : ""}">${inr(bal)}</strong></td>
              <td data-label="Status"><span class="status-pill status-${esc(status)}">${esc(status.toUpperCase())}</span></td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>`;
  },

  // ============================================================
  // Actions
  // ============================================================
  async releaseHold(clientId) {
    const cl = clientById(clientId);
    if (!cl) return;
    if (!confirm(`Release "${cl.name}" from credit hold?`)) return;
    cl.status = "active";
    if (window.__AURUM_LIVE__ && window.API && isUuid(clientId)) {
      try { await API.clients.update(clientId, { status: "active" }); }
      catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    showToast(`✓ ${cl.name} released from credit hold`);
    closeModal();
    AppState.refresh();
  },

  async placeOnHold(clientId) {
    const cl = clientById(clientId);
    if (!cl) return;
    if (!confirm(`Place "${cl.name}" on credit hold? They won't be able to place new orders.`)) return;
    cl.status = "credit-hold";
    if (window.__AURUM_LIVE__ && window.API && isUuid(clientId)) {
      try { await API.clients.update(clientId, { status: "credit-hold" }); }
      catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    showToast(`🔒 ${cl.name} placed on credit hold`);
    closeModal();
    AppState.refresh();
  },

  async reactivate(clientId) {
    const cl = clientById(clientId);
    if (!cl) return;
    if (!confirm(`Reactivate "${cl.name}"?`)) return;
    cl.status = "active";
    if (window.__AURUM_LIVE__ && window.API && isUuid(clientId)) {
      try { await API.clients.update(clientId, { status: "active" }); }
      catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    showToast(`✓ ${cl.name} reactivated`);
    closeModal();
    AppState.refresh();
  },

  async removeClient(clientId) {
    const cl = clientById(clientId);
    if (!cl) return;
    if (!confirm(`Are you sure you want to remove ${cl.name}?`)) return;

    if (window.__AURUM_LIVE__ && window.API && typeof API.clients.delete === "function" && isUuid(clientId)) {
      try {
        await API.clients.delete(clientId);
      } catch (e) {
        showToast("✗ Could not delete: " + e.message);
        return;
      }
    }

    const idx = DATA.clients.findIndex(c => c.id === clientId);
    if (idx !== -1) DATA.clients.splice(idx, 1);

    (DATA.cards || []).forEach(c => {
      if (c.clientId === clientId) {
        c.clientId = null;
        c.clientName = "Internal";
      }
    });

    closeModal();
    showToast(`✓ Removed client "${cl.name}"`);
    AppState.refresh();
    closeModal();
    AppState.refresh();
  },
};
