/* ===========================================
   Finance Module - Invoices, Payments, Credit
   =========================================== */

const Finance = {
  view: "overview",
  q: "", fStatus: "", fClient: "", fPeriod: "", fSort: "date-desc",
  _searchTimer: null,

  render(role) {
    const sub = AppState.subroute || "overview";
    Finance.view = sub;
    if (sub === "invoices") return Finance.renderInvoices(role);
    if (sub === "payments") return Finance.renderPayments(role);
    if (sub === "memos") return Commerce.renderMemos();
    if (sub === "statements") return Commerce.renderStatements();
    if (sub === "credit")   return Finance.renderCredit(role);
    return Finance.renderOverview(role);
  },

  setFilter(key, val) {
    Finance[key] = val;
    AppState.refresh();
    if (key === "q") Finance._refocus();
  },

  debouncedSearch(val) {
    Finance.q = val;
    clearTimeout(Finance._searchTimer);
    Finance._searchTimer = setTimeout(() => {
      AppState.refresh();
      Finance._refocus();
    }, 250);
  },

  _refocus() {
    setTimeout(() => {
      const inp = document.getElementById("invSearch");
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }, 0);
  },

  // ── Computed helpers ──
  _totalReceivables() {
    return (DATA.computed && DATA.computed.totalReceivables) ||
      DATA.invoices.reduce((s, i) => s + Math.max(0, (i.amount || 0) - (i.paid || 0)), 0);
  },

  _inCalendarMonth(dateValue, year, monthIndex) {
    const key = calendarKey(dateValue);
    if (!key) return false;
    const parts = key.split("-").map(Number);
    return parts[0] === year && parts[1] === monthIndex + 1;
  },

  _mtdRevenue() {
    const now = new Date();
    return DATA.payments
      .filter(p => Finance._inCalendarMonth(p.date, now.getFullYear(), now.getMonth()))
      .reduce((s, p) => s + (p.amount || 0), 0);
  },

  _lastMonthRevenue() {
    const now = new Date();
    const lm = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
    const ly = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
    return DATA.payments
      .filter(p => Finance._inCalendarMonth(p.date, ly, lm))
      .reduce((s, p) => s + (p.amount || 0), 0);
  },

  // The day the balance was actually collected: the latest payment on that invoice.
  _collectionDate(invoice) {
    const keys = (DATA.payments || [])
      .filter(p => p.invoice === invoice.id || p.invoice === invoice.dbId)
      .map(p => calendarKey(p.date))
      .filter(Boolean)
      .sort();
    return keys.length ? keys[keys.length - 1] : "";
  },

  _avgCollectionDays() {
    const spans = [];
    (DATA.invoices || []).forEach(i => {
      if (!((i.paid || 0) >= (i.amount || 0)) || !(i.amount > 0)) return;
      const issue = calendarKey(i.date);
      const paid = Finance._collectionDate(i);
      if (!issue || !paid) return;
      const days = Math.round((parseAppDate(paid) - parseAppDate(issue)) / 86400000);
      if (Number.isFinite(days)) spans.push(Math.max(0, days));
    });
    if (!spans.length) return "-";
    return Math.round(spans.reduce((s, n) => s + n, 0) / spans.length) + " days";
  },

  _overdueInvoices() {
    return DATA.invoices.filter(i =>
      (i.amount || 0) > (i.paid || 0) && isBeforeToday(i.dueDate)
    );
  },

  // Sales tax is calculated on the server (state + local). This is not a GST rate.

  filteredInvoices() {
    let list = DATA.invoices.slice();
    if (Finance.q) {
      const q = Finance.q.toLowerCase();
      list = list.filter(i =>
        (i.id || "").toLowerCase().includes(q) ||
        (i.clientName || "").toLowerCase().includes(q) ||
        (i.description || "").toLowerCase().includes(q) ||
        (i.notes || "").toLowerCase().includes(q)
      );
    }
    if (Finance.fStatus) list = list.filter(i => i.status === Finance.fStatus);
    if (Finance.fClient) list = list.filter(i => i.clientId === Finance.fClient);
    if (Finance.fPeriod) {
      const now = new Date();
      const today = calendarKey(now);
      let start = today;
      let end = today;
      if (Finance.fPeriod === "month") {
        start = today.slice(0, 8) + "01";
      } else if (Finance.fPeriod === "lastmonth") {
        const lastPrev = new Date(now.getFullYear(), now.getMonth(), 0);
        const firstPrev = new Date(lastPrev.getFullYear(), lastPrev.getMonth(), 1);
        start = calendarKey(firstPrev);
        end = calendarKey(lastPrev);
      } else if (Finance.fPeriod === "90d") {
        start = calendarKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 90));
      } else if (Finance.fPeriod === "year") {
        start = now.getFullYear() + "-01-01";
      }
      list = list.filter(i => {
        const d = calendarKey(i.date);
        return d && d >= start && d <= end;
      });
    }
    // Sort
    if (Finance.fSort === "date-desc")   list.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    if (Finance.fSort === "date-asc")    list.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    if (Finance.fSort === "amount-desc") list.sort((a, b) => (b.amount || 0) - (a.amount || 0));
    if (Finance.fSort === "due-asc")     list.sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""));
    return list;
  },

  exportInvoicesCSV() {
    const list = Finance.filteredInvoices();
    if (list.length === 0) { showToast("No invoices to export"); return; }
    const rows = list.map(i => [
      i.id, i.clientName, i.date, i.dueDate, i.amount, i.paid,
      (i.amount || 0) - (i.paid || 0), i.status, i.items || 1,
    ].map(v => Finance._csvCell(v)));
    Exporter.csv("invoices",
      ["Invoice","Client","Date","Due Date","Amount","Paid","Balance","Status","Items"], rows);
    showToast(`✓ Exported ${list.length} invoices`);
  },

  _csvCell(val) {
    const s = String(val == null ? "" : val);
    if (s.includes(",") || s.includes('"') || s.includes("\n"))
      return '"' + s.replace(/"/g, '""') + '"';
    return s;
  },

  // ── Sub-navigation chips ──
  _subNav(active) {
    return `
      <div class="chip-group" style="margin-bottom:18px;">
        <button class="chip ${active==='overview'?'active':''}" onclick="navigateSub('finance','overview')">Overview</button>
        <button class="chip ${active==='invoices'?'active':''}" onclick="navigateSub('finance','invoices')">Invoices</button>
        <button class="chip ${active==='payments'?'active':''}" onclick="navigateSub('finance','payments')">Payments</button>
        <button class="chip ${active==='credit'?'active':''}" onclick="navigateSub('finance','credit')">Credit Limits</button>
      </div>`;
  },

  // ============================================================
  // Invoice Detail Modal
  // ============================================================
  viewInvoice(invoiceId) {
    const i = DATA.invoices.find(x => x.id === invoiceId);
    if (!i) return;
    const cl = clientById(i.clientId);
    const bal = Math.max(0, (i.amount || 0) - (i.paid || 0));
    const isOverdue = bal > 0 && isBeforeToday(i.dueDate);

    document.getElementById("modal").innerHTML = `
      <div class="modal-header">
        <div>
          <h2 class="modal-title">${esc(i.id)}</h2>
          <div class="modal-subtitle">${esc(clientLabel(i.clientId) || i.clientName || "")} · <span class="status-pill status-${i.status}">${i.status.toUpperCase()}</span>${isOverdue ? ' <span style="color:var(--color-danger);font-weight:700;">OVERDUE</span>' : ''}</div>
        </div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body">
        <div class="stats-grid">
          <div class="stat">
            <span class="stat-icon">📄</span>
            <div class="stat-label">Amount</div>
            <div class="stat-value">${inr(i.amount)}</div>
          </div>
          <div class="stat">
            <span class="stat-icon">✅</span>
            <div class="stat-label">Paid</div>
            <div class="stat-value">${inr(i.paid)}</div>
          </div>
          <div class="stat">
            <span class="stat-icon">${bal > 0 ? '📥' : '✓'}</span>
            <div class="stat-label">Balance</div>
            <div class="stat-value" style="${bal > 0 ? 'color:var(--color-danger);' : 'color:var(--color-success);'}">${inr(bal)}</div>
          </div>
        </div>

        <div class="detail-section">
          <h4>Details</h4>
          <div class="detail-row"><span class="label">Client</span><span class="value">${esc(clientLabel(i.clientId) || i.clientName || "")}</span></div>
          ${cl ? `<div class="detail-row"><span class="label">Contact</span><span class="value">${esc(cl.contact || "-")}</span></div>` : ""}
          ${cl ? `<div class="detail-row"><span class="label">Email</span><span class="value">${esc(cl.email || "-")}</span></div>` : ""}
          ${cl ? `<div class="detail-row"><span class="label">Phone</span><span class="value">${esc(cl.phone || "-")}</span></div>` : ""}
          ${cl ? `<div class="detail-row"><span class="label">Address</span><span class="value" style="white-space:pre-line;">${esc(cl.address || "-")}</span></div>` : ""}
          ${cl ? `<div class="detail-row"><span class="label">City</span><span class="value">${esc(cl.city || "-")}</span></div>` : ""}
          <div class="detail-row"><span class="label">Issue date</span><span class="value">${fmtDate(i.date)}</span></div>
          <div class="detail-row"><span class="label">Due date</span><span class="value">${fmtDate(i.dueDate)}${isOverdue ? ' <span style="color:var(--color-danger);font-size:11px;">OVERDUE</span>' : ''}</span></div>
          ${cl ? `<div class="detail-row"><span class="label">Terms</span><span class="value">${esc(cl.terms || "-")}</span></div>` : ""}
          ${i.description ? `<div class="detail-row"><span class="label">Description ${Translate.button(`invDesc_${i.id}`)}</span><span class="value" id="invDesc_${i.id}">${esc(i.description)}</span></div>` : ""}
          ${i.items ? `<div class="detail-row"><span class="label">Items</span><span class="value">${i.items}</span></div>` : ""}
          ${i.notes ? `<div class="detail-row"><span class="label">Notes ${Translate.button(`invNotes_${i.id}`)}</span><span class="value" id="invNotes_${i.id}">${esc(i.notes)}</span></div>` : ""}
        </div>

        ${Finance._productTable(i)}

        ${(i.invoicePhotoUrls || []).length ? `
        <div class="detail-section">
          <h4>Design</h4>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${i.invoicePhotoUrls.map((u, n) => `<img src="${u}" alt="Design ${n + 1}" title="Click to view" onclick="Exporter.viewImage(this.src)" style="width:84px;height:84px;object-fit:cover;border:1px solid var(--color-border);border-radius:8px;cursor:zoom-in;">`).join("")}
          </div>
          <div style="font-size:11px;color:var(--color-text-muted);margin-top:4px;">Click a design to view it</div>
        </div>` : ""}

        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn" onclick="Finance.invoicePDF('${esc(i.id)}')">📄 PDF / Print</button>
          ${bal > 0 ? `<button class="btn btn-primary" onclick="Finance.recordPayFor('${esc(i.id)}')">💳 Record Payment</button>` : ""}
          <button class="btn" onclick="Finance.emailInvoice('${esc(i.id)}')">📧 Email to Client</button>
          <button class="btn" onclick="Finance.shareInvoice('${esc(i.id)}')">🔗 Share Invoice</button>
        </div>
      </div>`;
    document.getElementById("modalBackdrop").hidden = false;
  },

  _productTable(i) {
    const model = Exporter.invoiceFromRecord(i);
    if (!model.items.length) return "";
    const plain = n => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `
      <div class="detail-section">
        <h4>Products</h4>
        <div style="overflow-x:auto;">
          <table class="table">
            <thead><tr><th>#</th><th>Item &amp; Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
            <tbody>
              ${model.items.map((line, n) => `
                <tr>
                  <td>${n + 1}</td>
                  <td>
                    <div style="display:flex;gap:8px;align-items:flex-start;">
                      ${line.image ? `<img src="${esc(line.image)}" alt="" title="Product photo" onclick="Exporter.viewImage(this.src)" style="width:48px;height:48px;object-fit:cover;border-radius:6px;border:1px solid var(--color-border);cursor:zoom-in;" />` : ""}
                      <div><strong>${esc(line.item)}</strong>${line.description ? `<div style="font-size:12px;color:var(--color-text-soft);">${esc(line.description)}</div>` : ""}</div>
                    </div>
                  </td>
                  <td>${esc(String(line.quantity))} ${esc(line.unit || "pcs")}</td>
                  <td>${plain(line.rate)}</td>
                  <td>${plain(line.amount)}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
        <div class="inv-totals">
          <div><span>Sub Total</span><span>${plain(model.subtotal)}</span></div>
          <div><span>Shipping charge</span><span>${plain(model.shipping)}</span></div>
          <div class="grand"><span>Total</span><span>${inr(model.total)}</span></div>
          <div class="grand"><span>Balance Due</span><span>${inr(model.balance)}</span></div>
        </div>
      </div>`;
  },

  async deleteInvoice(invoiceId) {
    const i = (DATA.invoices || []).find(x => x.id === invoiceId);
    if (!i) return;
    if (!confirm(`Delete invoice ${i.id}? This cannot be undone.`)) return;
    if (window.__AURUM_LIVE__ && i.dbId && window.API?.invoices?.delete) {
      try {
        await API.invoices.delete(i.dbId);
      } catch (e) {
        showToast("✗ " + (e.message || "Could not delete invoice"));
        return;
      }
    }
    const balance = Math.max(0, (Number(i.amount) || 0) - (Number(i.paid) || 0));
    const cl = typeof clientById === "function" ? clientById(i.clientId) : null;
    if (cl) cl.outstanding = Math.max(0, (Number(cl.outstanding) || 0) - balance);
    DATA.invoices = DATA.invoices.filter(x => x.id !== invoiceId);
    closeModal();
    showToast(`✓ Invoice ${i.id} deleted`);
    AppState.refresh();
  },

  // Print-ready invoice. Save as PDF from the print dialog and send that file.
  invoicePDF(invoiceId) {
    const i = DATA.invoices.find(x => x.id === invoiceId);
    if (!i) return;
    const model = Exporter.invoiceFromRecord(i);
    Exporter.print(i.id, Exporter.invoiceHtml(model), { bare: true });
  },

  async emailInvoice(invoiceId) {
    const i = DATA.invoices.find(x => x.id === invoiceId);
    if (!i) return;
    if (!(window.__AURUM_LIVE__ && i.dbId && window.API?.invoices?.send)) {
      showToast("Sign in so the invoice PDF can be emailed");
      return;
    }
    try {
      await API.invoices.send(i.dbId);
      showToast(`Invoice ${i.id} emailed with PDF`);
    } catch (err) {
      showToast(err.message);
    }
  },

  // ── Share invoice summary ──
  shareInvoice(invoiceId) {
    const i = DATA.invoices.find(x => x.id === invoiceId);
    if (!i) return;
    const cl = clientById(i.clientId);
    const bal = Math.max(0, (i.amount || 0) - (i.paid || 0));
    const text = `Gateway of Diamonds Invoice: ${i.id}\nClient: ${cl?.name || i.clientName || ""}\nTotal: ${inr(i.amount)}\nBalance Due: ${inr(bal)}\nDue Date: ${fmtDate(i.dueDate)}`;
    if (navigator.share) {
      navigator.share({
        title: `Invoice ${i.id}`,
        text: text,
      }).catch(() => {});
    } else {
      navigator.clipboard.writeText(text).then(() => {
        showToast("✓ Invoice summary copied to clipboard");
      }).catch(() => {
        showToast("✓ Invoice: " + i.id);
      });
    }
  },

  // ── Record payment with invoice preselected ──
  recordPayFor(invoiceId) {
    Forms.newPayment(invoiceId);
  },

  // ============================================================
  // Overview
  // ============================================================
  renderOverview(role) {
    const totalReceivables = Finance._totalReceivables();
    const mtdRevenue = Finance._mtdRevenue();
    const lastMonthRevenue = Finance._lastMonthRevenue();
    const revenueDelta = lastMonthRevenue > 0 ? Math.round(((mtdRevenue - lastMonthRevenue) / lastMonthRevenue) * 100) : null;
    const overdue = Finance._overdueInvoices();
    const overdueAmt = overdue.reduce((s, i) => s + Math.max(0, (i.amount || 0) - (i.paid || 0)), 0);
    const avgCollection = Finance._avgCollectionDays();
    const clientsOnHold = DATA.clients.filter(c => c.status === "credit-hold").length;

    // Aging buckets (only unpaid invoices)
    const today = new Date();
    const aging = { "0-30": 0, "31-60": 0, "61-90": 0, "90+": 0 };
    DATA.invoices.filter(i => (i.paid || 0) < (i.amount || 0)).forEach(i => {
      const due = parseAppDate(i.dueDate);
      const days = due ? Math.round((parseAppDate(today) - due) / 86400000) : 0;
      const owed = (i.amount || 0) - (i.paid || 0);
      if (days <= 30)       aging["0-30"] += owed;
      else if (days <= 60)  aging["31-60"] += owed;
      else if (days <= 90)  aging["61-90"] += owed;
      else                  aging["90+"] += owed;
    });
    const totalAging = Object.values(aging).reduce((s, v) => s + v, 0);

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Finance Overview</h1>
          <div class="page-sub">Money in, money out, credit health</div>
        </div>
        <div class="page-actions">
          <button class="btn" onclick="Finance.exportInvoicesCSV()">📥 Export</button>
          <button class="btn btn-primary" onclick="Forms.newInvoice()">+ New Invoice</button>
        </div>
      </div>

      ${Finance._subNav("overview")}

      <div class="stats-grid">
        <div class="stat">
          <span class="stat-icon">📥</span>
          <div class="stat-label">Total Outstanding</div>
          <div class="stat-value">${inr(totalReceivables)}</div>
          <div class="stat-delta down">${overdue.length} overdue (${inr(overdueAmt)})</div>
        </div>
        <div class="stat">
          <span class="stat-icon">💰</span>
          <div class="stat-label">Collected (MTD)</div>
          <div class="stat-value">${inr(mtdRevenue)}</div>
          ${revenueDelta != null ? `<div class="stat-delta ${revenueDelta >= 0 ? 'up' : 'down'}">${revenueDelta >= 0 ? '▲' : '▼'} ${Math.abs(revenueDelta)}% vs last month</div>` : ""}
        </div>
        <div class="stat">
          <span class="stat-icon">📅</span>
          <div class="stat-label">Avg. Collection Period</div>
          <div class="stat-value">${avgCollection}</div>
        </div>
        <div class="stat">
          <span class="stat-icon">🚫</span>
          <div class="stat-label">Credit on Hold</div>
          <div class="stat-value">${clientsOnHold}</div>
          <div class="stat-delta down">${clientsOnHold === 1 ? 'Customer' : 'Customers'}</div>
        </div>
      </div>

      <div class="row-2">
        <div class="card">
          <div class="card-title">Aging Receivables</div>
          ${Object.entries(aging).map(([bucket, amt]) => {
            const pct = totalAging > 0 ? (amt / totalAging * 100) : 0;
            const color = bucket === "0-30" ? "var(--color-success)" :
                          bucket === "31-60" ? "var(--color-info)" :
                          bucket === "61-90" ? "var(--color-warning)" : "var(--color-danger)";
            return `
              <div class="bar-row" style="grid-template-columns:90px 1fr 120px;">
                <div class="bar-name">${bucket} days</div>
                <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${color};"></div></div>
                <div class="bar-value">${inr(amt)}</div>
              </div>`;
          }).join("")}
          <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--color-border);font-size:13px;">
            <strong>Total outstanding:</strong> ${inr(totalAging)}
          </div>
        </div>
        <div class="card">
          <div class="card-title">Credit Hold Alerts</div>
          ${(() => {
            const alerts = DATA.clients.filter(c => c.creditLimit > 0 && (c.outstanding / c.creditLimit) >= 0.80);
            if (alerts.length === 0) return '<div class="empty"><div class="empty-icon">✓</div>All clients within credit limits</div>';
            return alerts.map(cl => {
              const pct = Math.round((cl.outstanding / cl.creditLimit) * 100);
              return `
              <div class="notif ${pct < 100 ? 'unread' : ''}" style="border-left-color:${pct >= 100 ? 'var(--color-danger)' : 'var(--color-warning)'};">
                <span style="font-size:18px;">${pct >= 100 ? '🚫' : '⚠️'}</span>
                <div>
                  <div><strong>${esc(clientLabel(cl.id))}</strong> at ${pct}% of credit limit</div>
                  <div class="notif-time">${inr(cl.outstanding)} of ${inr(cl.creditLimit)}${pct >= 100 ? ' · Orders blocked' : ''}</div>
                </div>
              </div>`;
            }).join("");
          })()}
        </div>
      </div>

      ${overdue.length > 0 ? `
      <div class="card" style="margin-top:18px;border-left:3px solid var(--color-danger);">
        <div class="card-title" style="color:var(--color-danger);">⚠ Overdue Invoices (${overdue.length})</div>
        <div class="scroll-list">${Finance.invoiceTable(overdue, role, true)}</div>
      </div>` : ""}

      <div class="card" style="margin-top:18px;">
        <div class="card-title">Recent Invoices</div>
        <div class="scroll-list">${Finance.invoiceTable(DATA.invoices.slice(-6).reverse(), role)}</div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ============================================================
  // Invoices
  // ============================================================
  renderInvoices(role) {
    const list = Finance.filteredInvoices();

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Invoices</h1>
          <div class="page-sub">${list.length} of ${DATA.invoices.length} invoices · ${inr(Finance._totalReceivables())} outstanding</div>
        </div>
        <div class="page-actions">
          <button class="btn" onclick="Finance.exportInvoicesCSV()">📥 Export Excel</button>
          <button class="btn btn-primary" onclick="Forms.newInvoice()">+ New Invoice</button>
        </div>
      </div>

      ${Finance._subNav("invoices")}

      <div class="toolbar">
        <input id="invSearch" placeholder="Search invoice ID / client..." value="${esc(Finance.q)}" oninput="Finance.debouncedSearch(this.value)" />
        <select onchange="Finance.setFilter('fStatus', this.value)">
          <option value="">All status</option>
          ${["paid","unpaid","partial","overdue"].map(s =>
            `<option value="${s}" ${Finance.fStatus===s?'selected':''}>${s.charAt(0).toUpperCase()+s.slice(1)} (${DATA.invoices.filter(i=>i.status===s).length})</option>`
          ).join("")}
        </select>
        <select onchange="Finance.setFilter('fClient', this.value)">
          <option value="">All clients</option>
          ${DATA.clients.map(c => `<option value="${esc(c.id)}" ${Finance.fClient===c.id?'selected':''}>${esc(clientLabel(c.id))}</option>`).join("")}
        </select>
        <select onchange="Finance.setFilter('fPeriod', this.value)">
          <option value="">All time</option>
          <option value="90d" ${Finance.fPeriod==='90d'?'selected':''}>Last 90 days</option>
          <option value="month" ${Finance.fPeriod==='month'?'selected':''}>This month</option>
          <option value="lastmonth" ${Finance.fPeriod==='lastmonth'?'selected':''}>Last month</option>
          <option value="year" ${Finance.fPeriod==='year'?'selected':''}>This year</option>
        </select>
        <select onchange="Finance.setFilter('fSort', this.value)">
          <option value="date-desc" ${Finance.fSort==='date-desc'?'selected':''}>Newest first</option>
          <option value="date-asc" ${Finance.fSort==='date-asc'?'selected':''}>Oldest first</option>
          <option value="amount-desc" ${Finance.fSort==='amount-desc'?'selected':''}>Highest amount</option>
          <option value="due-asc" ${Finance.fSort==='due-asc'?'selected':''}>Due date ↑</option>
        </select>
      </div>

      ${list.length === 0
        ? '<div class="empty"><div class="empty-icon">🔍</div>No invoices match your filters</div>'
        : `<div class="finance-invoice-wrap">${Finance.invoiceTable(list, role, true)}</div>`}
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ── Shared invoice table ──
  invoiceTable(invs, role, full = false) {
    if (!invs || invs.length === 0) return '<div class="empty">No invoices to show</div>';
    return `
      <table class="table">
        <thead><tr>
          <th>Invoice</th><th>Client</th><th>Date</th><th>Due Date</th>
          <th>Amount</th><th>Paid</th><th>Balance</th><th>Status</th>
          ${full ? '<th></th>' : ''}
        </tr></thead>
        <tbody>
          ${invs.map(i => {
            const balance = Math.max(0, (i.amount || 0) - (i.paid || 0));
            const isOverdue = balance > 0 && isBeforeToday(i.dueDate);
            return `<tr>
              <td><strong style="color:var(--color-primary);">${esc(i.id)}</strong></td>
              <td data-label="Client">${esc(clientLabel(i.clientId) || i.clientName || "")}</td>
              <td data-label="Date">${fmtDate(i.date)}</td>
              <td data-label="Due Date">${fmtDate(i.dueDate)}${isOverdue ? ' <span style="color:var(--color-danger);font-size:10px;">OVERDUE</span>' : ''}</td>
              <td data-label="Amount">${inr(i.amount)}</td>
              <td data-label="Paid">${inr(i.paid)}</td>
              <td data-label="Balance"><strong style="${balance > 0 ? 'color:var(--color-danger);' : ''}">${inr(balance)}</strong></td>
              <td data-label="Status"><span class="status-pill status-${i.status}">${(i.status || "").toUpperCase()}</span></td>
              ${full ? `<td class="actions-cell">
                <button class="btn btn-sm" onclick="Finance.viewInvoice('${esc(i.id)}')">View</button>
                <button class="btn btn-sm" onclick="Finance.invoicePDF('${esc(i.id)}')">PDF</button>
                ${balance > 0 ? `<button class="btn btn-sm btn-primary" onclick="Finance.recordPayFor('${esc(i.id)}')">Pay</button>` : ''}
                <button class="btn btn-sm btn-danger" onclick="Finance.deleteInvoice('${esc(i.id)}')">Delete</button>
              </td>` : ''}
            </tr>`;
          }).join("")}
        </tbody>
      </table>`;
  },

  // ============================================================
  // Payments
  // ============================================================
  renderPayments(role) {
    const totalCollected = DATA.payments.reduce((s, p) => s + (p.amount || 0), 0);

    // Mode breakdown
    const modes = ["Bank Transfer", "UPI", "Cash", "Cheque", "Online Gateway", "Card"];
    const modeStats = modes.map(mode => ({
      mode,
      amount: DATA.payments.filter(p => p.mode === mode).reduce((s, p) => s + (p.amount || 0), 0),
      count: DATA.payments.filter(p => p.mode === mode).length,
    })).filter(m => m.count > 0);

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Payments &amp; Receipts</h1>
          <div class="page-sub">${DATA.payments.length} payment(s) · ${inr(totalCollected)} total collected</div>
        </div>
        <div class="page-actions">
          <button class="btn" onclick="Finance.reconcile()">🔄 Reconcile</button>
          <button class="btn btn-primary" onclick="Forms.newPayment()">+ Record Payment</button>
        </div>
      </div>

      ${Finance._subNav("payments")}

      <div class="stats-grid">
        ${modeStats.slice(0, 4).map(m => `
          <div class="stat">
            <span class="stat-icon">${m.mode === 'Cash' ? '💵' : m.mode === 'UPI' ? '📱' : m.mode === 'Bank Transfer' ? '🏦' : m.mode === 'Cheque' ? '📝' : '💳'}</span>
            <div class="stat-label">${esc(m.mode)}</div>
            <div class="stat-value" style="font-size:18px;">${inr(m.amount)}</div>
            <div class="stat-delta">${m.count} payment(s)</div>
          </div>
        `).join("")}
      </div>

      ${DATA.payments.length === 0
        ? '<div class="empty"><div class="empty-icon">💳</div>No payments recorded yet. <button class="btn btn-primary" onclick="Forms.newPayment()">Record first payment</button></div>'
        : `
      <div class="scroll-list">
      <table class="table">
        <thead><tr>
          <th>Receipt</th><th>Date</th><th>Client</th><th>Invoice</th>
          <th>Mode</th><th>Amount</th><th></th>
        </tr></thead>
        <tbody>
          ${DATA.payments.slice().reverse().map(p => `
            <tr>
              <td><strong style="color:var(--color-primary);">${esc(p.id)}</strong></td>
              <td data-label="Date">${fmtDate(p.date)}</td>
              <td data-label="Client">${esc(clientLabel(p.clientId) || p.clientName || "")}</td>
              <td data-label="Invoice">${esc(p.invoice || "-")}</td>
              <td data-label="Mode">${esc(p.mode || "-")}</td>
              <td data-label="Amount"><strong>${inr(p.amount)}</strong></td>
              <td class="actions-cell">
                ${Finance._proofLink(p)}
                <button class="btn btn-sm" onclick="Finance.receiptPDF('${esc(p.id)}')">📄 Receipt</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
      </div>`}
    `;
    document.getElementById("content").innerHTML = html;
  },

  _proofLink(p) {
    const fromNotes = (String(p.notes || "").match(/https?:\/\/\S+/) || [])[0] || "";
    const url = (p.screenshots && p.screenshots[0]) || fromNotes;
    if (!url) return "";
    return `<a class="btn btn-sm" href="${esc(url)}" target="_blank" rel="noopener">🧾 Receipt photo</a>`;
  },

  // ── Printable payment receipt ──
  receiptPDF(paymentId) {
    const p = DATA.payments.find(x => x.id === paymentId);
    if (!p) return;
    const cl = clientById(p.clientId);
    const inv = DATA.invoices.find(i => i.id === p.invoice);
    const invBal = inv ? (inv.amount || 0) - (inv.paid || 0) : null;

    Exporter.print("Receipt " + p.id, `
      <h1>Payment Receipt <span class="pill">${p.id}</span></h1>
      <div class="muted">Date: ${fmtDate(p.date)}</div>
      <table>
        <tr><th>Received from</th><td>${cl?.name || p.clientName || "-"}</td></tr>
        <tr><th>Against invoice</th><td>${p.invoice || "-"}${inv ? ` · ${inr(inv.amount)}` : ""}</td></tr>
        <tr><th>Payment mode</th><td>${p.mode || "-"}</td></tr>
        <tr><th class="total">Amount received</th><td class="total">${inr(p.amount)}</td></tr>
        ${invBal != null ? `<tr><th>Invoice balance after payment</th><td>${inr(invBal)}</td></tr>` : ""}
      </table>
      <div class="muted">Thank you for your payment. This is a computer-generated receipt.</div>
    `);
  },

  // ============================================================
  // Reconciliation
  // ============================================================
  reconcile() {
    const matched = [], unmatchedPayments = [], openInvoices = [];
    for (const p of DATA.payments) {
      const inv = p.invoice ? DATA.invoices.find(i => i.id === p.invoice) : null;
      if (inv) matched.push({ p, inv });
      else unmatchedPayments.push(p);
    }
    for (const i of DATA.invoices) {
      if ((i.paid || 0) < (i.amount || 0)) openInvoices.push(i);
    }

    document.getElementById("modal").innerHTML = `
      <div class="modal-header">
        <div><h2 class="modal-title">🔄 Reconciliation</h2><div class="modal-subtitle">Payments matched against invoices</div></div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body">
        <div class="stats-grid">
          <div class="stat">
            <span class="stat-icon">✅</span>
            <div class="stat-label">Matched payments</div>
            <div class="stat-value" style="color:var(--color-success);">${matched.length}</div>
          </div>
          <div class="stat">
            <span class="stat-icon">${unmatchedPayments.length > 0 ? '⚠️' : '✅'}</span>
            <div class="stat-label">Unmatched payments</div>
            <div class="stat-value" style="color:${unmatchedPayments.length ? 'var(--color-danger)' : 'var(--color-success)'};">${unmatchedPayments.length}</div>
          </div>
          <div class="stat">
            <span class="stat-icon">📄</span>
            <div class="stat-label">Open invoices</div>
            <div class="stat-value">${openInvoices.length}</div>
          </div>
        </div>

        ${unmatchedPayments.length ? `
        <div class="detail-section">
          <h4>⚠ Unmatched payments</h4>
          ${unmatchedPayments.map(p => `
            <div style="padding:8px 0;border-bottom:1px solid var(--color-border);font-size:13px;">
              <strong>${esc(p.id)}</strong> · ${inr(p.amount)} · ${esc(p.mode || "")} - no invoice "${esc(p.invoice || "")}" found
            </div>`).join("")}
        </div>` : ""}

        <div class="detail-section">
          <h4>Open invoices (balance due)</h4>
          ${openInvoices.length === 0
            ? '<div style="color:var(--color-success);font-size:13px;">All invoices fully paid 🎉</div>'
            : openInvoices.map(i => `
              <div style="padding:8px 0;border-bottom:1px solid var(--color-border);font-size:13px;display:flex;justify-content:space-between;">
                <span><strong>${esc(i.id)}</strong> · ${esc(clientLabel(i.clientId) || i.clientName || "")}</span>
                <strong>${inr((i.amount || 0) - (i.paid || 0))}</strong>
              </div>`).join("")}
        </div>

        <button class="btn" onclick="Finance.exportReconciliation()">📥 Export reconciliation CSV</button>
      </div>`;
    document.getElementById("modalBackdrop").hidden = false;
  },

  exportReconciliation() {
    const matched = [], openInvoices = [];
    for (const p of DATA.payments) {
      const inv = p.invoice ? DATA.invoices.find(i => i.id === p.invoice) : null;
      matched.push(["Matched", p.id, p.clientName || "", p.amount, inv ? "→ " + inv.id : "No invoice match"]);
    }
    for (const i of DATA.invoices) {
      if ((i.paid || 0) < (i.amount || 0))
        openInvoices.push(["Open invoice", i.id, i.clientName || "", (i.amount || 0) - (i.paid || 0), "Balance due"]);
    }
    const rows = [...matched, ...openInvoices].map(r => r.map(v => Finance._csvCell(v)));
    Exporter.csv("reconciliation", ["Type","Ref","Client","Amount","Note"], rows);
    showToast("✓ Reconciliation exported");
  },

  // ============================================================
  // Credit Limits
  // ============================================================
  exportCreditCSV() {
    const rows = DATA.clients.map(c => {
      const pct = c.creditLimit > 0 ? Math.round((c.outstanding / c.creditLimit) * 100) : 0;
      return [c.code, c.name, c.tier, c.creditLimit, c.outstanding,
        Math.max(0, c.creditLimit - c.outstanding), pct + "%", c.terms, c.status]
        .map(v => Finance._csvCell(v));
    });
    Exporter.csv("credit-utilization",
      ["Code","Client","Tier","Credit Limit","Outstanding","Available","Utilization","Terms","Status"], rows);
    showToast("✓ Credit utilization report exported");
  },

  // ── Owner override: release a credit-held client ──
  async approveException(clientId) {
    const cl = clientById(clientId);
    if (!cl) return;
    const reason = prompt(
      `Approve orders for ${cl.name} despite exceeding the credit limit?\nEnter a reason (logged in the audit trail):`,
      "Long-standing client - payment expected this week"
    );
    if (reason === null || !reason.trim()) return;
    cl.status = "active";
    if (window.__AURUM_LIVE__ && window.API && isUuid(clientId)) {
      try { await API.clients.update(clientId, { status: "active" }); }
      catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    showToast(`✓ ${cl.name} released from credit hold (exception: ${reason.trim().slice(0, 50)})`);
    AppState.refresh();
  },

  renderCredit(role) {
    if (role !== "owner") {
      document.getElementById("content").innerHTML = `
        <div class="empty" style="margin-top:40px;">
          <div class="empty-icon">🔒</div>
          <div style="font-weight:600;margin-bottom:6px;">Credit Limits restricted</div>
          <div style="font-size:13px;color:var(--color-text-soft);max-width:420px;margin:0 auto;">
            Customer credit profiles are visible only to the Owner. Sales can see credit utilization warnings on their cards, but cannot view the full ledger.
          </div>
        </div>`;
      return;
    }

    const held = DATA.clients.filter(c => c.status === "credit-hold");
    const automations = DATA.automations || [];

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Credit Limit Management</h1>
          <div class="page-sub">Per-customer credit limits, terms, and hold status</div>
        </div>
        <div class="page-actions">
          <button class="btn" onclick="Finance.exportCreditCSV()">📥 Credit utilization report</button>
        </div>
      </div>

      ${Finance._subNav("credit")}

      <div class="owner-only" style="margin-bottom:18px;">
        <div class="owner-only-label">🔒 Owner-only · Credit limit changes are logged in the audit trail</div>
        Use this view to set, revise, or override credit limits. Sales can view but not modify.
      </div>

      <table class="table">
        <thead><tr>
          <th>Client</th><th>Tier</th><th>Credit Limit</th><th>Outstanding</th>
          <th>Available</th><th>Utilization</th><th>Terms</th><th>Status</th><th></th>
        </tr></thead>
        <tbody>
          ${DATA.clients.map(cl => {
            const pct = cl.creditLimit > 0 ? Math.round((cl.outstanding / cl.creditLimit) * 100) : 0;
            const available = Math.max(0, cl.creditLimit - cl.outstanding);
            const cls = pct >= 95 ? "danger" : (pct >= 80 ? "warn" : "");
            return `<tr>
              <td><strong>${esc(cl.name)}</strong><div style="font-size:11px;color:var(--color-text-muted);">${esc(cl.code || "")}</div></td>
              <td data-label="Tier"><span class="label-pill">${esc(cl.tier || "-")}</span></td>
              <td data-label="Credit Limit">${inr(cl.creditLimit)}</td>
              <td data-label="Outstanding">${inr(cl.outstanding)}</td>
              <td data-label="Available"><strong style="color:${available > 0 ? 'var(--color-success)' : 'var(--color-danger)'};">${inr(available)}</strong></td>
              <td data-label="Utilization">
                <div style="display:flex;align-items:center;gap:8px;">
                  <div class="credit-meter" style="width:80px;margin:0;"><div class="credit-meter-fill ${cls}" style="width:${pct}%"></div></div>
                  <span style="font-size:11px;font-weight:600;">${pct}%</span>
                </div>
              </td>
              <td data-label="Terms">${esc(cl.terms || "-")}</td>
              <td data-label="Status">${
                cl.status === 'credit-hold'
                  ? '<span class="status-pill status-hold">CREDIT HOLD</span>'
                  : cl.status === 'suspended'
                    ? '<span class="status-pill status-suspended">SUSPENDED</span>'
                    : '<span class="status-pill status-active">ACTIVE</span>'
              }</td>
              <td class="actions-cell"><button class="btn btn-sm" onclick="Forms.editClient('${esc(cl.id)}')">Edit limit</button></td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>

      <div class="card" style="margin-top:18px;">
        <div class="card-title">Credit Hold - Active Orders Blocked (${held.length})</div>
        ${held.length === 0
          ? '<div class="empty"><div class="empty-icon">✓</div>No clients on credit hold</div>'
          : held.map(cl => {
            const over = Math.max(0, cl.outstanding - cl.creditLimit);
            return `
            <div class="notif">
              <span style="font-size:18px;">🚫</span>
              <div style="flex:1;">
                <div><strong>${esc(clientLabel(cl.id))}</strong> - new orders are blocked (credit hold)</div>
                <div class="notif-time">Outstanding ${inr(cl.outstanding)} of ${inr(cl.creditLimit)} limit${over > 0 ? ` · Needs to pay at least ${inr(over)}` : ""} - or Owner can override</div>
                <div style="margin-top:6px;display:flex;gap:6px;">
                  <button class="btn btn-sm btn-primary" onclick="Finance.approveException('${esc(cl.id)}')">Approve as exception</button>
                  <button class="btn btn-sm" onclick="Forms.editClient('${esc(cl.id)}')">Update limit</button>
                </div>
              </div>
            </div>`;
          }).join("")}
      </div>

      ${automations.length > 0 ? `
      <div class="card" style="margin-top:18px;">
        <div class="card-title">Auto-enforcement Rules (Active)</div>
        ${automations.filter(a => (a.trigger || "").toLowerCase().includes("credit") || (a.trigger || "").toLowerCase().includes("payment")).map(a => `
          <div style="display:flex;gap:12px;padding:10px 0;border-bottom:1px solid var(--color-border);font-size:13px;align-items:center;">
            <span style="color:var(--color-success);font-size:16px;">●</span>
            <div style="flex:1;">
              <strong>When:</strong> ${esc(a.trigger)}<br>
              <span style="color:var(--color-text-soft);font-size:12px;">${esc(a.action)}</span>
            </div>
            <label style="font-size:11px;color:var(--color-success);">ACTIVE</label>
          </div>
        `).join("") || '<div class="empty">No credit/payment automations configured</div>'}
      </div>` : ""}
    `;
    document.getElementById("content").innerHTML = html;
  },
};