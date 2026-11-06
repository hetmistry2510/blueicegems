/* Quotes, credit memos, statements, shipping, jewelry floor, and top-bar search. */

const Commerce = {
  floorTab: "rates",

  async _get(loader) {
    try { return await loader(); }
    catch (err) { return { error: err.message || String(err) }; }
  },

  shell(title, sub, actions, body) {
    document.getElementById("content").innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">${title}</h1>
          <div class="page-sub">${sub}</div>
        </div>
        <div class="page-actions">${actions || ""}</div>
      </div>
      ${body}`;
  },

  note(error) {
    if (!error) return "";
    return `<div class="card" style="border-left:3px solid var(--color-danger);margin-bottom:14px;">${esc(error)}</div>`;
  },

  async renderQuotes() {
    Commerce.shell("Quotes", "An estimate becomes an order, then an invoice.",
      `<button class="btn btn-primary" onclick="Commerce.newQuote()">New estimate</button>`,
      `<div id="commerceBody">Loading estimates…</div>`);
    const res = await Commerce._get(() => API.commerce.quotes());
    const quotes = res.quotes || [];
    const body = document.getElementById("commerceBody");
    if (!body) return;
    body.innerHTML = Commerce.note(res.error) + (quotes.length ? `
      <div class="card" style="overflow-x:auto;">
        <table class="table">
          <thead><tr><th>Estimate</th><th>Client</th><th>Status</th><th class="right">Total</th><th></th></tr></thead>
          <tbody>${quotes.map(q => `
            <tr>
              <td><strong>${esc(q.quote_number)}</strong></td>
              <td>${esc(q.client?.name || "")}</td>
              <td><span class="pill">${esc(q.status)}</span></td>
              <td class="right">${inr(q.total)}</td>
              <td style="white-space:nowrap;">
                <button class="btn btn-sm" onclick="Commerce.acceptQuote('${q.id}')">${q.card_id ? "Edit order" : "Make order"}</button>
                <button class="btn btn-sm btn-primary" onclick="Commerce.invoiceQuote('${q.id}')">Invoice</button>
              </td>
            </tr>`).join("")}</tbody>
        </table>
      </div>` : `<div class="empty"><div class="empty-icon">📝</div>No estimates yet</div>`);
  },

  newQuote() {
    const clients = (DATA.clients || []).map(c => `<option value="${esc(c.id)}">${esc(c.name || c.code)}</option>`).join("");
    document.getElementById("modal").innerHTML = `
      <div class="modal-header"><div><h2 class="modal-title">New estimate</h2></div><button class="modal-close" onclick="closeModal()">×</button></div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-field"><label>Client</label><select id="q_client">${clients}</select></div>
          <div class="form-field"><label>Ship-to state</label><input id="q_state" maxlength="2" placeholder="NY" /></div>
          <div class="form-field"><label>ZIP</label><input id="q_zip" placeholder="10001" /></div>
          <div class="form-field"><label>Valid until</label><input id="q_until" type="date" /></div>
          <div class="form-field full"><label>Line description</label><input id="q_desc" placeholder="14K yellow gold ring" /></div>
          <div class="form-field"><label>Qty</label><input id="q_qty" type="number" value="1" min="1" /></div>
          <div class="form-field"><label>Unit price USD</label><input id="q_price" type="number" min="0" step="0.01" /></div>
        </div>
        <div style="display:flex;gap:8px;margin-top:14px;">
          <button class="btn btn-primary" onclick="Commerce.saveQuote()">Save estimate</button>
          <button class="btn" onclick="closeModal()">Cancel</button>
        </div>
      </div>`;
    document.getElementById("modalBackdrop").hidden = false;
  },

  async saveQuote() {
    try {
      await API.commerce.createQuote({
        clientId: document.getElementById("q_client").value,
        shipState: document.getElementById("q_state").value,
        shipPostal: document.getElementById("q_zip").value,
        validUntil: document.getElementById("q_until").value || undefined,
        items: [{
          description: document.getElementById("q_desc").value,
          quantity: Number(document.getElementById("q_qty").value || 1),
          unitPrice: Number(document.getElementById("q_price").value || 0),
        }],
      });
      closeModal();
      showToast("Estimate saved with sales tax");
      Commerce.renderQuotes();
    } catch (err) { showToast(err.message); }
  },

  async sendQuote(id) { try { await API.commerce.sendQuote(id); showToast("Estimate emailed"); Commerce.renderQuotes(); } catch (e) { showToast(e.message); } },
  async acceptQuote(id) {
    try {
      const r = await API.commerce.acceptQuote(id);
      let card = null;
      if (r.card && typeof mapApiCardToLocal === "function" && typeof upsertMappedCard === "function") {
        // Map the saved order, then keep photos, comments, and checklists
        // already on the board. A bare card row used to replace them with [].
        card = upsertMappedCard(mapApiCardToLocal(r.card));
      }
      if (!card) card = (DATA.cards || []).find(c => (r.code && c.id === r.code) || (r.cardId && c.dbId === r.cardId && !c.sourceCardId));
      if (!card) {
        showToast("Order " + (r.code || "saved") + ". Open it from the board to edit.");
        Commerce.renderQuotes();
        return;
      }
      showToast("Order " + (card.id || "saved") + ". Change the title, photo, or details, then it saves.");
      if (window.Kanban) {
        Kanban.view = "board";
        Kanban.currentBoardId = card.boardId;
      }
      navigate("kanban");
      BoardView.openCardDetail(card.id, AppState.role);
    } catch (e) { showToast(e.message); }
  },
  async invoiceQuote(id) { try { const r = await API.commerce.invoiceQuote(id); showToast("Invoice " + (r.invoice?.invoice_number || "created")); Commerce.renderQuotes(); } catch (e) { showToast(e.message); } },

  async renderMemos() {
    Commerce.shell("Credit memos", "Returns and price adjustments on an invoice.",
      `<button class="btn btn-primary" onclick="Commerce.refundPrompt()">Issue credit</button>`,
      `<div id="commerceBody">Loading…</div>`);
    const res = await Commerce._get(() => API.commerce.memos());
    const memos = res.memos || [];
    const body = document.getElementById("commerceBody");
    if (!body) return;
    body.innerHTML = Commerce.note(res.error) + (memos.length ? `
      <div class="card" style="overflow-x:auto;"><table class="table">
        <thead><tr><th>Memo</th><th>Invoice</th><th>Client</th><th class="right">Credit</th><th class="right">Cash returned</th><th>Reason</th></tr></thead>
        <tbody>${memos.map(m => `<tr>
          <td>${esc(m.memo_number)}</td>
          <td>${esc(m.invoice?.invoice_number || "")}</td>
          <td>${esc(m.client?.name || "")}</td>
          <td class="right">${inr(m.amount)}</td>
          <td class="right">${inr(m.cash_refund || 0)}</td>
          <td>${esc(m.reason || "")}</td>
        </tr>`).join("")}</tbody>
      </table></div>` : `<div class="empty"><div class="empty-icon">↩</div>No credit memos yet</div>`);
  },

  refundPrompt() {
    const invoices = (DATA.invoices || []).filter(i => i.dbId);
    const opts = invoices.map(i => `<option value="${esc(i.dbId)}">${esc(i.id)} · balance ${inr((i.amount || 0) - (i.paid || 0))}</option>`).join("");
    document.getElementById("modal").innerHTML = `
      <div class="modal-header"><div><h2 class="modal-title">Credit memo</h2></div><button class="modal-close" onclick="closeModal()">×</button></div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-field full"><label>Invoice</label><select id="cm_inv">${opts}</select></div>
          <div class="form-field"><label>Credit amount</label><input id="cm_amt" type="number" min="0" step="0.01" /></div>
          <div class="form-field"><label>Cash already returned</label><input id="cm_cash" type="number" min="0" step="0.01" value="0" /></div>
          <div class="form-field full"><label>Reason</label><input id="cm_reason" placeholder="Return, resize, or price adjustment" /></div>
        </div>
        <button class="btn btn-primary" style="margin-top:12px;" onclick="Commerce.submitRefund()">Save</button>
      </div>`;
    document.getElementById("modalBackdrop").hidden = false;
  },

  async submitRefund() {
    try {
      await API.commerce.refund(document.getElementById("cm_inv").value, {
        amount: Number(document.getElementById("cm_amt").value),
        cashRefund: Number(document.getElementById("cm_cash").value || 0),
        reason: document.getElementById("cm_reason").value,
      });
      closeModal();
      showToast("Credit memo saved");
      Commerce.renderMemos();
    } catch (e) { showToast(e.message); }
  },

  async renderStatements() {
    Commerce.shell("Statements", "A monthly record of what the client was billed, what they paid, and what is still due. Email is off until a mail domain is connected.",
      "",
      `<div id="commerceBody">Loading…</div>`);
    const res = await Commerce._get(() => API.commerce.statements());
    const rows = res.statements || [];
    const body = document.getElementById("commerceBody");
    if (!body) return;
    body.innerHTML = Commerce.note(res.error) + (rows.length ? `
      <div class="card" style="overflow-x:auto;"><table class="table">
        <thead><tr><th>Statement</th><th>Client</th><th>Period</th><th class="right">Opening</th><th class="right">Billed</th><th class="right">Paid</th><th class="right">Still due</th></tr></thead>
        <tbody>${rows.map(s => `<tr>
          <td>${esc(s.statement_number)}</td>
          <td>${esc(s.client?.name || "")}</td>
          <td>${esc(s.period_start)} – ${esc(s.period_end)}</td>
          <td class="right">${inr(s.opening_balance)}</td>
          <td class="right">${inr(s.charges)}</td>
          <td class="right">${inr(s.payments)}</td>
          <td class="right"><strong>${inr(s.closing_balance)}</strong></td>
        </tr>`).join("")}</tbody>
      </table></div>` : `<div class="empty"><div class="empty-icon">📬</div>No statements yet</div>`);
  },

  async renderShipping() {
    Commerce.shell("Shipping", "UPS, FedEx, and USPS tracking, then a shipped note to the client.",
      `<button class="btn btn-primary" onclick="Commerce.newShipment()">Mark shipped</button>`,
      `<div id="commerceBody">Loading…</div>`);
    const res = await Commerce._get(() => API.commerce.shipments());
    const rows = res.shipments || [];
    const body = document.getElementById("commerceBody");
    if (!body) return;
    body.innerHTML = Commerce.note(res.error) + (rows.length ? `
      <div class="card" style="overflow-x:auto;"><table class="table">
        <thead><tr><th>Order</th><th>Carrier</th><th>Tracking</th><th>Status</th></tr></thead>
        <tbody>${rows.map(s => `<tr>
          <td>${esc(s.card?.code || s.card?.title || "")}</td>
          <td>${esc(String(s.carrier || "").toUpperCase())}</td>
          <td>${s.tracking_url ? `<a href="${esc(s.tracking_url)}" target="_blank" rel="noopener">${esc(s.tracking_number)}</a>` : esc(s.tracking_number)}</td>
          <td>${esc(s.status)}</td>
        </tr>`).join("")}</tbody>
      </table></div>` : `<div class="empty"><div class="empty-icon">📦</div>Nothing shipped yet</div>`);
  },

  newShipment() {
    const cards = (DATA.cards || []).filter(c => c.dbId);
    const opts = cards.map(c => `<option value="${esc(c.dbId)}">${esc(c.id)} · ${esc(c.title)}</option>`).join("");
    document.getElementById("modal").innerHTML = `
      <div class="modal-header"><div><h2 class="modal-title">Ship an order</h2></div><button class="modal-close" onclick="closeModal()">×</button></div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-field full"><label>Order</label><select id="sh_card">${opts}</select></div>
          <div class="form-field"><label>Carrier</label><select id="sh_carrier"><option value="ups">UPS</option><option value="fedex">FedEx</option><option value="usps">USPS</option></select></div>
          <div class="form-field"><label>Tracking number</label><input id="sh_track" /></div>
        </div>
        <button class="btn btn-primary" style="margin-top:12px;" onclick="Commerce.saveShipment()">Notify client</button>
      </div>`;
    document.getElementById("modalBackdrop").hidden = false;
  },

  async saveShipment() {
    try {
      const r = await API.commerce.ship({
        cardId: document.getElementById("sh_card").value,
        carrier: document.getElementById("sh_carrier").value,
        trackingNumber: document.getElementById("sh_track").value,
      });
      closeModal();
      const emailed = r.notice?.email?.sent ? "Email sent." : "Saved.";
      showToast(`Shipped. ${emailed}`);
      Commerce.renderShipping();
    } catch (e) { showToast(e.message); }
  },

  async renderFloor() {
    const tabs = [
      ["rates", "Metal rates"],
      ["inventory", "Inventory"],
      ["bench", "Bench"],
      ["appraisals", "Appraisals"],
      ["repairs", "Repairs"],
      ["tags", "QR tags"],
    ];
    Commerce.shell("Jewelry floor", "Spot prices from GoldAPI, plus stock, bench jobs, certificates, repairs, and tags.",
      tabs.map(([id, label]) => `<button class="btn ${Commerce.floorTab === id ? "btn-primary" : ""}" onclick="Commerce.floorTab='${id}';Commerce.renderFloor()">${label}</button>`).join(""),
      `<div id="commerceBody">Loading…</div>`);
    const painters = {
      rates: Commerce.paintRates,
      inventory: Commerce.paintInventory,
      bench: Commerce.paintBench,
      appraisals: Commerce.paintAppraisals,
      repairs: Commerce.paintRepairs,
      tags: Commerce.paintTags,
    };
    await (painters[Commerce.floorTab] || Commerce.paintRates)();
  },

  spotUsd(n) {
    return "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },

  perGram(oz, purity = 1) {
    if (!oz) return "";
    return Commerce.spotUsd((Number(oz) / 31.1034768) * purity);
  },

  KARAT_PURITY: { "24k": 1, "22k": 0.9167, "18k": 0.75, "14k": 0.585, "10k": 0.417, sterling: 0.925 },

  karatLine(oz) {
    const order = [["24k", 1], ["22k", 0.9167], ["18k", 0.75], ["14k", 0.585]];
    return order.map(([k, p]) => `${k} ${Commerce.perGram(oz, p)}/g`).join(" · ");
  },

  async paintRates() {
    Commerce.captureSheet();
    const res = await Commerce._get(() => API.floor.rates());
    const rates = res.rates || [];
    const gold = rates.find(r => r.metal === "gold");
    const silver = rates.find(r => r.metal === "silver");
    Commerce._spots = { gold, silver };
    const body = document.getElementById("commerceBody");
    if (!body) return;
    const when = gold?.created_at ? new Date(gold.created_at).toLocaleString() : "";
    const goldUsd = gold ? Number(gold.usd_per_oz) : NaN;
    Commerce._rateUsd = Number.isFinite(goldUsd) ? goldUsd : NaN;
    Commerce._laborUsd = 150;
    const cur = Commerce.pieceCurrency();
    const fx = Commerce.usdInr();
    const rateShown = Number.isFinite(Commerce._rateUsd) ? Commerce.displayNum(Commerce._rateUsd) : "";
    const laborShown = Commerce.displayNum(Commerce._laborUsd);
    body.innerHTML = `
      ${Commerce.note(res.error)}
      <div class="card" style="margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap;">
          <div class="card-title" style="margin:0;">Today's spot</div>
          <button class="btn" id="px_refresh" onclick="Commerce.refreshRates()">Reload saved spot</button>
        </div>
        <div style="display:flex;gap:18px;flex-wrap:wrap;margin-top:12px;">
          <div><div style="font-size:12px;color:var(--color-text-muted);">Gold</div><strong>${gold ? Commerce.spotUsd(gold.usd_per_oz) : "—"}</strong> <span style="color:var(--color-text-muted);">/ troy oz of 24k</span>${gold ? `<div style="font-size:12px;color:var(--color-text-muted);">${Commerce.karatLine(gold.usd_per_oz)}</div>` : ""}</div>
          <div><div style="font-size:12px;color:var(--color-text-muted);">Silver</div><strong>${silver ? Commerce.spotUsd(silver.usd_per_oz) : "—"}</strong> <span style="color:var(--color-text-muted);">/ troy oz</span>${silver ? `<div style="font-size:12px;color:var(--color-text-muted);">fine ${Commerce.perGram(silver.usd_per_oz)}/g · sterling ${Commerce.perGram(silver.usd_per_oz, 0.925)}/g</div>` : ""}</div>
        </div>
        <div style="font-size:12px;color:var(--color-text-muted);margin-top:10px;">${Commerce.spotSource(gold)}${when ? " · " + esc(when) : ""}</div>
        ${res.warning ? `<div style="margin-top:8px;color:${res.limited ? "var(--color-text-muted)" : "var(--color-danger)"};">${esc(res.warning)}</div>` : ""}
      </div>
      <div class="card px-part">
        <div class="px-part-head">
          <div class="card-title">Metal</div>
          <div class="px-currency-bar">
            <span class="px-currency-label">Price in</span>
            <button type="button" id="px_cur_usd" class="btn ${cur === "USD" ? "btn-primary" : ""}" onclick="Commerce.setPieceCurrency('USD')">USD</button>
            <button type="button" id="px_cur_inr" class="btn ${cur === "INR" ? "btn-primary" : ""}" onclick="Commerce.setPieceCurrency('INR')">INR</button>
            <div class="form-field" id="px_fx_wrap"${cur === "INR" ? "" : " hidden"}><label>1 USD in INR</label><input id="px_fx" type="number" min="1" step="0.01" value="${fx}" oninput="Commerce.setFx(this.value)" /></div>
          </div>
        </div>
        <div class="form-grid">
          <div class="form-field"><label>Metal</label><select id="px_metal" onchange="Commerce.fillSpotRate();Commerce.markSheetMetal()"><option value="gold">Gold</option><option value="silver">Silver</option></select></div>
          <div class="form-field"><label id="px_rate_label">24k rate per troy oz</label><input id="px_rate" type="number" min="0" step="0.01" value="${rateShown}" placeholder="spot price" oninput="Commerce.onRateInput()" /></div>
          <div class="form-field"><label>Karat / purity</label><select id="px_karat" onchange="Commerce.showKaratPrice();Commerce.markSheetMetal()"><option>24k</option><option>22k</option><option>18k</option><option>14k</option><option>10k</option><option>sterling</option></select></div>
          <div class="form-field"><label>Weight (grams)</label><input id="px_wt" type="number" min="0" step="0.001" value="5" oninput="Commerce.showKaratPrice()" /></div>
          <div class="form-field"><label>Labor</label><input id="px_labor" type="number" min="0" step="0.01" value="${laborShown}" oninput="Commerce.onLaborInput()" /></div>
        </div>
        <div id="px_melt" class="px-stone-note" style="margin-top:12px;"></div>
      </div>
      <div class="card px-part">
        <div class="card-title">Diamond</div>
        <div id="px_stone_rows"></div>
        <div class="px-stone-actions">
          <button type="button" class="btn btn-sm" onclick="Commerce.addStoneRow()">Add another diamond</button>
          <button type="button" class="btn btn-sm" onclick="Commerce.toggleNewDiamond()">Add diamond type</button>
        </div>
        <div id="px_new_stone" class="px-stone-add" hidden>
          <div class="form-field"><label>New diamond type</label><input id="px_new_stone_name" placeholder="Name, if it is not in the list" /></div>
          <div class="form-field"><label>Price per ct</label><input id="px_new_stone_price" type="number" min="0" step="0.01" placeholder="0" /></div>
          <button type="button" class="btn" onclick="Commerce.addStoneType()">Add type</button>
        </div>
      </div>
      <div class="card px-part">
        <div class="card-title">Sheet</div>
        <div id="px_piece_live"></div>
        ${Commerce.sheetSection()}
      </div>`;
    Commerce.mountStones();
    Commerce.loadFx();
  },

  pieceCurrency() {
    if (this._currency !== "USD" && this._currency !== "INR") {
      this._currency = localStorage.getItem("aurum_piece_currency") === "INR" ? "INR" : "USD";
    }
    return this._currency;
  },

  usdInr() {
    if (!(Number(this._usdInr) > 0)) {
      const saved = Number(localStorage.getItem("aurum_usd_inr"));
      this._usdInr = Number.isFinite(saved) && saved > 0 ? saved : 95.18;
    }
    return this._usdInr;
  },

  displayNum(usd) {
    const n = Number(usd);
    if (!Number.isFinite(n)) return "";
    const shown = this.pieceCurrency() === "INR" ? n * this.usdInr() : n;
    return String(Math.round(shown * 100) / 100);
  },

  readAmountUsd(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return NaN;
    if (this.pieceCurrency() === "INR") return n / this.usdInr();
    return n;
  },

  money(usd) {
    const n = Number(usd);
    const asUsd = (v) => "$" + Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (!Number.isFinite(n)) return this.pieceCurrency() === "INR" ? "₹0.00" : asUsd(0);
    if (this.pieceCurrency() === "INR") {
      const v = n * this.usdInr();
      return "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return asUsd(n);
  },

  onRateInput() {
    this._rateUsd = this.readAmountUsd(document.getElementById("px_rate")?.value);
    this.showKaratPrice();
  },

  onLaborInput() {
    const n = this.readAmountUsd(document.getElementById("px_labor")?.value);
    this._laborUsd = Number.isFinite(n) ? n : 0;
    this.showPieceTotal();
  },

  applyCurrencyToInputs() {
    const rate = document.getElementById("px_rate");
    const labor = document.getElementById("px_labor");
    const fx = document.getElementById("px_fx");
    const wrap = document.getElementById("px_fx_wrap");
    if (rate && Number.isFinite(this._rateUsd)) rate.value = this.displayNum(this._rateUsd);
    if (labor && Number.isFinite(this._laborUsd)) labor.value = this.displayNum(this._laborUsd);
    if (fx && document.activeElement !== fx) fx.value = this.usdInr();
    if (wrap) wrap.hidden = this.pieceCurrency() !== "INR";
    this.renderStoneRows();
    this.renderDiamondPrices();
  },

  setPieceCurrency(code) {
    this._currency = code === "INR" ? "INR" : "USD";
    localStorage.setItem("aurum_piece_currency", this._currency);
    const usd = document.getElementById("px_cur_usd");
    const inr = document.getElementById("px_cur_inr");
    if (usd) usd.classList.toggle("btn-primary", this._currency === "USD");
    if (inr) inr.classList.toggle("btn-primary", this._currency === "INR");
    this.applyCurrencyToInputs();
    this.showKaratPrice();
  },

  setFx(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return;
    this._usdInr = n;
    localStorage.setItem("aurum_usd_inr", String(n));
    localStorage.setItem("aurum_usd_inr_touched", "1");
    if (this.pieceCurrency() === "INR") {
      this.applyCurrencyToInputs();
      const fx = document.getElementById("px_fx");
      if (fx && document.activeElement !== fx) fx.value = n;
      this.showKaratPrice();
    }
  },

  async loadFx() {
    if (localStorage.getItem("aurum_usd_inr_touched") === "1") return;
    try {
      const res = await fetch("https://api.frankfurter.app/latest?from=USD&to=INR");
      const data = await res.json();
      const n = Number(data?.rates?.INR);
      if (!Number.isFinite(n) || n <= 0) return;
      this._usdInr = n;
      localStorage.setItem("aurum_usd_inr", String(n));
      const fx = document.getElementById("px_fx");
      if (fx && document.activeElement !== fx) fx.value = n;
      if (this.pieceCurrency() === "INR") {
        this.applyCurrencyToInputs();
        this.showKaratPrice();
      }
    } catch (e) { /* keep the saved rate */ }
  },

  sheetSection() {
    const saved = this._sheet || {};
    const clients = (typeof DATA !== "undefined" && DATA.clients) || [];
    const clientOpts = clients.map(c =>
      `<option value="${esc(c.id)}"${saved.clientId === c.id ? " selected" : ""}>${esc(c.name || c.code || "Client")}</option>`
    ).join("");
    const metalOn = (metal, karat) => {
      if (!saved.metals) return false;
      return saved.metals.some(m => m.on && m.key === metal + ":" + karat);
    };
    const box = (metal, karat, label) =>
      `<label><input type="checkbox" data-metal="${metal}" data-karat="${karat}"${metalOn(metal, karat) ? " checked" : ""} onchange="Commerce.paintSheetLive()"> ${label}</label>`;
    const attr = v => esc(v).replace(/"/g, "&quot;");
    return `
      <div class="px-sheet">
        <div class="form-grid">
          <div class="form-field"><label>Description</label><input id="px_sheet_product" value="${attr(saved.product || "")}" placeholder="Ring" oninput="Commerce.paintSheetLive()" /></div>
          <div class="form-field"><label>Client</label><select id="px_sheet_client" onchange="Commerce.paintSheetLive()"><option value="">No client name</option>${clientOpts}</select></div>
          <div class="form-field full">
            <label>Photo</label>
            <div class="photo-picker${this._sheetPhoto ? " has-photo" : ""}" id="px_sheet_photo_picker">
              <span class="photo-picker-mark" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 8h3l1.6-2h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/>
                  <circle cx="12" cy="13.2" r="3.1"/>
                </svg>
              </span>
              <span class="photo-picker-text">
                <span class="photo-picker-title" id="px_sheet_photo_title">${this._sheetPhoto ? "Photo ready" : "Upload a photo"}</span>
                <span class="photo-picker-sub" id="px_sheet_photo_sub">${this._sheetFileName ? esc(this._sheetFileName) : "JPG, PNG, or WEBP · up to 12 MB"}</span>
              </span>
              <span class="photo-picker-action" id="px_sheet_photo_action">${this._sheetPhoto ? "Change" : "Browse"}</span>
              <input id="px_sheet_photo" class="photo-picker-input" type="file" accept="image/*" onchange="Commerce.readSheetPhoto(this)" />
            </div>
            <div id="px_sheet_photo_slot">${this._sheetPhoto ? `<img class="px-sheet-photo" src="${this._sheetPhoto}" alt="Product photo"><button type="button" class="btn btn-sm" onclick="Commerce.clearSheetPhoto()">Remove photo</button>` : ""}</div>
          </div>
        </div>
        <div class="px-compare-head">
          <div class="card-title">Compare</div>
          <button type="button" class="btn btn-sm" onclick="Commerce.selectAllCompare()">Select all</button>
        </div>
        <div class="px-compare-label">Metal</div>
        <div class="px-sheet-checks" id="px_metal_opts">
          ${box("gold", "24k", "Gold 24k")}
          ${box("gold", "22k", "Gold 22k")}
          ${box("gold", "18k", "Gold 18k")}
          ${box("gold", "14k", "Gold 14k")}
          ${box("gold", "10k", "Gold 10k")}
          ${box("silver", "sterling", "Silver")}
        </div>
        <div class="px-compare-label">Carat</div>
        <div class="px-carat-add">
          <input id="px_carat_new" type="number" min="0" step="0.01" placeholder="1" onkeydown="if(event.key==='Enter'){event.preventDefault();Commerce.addCaratOption()}" />
          <button type="button" class="btn btn-sm" onclick="Commerce.addCaratOption()">Add carat</button>
        </div>
        <div id="px_carat_opts" class="px-carat-opts"></div>
        <p class="px-stone-note">Add 1 ct, 2 ct, 3 ct to compare. If you add none, the carat from the diamond above is used.</p>
        <div class="px-compare-label">Diamond</div>
        <div id="px_sheet_diamonds" class="px-sheet-checks"></div>
        <div id="px_dia_prices" class="px-dia-prices"></div>
        <div id="px_sheet_live"></div>
        <div class="px-sheet-actions">
          <button type="button" class="btn btn-primary" onclick="Commerce.downloadPriceSheet()">Download PDF</button>
        </div>
        <p class="px-stone-note">Opens a print window. Save as PDF.</p>
      </div>`;
  },

  captureSheet() {
    if (!document.getElementById("px_sheet_product")) return;
    this._sheet = {
      clientId: document.getElementById("px_sheet_client")?.value || "",
      product: document.getElementById("px_sheet_product")?.value || "",
      carats: Array.isArray(this._caratOpts) ? this._caratOpts.slice() : [],
      metals: [...document.querySelectorAll("#px_metal_opts input")].map(el => ({
        key: el.dataset.metal + ":" + el.dataset.karat,
        on: el.checked,
      })),
      diamonds: [...document.querySelectorAll("#px_sheet_diamonds input")].map(el => ({
        key: el.dataset.stone,
        on: el.checked,
      })),
    };
  },

  _STONE_KEY: "aurum_stone_rates",

  stoneDefaults() {
    return [
      { id: "m-big", name: "Moissanite Big", perCt: 1200, hint: "M.BIG on your sheet. Price per carat." },
      { id: "m-small", name: "Moissanite Small", perCt: 200, hint: "M.SMALL on your sheet. Price per carat." },
      { id: "lab-big", name: "Lab-Grown Diamond — Big", perCt: 9000, hint: "LAB BIG. Lab-grown, same chemistry as a natural diamond." },
      { id: "lab-small", name: "Lab-Grown Diamond — Small", perCt: 12000, hint: "LAB SMALL. Lab-grown, same chemistry as a natural diamond." },
      { id: "bag-fancy", name: "Bag / Fancy", perCt: 1800, hint: "BAG / FANCY on your sheet." },
      { id: "natural-white", name: "Natural White / Colorless Diamond", perCt: null, hint: "Mined diamond. Set the price per carat when you use it." },
    ];
  },

  readStoneStore() {
    try {
      const raw = JSON.parse(localStorage.getItem(this._STONE_KEY) || "");
      if (raw && typeof raw === "object") {
        return {
          prices: raw.prices && typeof raw.prices === "object" ? raw.prices : {},
          custom: Array.isArray(raw.custom) ? raw.custom : [],
        };
      }
    } catch (e) { /* keep the sheet defaults */ }
    return { prices: {}, custom: [] };
  },

  writeStoneStore(store) {
    localStorage.setItem(this._STONE_KEY, JSON.stringify(store));
  },

  stoneBoard() {
    const saved = this.readStoneStore();
    const types = this.stoneDefaults().map(t => {
      if (Object.prototype.hasOwnProperty.call(saved.prices, t.id)) {
        const n = Number(saved.prices[t.id]);
        return { ...t, perCt: Number.isFinite(n) && n > 0 ? n : null };
      }
      return { ...t };
    });
    for (const c of saved.custom) {
      if (!c || !c.id || types.some(t => t.id === c.id)) continue;
      const n = Number(saved.prices[c.id]);
      types.push({
        id: c.id,
        name: String(c.name || "Diamond"),
        perCt: Number.isFinite(n) && n > 0 ? n : null,
        hint: "Added for this shop.",
        custom: true,
      });
    }
    return types;
  },

  saveStonePrice(id, perCt) {
    const store = this.readStoneStore();
    store.prices[id] = Number.isFinite(perCt) && perCt > 0 ? Math.round(perCt * 100) / 100 : null;
    this.writeStoneStore(store);
  },

  ensureStoneRows() {
    if (!Array.isArray(this._stoneRows) || !this._stoneRows.length) {
      this._stoneRows = [{ typeId: "", ct: "", price: "" }];
    }
  },

  mountStones() {
    this.ensureStoneRows();
    this._caratOpts = Array.isArray(this._sheet?.carats) ? this._sheet.carats.map(Number).filter(n => n > 0) : [];
    this.renderStoneRows();
    this.renderCaratOpts();
    this.renderSheetDiamonds();
    if (!this._sheet?.metals) {
      const metal = document.getElementById("px_metal")?.value;
      const karat = document.getElementById("px_karat")?.value;
      const box = document.querySelector(`#px_metal_opts input[data-metal="${metal}"][data-karat="${karat}"]`);
      if (box) box.checked = true;
    }
    this.showKaratPrice();
  },

  stoneOptions(selected, types) {
    const order = this.diamondChipOrder();
    const sorted = types.slice().sort((a, b) => {
      const ia = order.indexOf(a.id);
      const ib = order.indexOf(b.id);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    const opt = (t) => {
      const name = this.sheetDiamondName({ key: t.id, name: t.name });
      const price = Number(t.perCt) > 0 ? ` — ${this.money(t.perCt)}/ct` : "";
      return `<option value="${esc(t.id)}"${t.id === selected ? " selected" : ""}>${esc(name)}${price}</option>`;
    };
    return `<option value=""${selected ? "" : " selected"}>Choose a diamond</option>` + sorted.map(opt).join("");
  },

  renderStoneRows() {
    const box = document.getElementById("px_stone_rows");
    if (!box) return;
    this.ensureStoneRows();
    const types = this.stoneBoard();
    box.innerHTML = this._stoneRows.map((row, i) => {
      const shown = row.price === "" || row.price == null ? "" : this.displayNum(row.price);
      return `<div class="px-stone-row">
        <div class="form-field"><label>Diamond</label>
          <select onchange="Commerce.pickStone(${i}, this.value)">${this.stoneOptions(row.typeId, types)}</select>
        </div>
        <div class="form-field"><label>Carat (ct)</label>
          <input class="px-ct" type="number" min="0" step="0.01" value="${esc(row.ct)}" placeholder="0" oninput="Commerce.editStoneCt(${i}, this.value)" />
        </div>
        <div class="form-field"><label>Price per ct</label>
          <input class="px-price" type="number" min="0" step="0.01" value="${esc(shown)}" placeholder="0" oninput="Commerce.editStonePrice(${i}, this.value)" />
        </div>
        <button type="button" class="btn btn-sm" onclick="Commerce.removeStoneRow(${i})">Remove</button>
      </div>`;
    }).join("");
  },

  pickStone(i, typeId) {
    const row = this._stoneRows?.[i];
    if (!row) return;
    const type = this.stoneBoard().find(t => t.id === typeId);
    row.typeId = typeId;
    row.price = type && Number(type.perCt) > 0 ? String(type.perCt) : "";
    this.renderStoneRows();
    this.showPieceTotal();
  },

  editStoneCt(i, value) {
    const row = this._stoneRows?.[i];
    if (!row) return;
    row.ct = value;
    this.showPieceTotal();
  },

  editStonePrice(i, value) {
    const row = this._stoneRows?.[i];
    if (!row) return;
    const usd = this.readAmountUsd(value);
    row.price = Number.isFinite(usd) && usd > 0 ? String(usd) : "";
    if (row.typeId) this.saveStonePrice(row.typeId, Number.isFinite(usd) ? usd : null);
    this.showPieceTotal();
  },

  addStoneRow() {
    this.ensureStoneRows();
    this._stoneRows.push({ typeId: "", ct: "", price: "" });
    this.renderStoneRows();
    const selects = document.querySelectorAll("#px_stone_rows select");
    selects[selects.length - 1]?.focus();
  },

  removeStoneRow(i) {
    this.ensureStoneRows();
    if (this._stoneRows.length === 1) this._stoneRows[0] = { typeId: "", ct: "", price: "" };
    else this._stoneRows.splice(i, 1);
    this.renderStoneRows();
    this.showPieceTotal();
  },

  toggleNewDiamond() {
    const box = document.getElementById("px_new_stone");
    if (!box) return;
    box.hidden = !box.hidden;
    if (!box.hidden) document.getElementById("px_new_stone_name")?.focus();
  },

  addStoneType() {
    const name = document.getElementById("px_new_stone_name")?.value.trim() || "";
    const usd = this.readAmountUsd(document.getElementById("px_new_stone_price")?.value);
    if (!name) { showToast("Enter the diamond name"); return; }
    if (!Number.isFinite(usd) || usd <= 0) { showToast("Enter a price per carat"); return; }
    const rounded = Math.round(usd * 100) / 100;
    const existing = this.stoneBoard().find(t => t.name.toLowerCase() === name.toLowerCase());
    let id = existing?.id;
    if (!id) {
      id = "c" + Date.now().toString(36);
      const store = this.readStoneStore();
      store.custom.push({ id, name });
      store.prices[id] = rounded;
      this.writeStoneStore(store);
    } else {
      this.saveStonePrice(id, rounded);
    }
    this.ensureStoneRows();
    let idx = this._stoneRows.findIndex(r => !r.typeId);
    if (idx < 0) {
      this._stoneRows.push({ typeId: id, ct: "", price: String(rounded) });
      idx = this._stoneRows.length - 1;
    } else {
      this._stoneRows[idx].typeId = id;
      this._stoneRows[idx].price = String(rounded);
    }
    document.getElementById("px_new_stone_name").value = "";
    document.getElementById("px_new_stone_price").value = "";
    this.renderStoneRows();
    this.renderSheetDiamonds();
    const box = document.querySelector(`#px_sheet_diamonds input[data-stone="${id}"]`);
    if (box) box.checked = true;
    this.renderDiamondPrices();
    this.paintSheetLive();
    const panel = document.getElementById("px_new_stone");
    if (panel) panel.hidden = true;
    document.querySelectorAll("#px_stone_rows .px-ct")[idx]?.focus();
    showToast("Diamond added. Enter the carats.");
  },

  stoneQuote() {
    this.ensureStoneRows();
    const types = this.stoneBoard();
    const lines = [];
    let total = 0;
    this._stoneRows.forEach((row, i) => {
      const type = types.find(t => t.id === row.typeId);
      if (!type) return;
      const price = Number(row.price);
      const ct = Number(row.ct);
      const key = row.typeId + ":" + i;
      if (!Number.isFinite(price) || price <= 0) {
        lines.push({ skip: true, key, name: type.name, text: `${type.name} has no price per carat, so it is not included.` });
        return;
      }
      if (!Number.isFinite(ct) || ct <= 0) {
        lines.push({ skip: true, key, name: type.name, text: `${type.name} ${this.money(price)} / ct. Enter carats to include it.` });
        return;
      }
      const cost = Math.round(ct * price * 100) / 100;
      total = Math.round((total + cost) * 100) / 100;
      lines.push({
        skip: false, key, name: type.name, ct, price, cost,
        text: `${type.name} ${this.money(price)} / ct · ${ct} ct = ${this.money(cost)}`,
      });
    });
    return { total, lines };
  },

  fillSpotRate() {
    const metal = document.getElementById("px_metal")?.value;
    const row = Commerce._spots?.[metal];
    const input = document.getElementById("px_rate");
    const karat = document.getElementById("px_karat");
    if (row && input) {
      this._rateUsd = Number(row.usd_per_oz);
      input.value = this.displayNum(this._rateUsd);
    }
    if (karat && metal === "silver" && karat.value !== "sterling") karat.value = "sterling";
    if (karat && metal === "gold" && karat.value === "sterling") karat.value = "22k";
    Commerce.showKaratPrice();
  },

  metalFigures() {
    const metal = document.getElementById("px_metal")?.value || "gold";
    const karat = String(document.getElementById("px_karat")?.value || "24k").toLowerCase();
    const rate = Number(this._rateUsd);
    const grams = Number(document.getElementById("px_wt")?.value);
    const purity = Commerce.KARAT_PURITY[karat] ?? (metal === "silver" ? 0.925 : 0.585);
    if (!Number.isFinite(rate) || rate <= 0) return { metal, karat, ok: false };
    const perGram = (rate / 31.1034768) * purity;
    const metalCost = Number.isFinite(grams) ? Math.round(((grams / 31.1034768) * rate * purity) * 100) / 100 : 0;
    return { metal, karat, grams, perGram, metalCost, ok: true };
  },

  showKaratPrice() {
    const el = document.getElementById("px_melt");
    if (!el) return;
    const fig = Commerce.metalFigures();
    const label = document.getElementById("px_rate_label");
    const unit = Commerce.pieceCurrency() === "INR" ? "INR" : "USD";
    if (label) label.textContent = (fig.metal === "silver" ? "Fine silver per troy oz (" : "24k rate per troy oz (") + unit + ")";
    if (!fig.ok) {
      el.textContent = "";
      Commerce.showPieceTotal();
      return;
    }
    el.textContent = `${fig.karat.toUpperCase()} · ${Commerce.money(fig.perGram)} / g`;
    Commerce.showPieceTotal();
  },

  showPieceTotal() {
    Commerce.renderSheetDiamonds();
    Commerce.paintSheetLive();
  },

  spotSource(row) {
    const day = String(row?.as_of || "").slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    if (row?.source === "goldapi" && day === today) return "GoldAPI, saved for today";
    if (row?.source === "goldapi" || row?.source === "cached") return "Last saved rate";
    if (row?.source === "seed" || row?.source === "fallback") return "Sample rate, not the market";
    return esc(row?.source || "");
  },

  async refreshRates() {
    const btn = document.getElementById("px_refresh");
    if (btn) btn.disabled = true;
    try {
      const res = await API.floor.refreshRates();
      showToast(res.fetched ? "Spot prices updated" : (res.warning || "Using today's saved spot"));
      await Commerce.paintRates();
    } catch (e) {
      showToast(e.message);
      if (btn) btn.disabled = false;
    }
  },

  async pricePiece() {
    try {
      const quote = await API.floor.price({
        metal: document.getElementById("px_metal").value,
        karat: document.getElementById("px_karat").value,
        ratePerOz: Number(Commerce._rateUsd) || undefined,
        weightGrams: Number(document.getElementById("px_wt").value),
        labor: Number(Commerce._laborUsd) || 0,
        stones: Commerce.checkedDiamonds().reduce((s, l) => s + l.cost, 0),
      });
      Commerce.paintSheetLive();
      return quote;
    } catch (e) { showToast(e.message); }
  },

  markSheetMetal() {
    const metal = document.getElementById("px_metal")?.value;
    const karat = document.getElementById("px_karat")?.value;
    document.querySelectorAll("#px_metal_opts input").forEach(el => {
      if (el.dataset.metal !== metal) return;
      el.checked = el.dataset.karat === karat;
    });
    this.showKaratPrice();
  },

  readSheetPhoto(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    if (!file.type || !file.type.startsWith("image/")) {
      showToast("Choose a photo of the piece");
      input.value = "";
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      showToast("That photo is too large. Use one under 12 MB.");
      input.value = "";
      return;
    }
    this._sheetFileName = file.name;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 1400;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        this._sheetPhoto = canvas.toDataURL("image/jpeg", 0.85);
        this.paintSheetPhoto();
      };
      img.onerror = () => showToast("That photo could not be read");
      img.src = reader.result;
    };
    reader.onerror = () => showToast("That photo could not be read");
    reader.readAsDataURL(file);
  },

  paintSheetPhoto() {
    const slot = document.getElementById("px_sheet_photo_slot");
    if (slot) {
      slot.innerHTML = this._sheetPhoto
        ? `<img class="px-sheet-photo" src="${this._sheetPhoto}" alt="Product photo"><button type="button" class="btn btn-sm" onclick="Commerce.clearSheetPhoto()">Remove photo</button>`
        : "";
    }
    const title = document.getElementById("px_sheet_photo_title");
    const sub = document.getElementById("px_sheet_photo_sub");
    const action = document.getElementById("px_sheet_photo_action");
    const picker = document.getElementById("px_sheet_photo_picker");
    if (title) title.textContent = this._sheetPhoto ? "Photo ready" : "Upload a photo";
    if (sub) sub.textContent = this._sheetFileName || "JPG, PNG, or WEBP · up to 12 MB";
    if (action) action.textContent = this._sheetPhoto ? "Change" : "Browse";
    if (picker) picker.classList.toggle("has-photo", !!this._sheetPhoto);
  },

  clearSheetPhoto() {
    this._sheetPhoto = "";
    this._sheetFileName = "";
    const input = document.getElementById("px_sheet_photo");
    if (input) input.value = "";
    this.paintSheetPhoto();
  },

  diamondChipOrder() {
    return ["lab-big", "lab-small", "natural-white", "m-big", "m-small", "bag-fancy"];
  },

  renderSheetDiamonds() {
    const box = document.getElementById("px_sheet_diamonds");
    if (!box) return;
    const live = {};
    let hasLive = false;
    box.querySelectorAll("input[data-stone]").forEach(el => {
      hasLive = true;
      live[el.dataset.stone] = el.checked;
    });
    const known = hasLive
      ? live
      : Object.fromEntries((this._sheet?.diamonds || []).map(d => [d.key, !!d.on]));
    const order = this.diamondChipOrder();
    const types = this.stoneBoard().slice().sort((a, b) => {
      const ia = order.indexOf(a.id);
      const ib = order.indexOf(b.id);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    box.innerHTML = types.map(t => {
      const on = !!known[t.id];
      const name = this.sheetDiamondName({ key: t.id, name: t.name });
      return `<label><input type="checkbox" data-stone="${esc(t.id)}"${on ? " checked" : ""} onchange="Commerce.onDiamondToggle()"> ${esc(name)}</label>`;
    }).join("");
    this.renderDiamondPrices();
  },

  onDiamondToggle() {
    this.renderDiamondPrices();
    this.paintSheetLive();
  },

  renderDiamondPrices() {
    const box = document.getElementById("px_dia_prices");
    if (!box) return;
    const types = this.stoneBoard();
    const active = document.activeElement;
    const activeId = active?.dataset?.priceFor || "";
    const ids = [...document.querySelectorAll("#px_sheet_diamonds input[data-stone]:checked")].map(el => el.dataset.stone);
    box.innerHTML = ids.map(id => {
      const t = types.find(x => x.id === id);
      if (!t) return "";
      const name = this.sheetDiamondName({ key: t.id, name: t.name });
      const shown = Number(t.perCt) > 0 ? this.displayNum(t.perCt) : "";
      return `<div class="form-field"><label>${esc(name)} / ct</label><input data-price-for="${esc(id)}" type="number" min="0" step="0.01" value="${esc(shown)}" placeholder="0" oninput="Commerce.editTypePrice('${id}', this.value)" /></div>`;
    }).join("");
    if (activeId) box.querySelector(`[data-price-for="${CSS.escape(activeId)}"]`)?.focus();
  },

  editTypePrice(id, value) {
    const usd = this.readAmountUsd(value);
    this.saveStonePrice(id, Number.isFinite(usd) ? usd : null);
    this.paintSheetLive();
  },

  selectAllCompare() {
    document.querySelectorAll("#px_metal_opts input, #px_sheet_diamonds input").forEach(el => { el.checked = true; });
    this.renderDiamondPrices();
    this.paintSheetLive();
  },

  rateForSheet(metal) {
    const formMetal = document.getElementById("px_metal")?.value;
    const typed = Number(this._rateUsd);
    if (formMetal === metal && Number.isFinite(typed) && typed > 0) return typed;
    const spot = Number(this._spots?.[metal]?.usd_per_oz);
    if (Number.isFinite(spot) && spot > 0) return spot;
    return null;
  },

  optionLabel(metal, karat) {
    if (metal === "silver") return "Silver";
    return "Gold " + String(karat || "").toLowerCase();
  },

  sheetDiamondName(line) {
    const id = String(line?.key || "").split(":")[0];
    const names = {
      "lab-big": "Lab diamond",
      "lab-small": "Lab diamond small",
      "natural-white": "Natural diamond",
      "natural-black": "Natural black diamond",
      "m-big": "Moissanite big",
      "m-small": "Moissanite small",
      "bag-fancy": "Bag / fancy",
      blue: "Blue diamond",
      yellow: "Yellow diamond",
      pink: "Pink diamond",
      green: "Green diamond",
      brown: "Brown diamond",
      "salt-pepper": "Salt-and-pepper diamond",
      treated: "Treated diamond",
    };
    return names[id] || line?.name || "Diamond";
  },

  optionFigures(metal, karat, rate, grams) {
    const purity = this.KARAT_PURITY[karat] ?? (metal === "silver" ? 0.925 : 1);
    const perGram = (rate / 31.1034768) * purity;
    const metalCost = Math.round(((grams / 31.1034768) * rate * purity) * 100) / 100;
    return { purity, perGram, metalCost };
  },

  laborAmount() {
    const n = Number(this._laborUsd);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
  },

  formMetalOption() {
    const fig = this.metalFigures();
    const grams = Number(document.getElementById("px_wt")?.value);
    if (!fig.ok || !(grams > 0)) return null;
    return { label: this.optionLabel(fig.metal, fig.karat), metalCost: fig.metalCost };
  },

  checkedMetals() {
    const grams = Number(document.getElementById("px_wt")?.value);
    const gramsOk = Number.isFinite(grams) && grams > 0;
    const picked = [...document.querySelectorAll("#px_metal_opts input:checked")].map(el => ({
      metal: el.dataset.metal,
      karat: el.dataset.karat,
    }));
    const ready = [];
    const missing = [];
    for (const m of picked) {
      const rate = this.rateForSheet(m.metal);
      const label = this.optionLabel(m.metal, m.karat);
      if (!Number.isFinite(rate)) {
        missing.push(label);
        continue;
      }
      if (!gramsOk) continue;
      ready.push({ label, metalCost: this.optionFigures(m.metal, m.karat, rate, grams).metalCost });
    }
    return { ready, missing, needsWeight: picked.length > 0 && !gramsOk };
  },

  rowDiamonds() {
    return this.stoneQuote().lines.filter(l => !l.skip).map(l => ({
      key: l.key,
      name: this.sheetDiamondName({ key: l.key, name: l.name }),
      ct: l.ct,
      price: l.price,
      cost: l.cost,
    }));
  },

  caratList() {
    return (this._caratOpts || []).map(Number).filter(n => n > 0);
  },

  addCaratOption() {
    const n = Number(document.getElementById("px_carat_new")?.value);
    if (!(n > 0)) { showToast("Enter the carat"); return; }
    const ct = Math.round(n * 100) / 100;
    if (!Array.isArray(this._caratOpts)) this._caratOpts = [];
    if (!this._caratOpts.includes(ct)) this._caratOpts.push(ct);
    this._caratOpts.sort((a, b) => a - b);
    const input = document.getElementById("px_carat_new");
    if (input) input.value = "";
    this.renderCaratOpts();
    this.paintSheetLive();
  },

  removeCaratOption(ct) {
    this._caratOpts = (this._caratOpts || []).filter(n => n !== Number(ct));
    this.renderCaratOpts();
    this.paintSheetLive();
  },

  renderCaratOpts() {
    const box = document.getElementById("px_carat_opts");
    if (!box) return;
    box.innerHTML = this.caratList().map(ct =>
      `<span class="px-carat-chip">${esc(ct)} ct <button type="button" onclick="Commerce.removeCaratOption(${ct})">×</button></span>`
    ).join("");
  },

  tickedDiamondBases() {
    const types = this.stoneBoard();
    const rows = this.rowDiamonds();
    const ids = [...document.querySelectorAll("#px_sheet_diamonds input[data-stone]:checked")].map(el => el.dataset.stone);
    const ready = [];
    const missingPrice = [];
    for (const id of ids) {
      const type = types.find(t => t.id === id);
      if (!type) continue;
      const row = rows.find(r => String(r.key).startsWith(id + ":"));
      const name = this.sheetDiamondName({ key: id, name: type.name });
      const price = Number(row?.price) > 0 ? Number(row.price) : Number(type.perCt);
      if (!(price > 0)) {
        missingPrice.push(name);
        continue;
      }
      ready.push({
        key: id,
        name,
        baseName: name,
        ct: Number(row?.ct) || 0,
        price,
        cost: Number(row?.ct) > 0 ? Math.round(Number(row.ct) * price * 100) / 100 : 0,
      });
    }
    return { ready, missingPrice, ids };
  },

  withCaratOptions(diamonds, carats) {
    if (!carats.length) return diamonds.filter(d => d.ct > 0 && d.price > 0);
    const out = [];
    for (const d of diamonds) {
      const price = Number(d.price);
      if (!(price > 0)) continue;
      const base = d.baseName || d.name;
      for (const ct of carats) {
        out.push({
          key: d.key + ":" + ct,
          name: `${base} · ${ct} ct`,
          baseName: base,
          ct,
          price,
          cost: Math.round(ct * price * 100) / 100,
        });
      }
    }
    return out;
  },

  diamondChoices() {
    const picked = this.tickedDiamondBases();
    const carats = this.caratList();
    const ready = this.withCaratOptions(picked.ready, carats);
    const needsCarat = picked.ids.length > 0 && !carats.length && picked.ready.some(d => !(d.ct > 0));
    return { ready, missingPrice: picked.missingPrice, needsCarat };
  },

  checkedDiamonds() {
    return this.diamondChoices().ready;
  },

  quoteBlocks(metals, diamonds, labor) {
    const blocks = [];
    const add = (lines) => {
      const total = Math.round(lines.reduce((s, l) => s + Number(l.amount || 0), 0) * 100) / 100;
      blocks.push({ lines, total });
    };
    const tail = labor > 0 ? [{ label: "Labor", amount: labor, kind: "labor" }] : [];
    if (diamonds.length && metals.length) {
      for (const d of diamonds) {
        for (const m of metals) {
          add([
            { label: d.name || this.sheetDiamondName(d), amount: d.cost, kind: "diamond", ct: d.ct },
            { label: m.label, amount: m.metalCost, kind: "metal" },
            ...tail,
          ]);
        }
      }
      return blocks;
    }
    if (metals.length) {
      for (const m of metals) add([{ label: m.label, amount: m.metalCost, kind: "metal" }, ...tail]);
      return blocks;
    }
    if (diamonds.length) {
      for (const d of diamonds) add([{ label: d.name || this.sheetDiamondName(d), amount: d.cost, kind: "diamond", ct: d.ct }, ...tail]);
    }
    return blocks;
  },

  sameBlocks(a, b) {
    if (a.length !== b.length) return false;
    return a.every((block, i) => {
      const other = b[i];
      if (block.total !== other.total || block.lines.length !== other.lines.length) return false;
      return block.lines.every((l, j) => l.label === other.lines[j].label && l.amount === other.lines[j].amount);
    });
  },

  buildSheetModel() {
    if (!document.getElementById("px_metal_opts")) return null;
    const labor = this.laborAmount();
    const rows = this.rowDiamonds();
    const stones = this.diamondChoices();
    const carats = this.caratList();
    const picked = this.tickedDiamondBases().ready;
    const source = picked.length ? picked : rows;
    const sized = carats.length ? this.withCaratOptions(source, carats) : rows;
    const forSheet = sized.length ? sized : this.withCaratOptions(picked, []);
    const forCompare = carats.length ? sized : (picked.length ? this.withCaratOptions(picked, []) : rows);
    const metals = this.checkedMetals();
    const form = this.formMetalOption();
    const priceBlocks = this.quoteBlocks(form ? [form] : [], forSheet, labor);
    const compareBlocks = this.quoteBlocks(metals.ready, forCompare, labor);
    const clientPick = document.getElementById("px_sheet_client")?.value || "";
    let clientName = "";
    let clientLine = "";
    if (clientPick && typeof DATA !== "undefined") {
      const c = (DATA.clients || []).find(x => x.id === clientPick);
      clientName = c?.name || c?.code || "";
      clientLine = [c?.contact, c?.city].filter(Boolean).join(" · ");
    }
    const gramsN = Number(document.getElementById("px_wt")?.value);
    return {
      product: (document.getElementById("px_sheet_product")?.value || "").trim(),
      clientName,
      clientLine,
      grams: Number.isFinite(gramsN) && gramsN > 0 ? gramsN : null,
      photo: this._sheetPhoto || "",
      priceBlocks,
      compareBlocks,
      showCompare: priceBlocks.length > 0 && compareBlocks.length > 0 && !this.sameBlocks(priceBlocks, compareBlocks),
      missing: metals.missing,
      needsWeight: metals.needsWeight,
      needsCarat: stones.needsCarat,
      missingDiamondPrices: stones.missingPrice,
    };
  },

  blockSummary(block) {
    const diamond = block.lines.find(l => l.kind === "diamond");
    const metal = block.lines.find(l => l.kind === "metal");
    const labor = block.lines.find(l => l.kind === "labor");
    const title = [diamond?.label, metal?.label].filter(Boolean).join(" · ") || "Piece";
    const bits = [];
    if (diamond) bits.push((diamond.ct ? diamond.ct + " ct · " : "") + this.money(diamond.amount));
    if (metal) bits.push(metal.label + " " + this.money(metal.amount));
    if (labor) bits.push("Labor " + this.money(labor.amount));
    return { title, detail: bits.join(" · "), diamond, metal, labor };
  },

  previewTable(blocks) {
    const rows = blocks.map(b => {
      const s = this.blockSummary(b);
      return `<tr><td>${esc(s.title)}<div class="px-sub">${esc(s.detail)}</div></td><td class="right">${esc(this.money(b.total))}</td></tr>`;
    }).join("");
    return `<table class="px-preview"><thead><tr><th>Description</th><th class="right">Amount</th></tr></thead><tbody>${rows}</tbody></table>`;
  },

  previewHero(blocks) {
    return `<div class="px-price-list">${blocks.map(b => {
      const s = this.blockSummary(b);
      return `<div class="px-price-hero"><div class="px-price-k">Price</div><div class="px-price-name">${esc(s.title)}</div><div class="px-price-amt">${esc(this.money(b.total))}</div><div class="px-sub">${esc(s.detail)}</div></div>`;
    }).join("")}</div>`;
  },

  paintSheetLive() {
    const model = this.buildSheetModel();
    if (!model) return;
    const piece = document.getElementById("px_piece_live");
    if (piece) {
      const bits = [];
      if (model.needsWeight) bits.push(`<div class="px-stone-note">Enter the weight.</div>`);
      if (model.priceBlocks.length) bits.push(this.previewHero(model.priceBlocks));
      piece.innerHTML = bits.join("");
    }
    const extra = document.getElementById("px_sheet_live");
    if (extra) {
      const bits = [];
      if (model.needsCarat) bits.push(`<div class="px-stone-note">Add a carat, or enter the carat on the diamond above.</div>`);
      if (model.missingDiamondPrices?.length) bits.push(`<div class="px-stone-note">Enter a price per carat for ${esc(model.missingDiamondPrices.join(", "))}.</div>`);
      for (const label of model.missing) bits.push(`<div class="px-stone-note">${esc(label)} has no rate yet.</div>`);
      if (model.showCompare) bits.push(`<div class="px-compare-label">Comparison</div>${this.previewTable(model.compareBlocks)}`);
      extra.innerHTML = bits.join("");
    }
  },

  downloadPriceSheet() {
    const model = this.buildSheetModel();
    if (!model) return;
    if (model.needsWeight) {
      showToast("Enter the weight in grams");
      return;
    }
    if (model.needsCarat) {
      showToast("Enter the carat");
      return;
    }
    if (model.missingDiamondPrices?.length) {
      showToast("Enter a price per carat for " + model.missingDiamondPrices.join(", "));
      return;
    }
    if (!model.priceBlocks.length && !model.compareBlocks.length) {
      showToast(model.missing.length ? "No rate saved for " + model.missing.join(", ") : "Tick a metal or a diamond");
      return;
    }
    const product = model.product || "Price sheet";
    const title = ("Price sheet - " + product).replace(/[<>]/g, "");
    if (typeof Exporter === "undefined" || !Exporter.print) {
      showToast("PDF export is not available on this page");
      return;
    }
    Exporter.print(title, this.priceSheetHtml(model, product), { bare: true });
    showToast(model.missing.length
      ? "Price sheet opened. " + model.missing.join(", ") + " had no rate, so it was left off. Save as PDF."
      : "Price sheet opened. Save as PDF.");
  },

  sheetPage(blocks, heading, model, product) {
    const one = blocks.length === 1 ? blocks[0] : null;
    const rows = one
      ? one.lines.map(line => {
        const note = line.kind === "diamond" && line.ct ? `${line.ct} ct`
          : line.kind === "metal" && model.grams ? `${model.grams} g` : "";
        return `<tr><td><div class="ps-item">${esc(line.label)}</div>${note ? `<div class="ps-sub">${esc(note)}</div>` : ""}</td><td class="num">${esc(this.money(line.amount))}</td></tr>`;
      }).join("")
      : blocks.map(b => {
        const s = this.blockSummary(b);
        return `<tr><td><div class="ps-item">${esc(s.title)}</div><div class="ps-sub">${esc(s.detail)}</div></td><td class="num">${esc(this.money(b.total))}</td></tr>`;
      }).join("");
    const sumRows = one ? one.lines.map(l =>
      `<div class="ps-line"><span>${esc(l.label)}</span><span>${esc(this.money(l.amount))}</span></div>`
    ).join("") + `<div class="ps-line due"><span>Amount</span><span>${esc(this.money(one.total))}</span></div>` : "";
    const photo = model.photo ? `<img class="ps-photo" src="${model.photo}" alt="">` : "";
    const big = one ? `<div class="ps-k">Total</div><div class="ps-big">${esc(this.money(one.total))}</div>` : "";
    const date = new Date().toLocaleDateString("en-GB");
    return `
      <section class="ps${heading === "COMPARISON" ? " ps-next" : ""}">
        <div class="ps-head">
          <div>
            <div class="ps-brand">Gateway of Diamonds</div>
            <div class="ps-title">${heading}</div>
          </div>
          <div class="ps-head-side">${esc(date)}</div>
        </div>
        <div class="ps-body">
          <div class="ps-meta">
            <div>
              <div class="ps-k">Prepared for</div>
              <div class="ps-strong">${esc(model.clientName || "—")}</div>
              ${model.clientLine ? `<div class="ps-sub">${esc(model.clientLine)}</div>` : ""}
            </div>
            <div>
              <div class="ps-k">Piece</div>
              <div class="ps-strong">${esc(product)}</div>
              ${model.grams ? `<div class="ps-k ps-gap">Weight</div><div>${esc(model.grams)} g</div>` : ""}
            </div>
            <div class="ps-totalbox">${photo}${big}</div>
          </div>
          <table class="ps-table">
            <thead><tr><th>Description</th><th class="num">Amount</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          ${sumRows ? `<div class="ps-sum">${sumRows}</div>` : ""}
        </div>
      </section>`;
  },

  priceSheetHtml(model, product) {
    const firstBlocks = model.priceBlocks.length ? model.priceBlocks : model.compareBlocks;
    const first = this.sheetPage(firstBlocks, "PRICE SHEET", model, product);
    const compare = model.showCompare ? this.sheetPage(model.compareBlocks, "COMPARISON", model, product) : "";
    return `
      <style>
        .ps { color: #1a1f36; }
        .ps-head { background: #1e2a5e; color: #fff; padding: 28px 40px 24px; display: flex; justify-content: space-between; align-items: flex-end; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .ps-brand { font-size: 13px; letter-spacing: .04em; opacity: .8; }
        .ps-title { font-size: 40px; font-weight: 700; letter-spacing: .04em; line-height: 1; margin-top: 8px; }
        .ps-head-side { text-align: right; font-size: 14px; }
        .ps-body { padding: 32px 40px 40px; }
        .ps-meta { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; margin-bottom: 28px; }
        .ps-k { font-size: 12px; color: #8b93a7; margin-bottom: 4px; }
        .ps-gap { margin-top: 14px; }
        .ps-strong { font-size: 16px; font-weight: 700; }
        .ps-sub { font-size: 12px; color: #8b93a7; margin-top: 3px; }
        .ps-totalbox { text-align: right; min-width: 220px; }
        .ps-big { font-size: 32px; font-weight: 700; color: #1e2a5e; line-height: 1.1; }
        .ps-photo { width: 220px; height: 220px; object-fit: cover; border-radius: 8px; display: block; margin: 0 0 12px auto; }
        .ps-table { width: 100%; border-collapse: collapse; margin: 0; font-size: 14px; }
        .ps-table th { background: transparent; color: #1e2a5e; font-weight: 600; font-size: 13px; text-align: left; padding: 10px 0; border-top: 2px solid #1e2a5e; border-bottom: none; }
        .ps-table td { padding: 14px 0; border-bottom: 1px solid #eceff3; vertical-align: top; background: transparent; }
        .ps-table .num { text-align: right; white-space: nowrap; }
        .ps-table td.num { font-weight: 700; }
        .ps-item { font-weight: 600; }
        .ps-sum { width: 280px; margin: 18px 0 0 auto; }
        .ps-line { display: flex; justify-content: space-between; gap: 24px; padding: 5px 0; font-size: 14px; }
        .ps-line.due { color: #1e2a5e; font-weight: 700; border-top: 1px solid #eceff3; margin-top: 6px; padding-top: 10px; font-size: 16px; }
        .ps-next { page-break-before: always; }
        @media (max-width: 640px) {
          .ps-head, .ps-body { padding: 20px 16px; }
          .ps-title { font-size: 30px; }
          .ps-meta { flex-direction: column; }
          .ps-totalbox { text-align: left; }
          .ps-photo { width: 180px; height: 180px; margin-left: 0; }
          .ps-big { font-size: 28px; }
          .ps-table { display: table; white-space: normal; overflow: visible; }
          .ps-sum { width: 100%; }
        }
      </style>
      ${first}${compare}`;
  },

  async paintInventory() {
    const res = await Commerce._get(() => API.floor.inventory());
    const items = res.items || [];
    const body = document.getElementById("commerceBody");
    if (!body) return;
    body.innerHTML = Commerce.note(res.error) + `
      <div class="card" style="overflow-x:auto;"><table class="table">
        <thead><tr><th>SKU</th><th>Name</th><th>Kind</th><th class="right">On hand</th><th class="right">Reorder</th><th></th></tr></thead>
        <tbody>${items.map(it => `<tr>
          <td>${esc(it.sku)}</td><td>${esc(it.name)}</td><td>${esc(it.kind)}</td>
          <td class="right" style="${it.belowReorder ? "color:var(--color-danger);font-weight:700;" : ""}">${esc(it.qty)} ${esc(it.unit)}</td>
          <td class="right">${esc(it.reorder_level)}</td>
          <td><button class="btn btn-sm" onclick="Commerce.adjustStock('${it.id}')">Adjust</button></td>
        </tr>`).join("") || `<tr><td colspan="6" class="empty">No stock yet</td></tr>`}</tbody>
      </table></div>
      <button class="btn" style="margin-top:12px;" onclick="Commerce.addStock()">Add item</button>`;
  },

  addStock() {
    document.getElementById("modal").innerHTML = `
      <div class="modal-header"><div><h2 class="modal-title">Inventory item</h2></div><button class="modal-close" onclick="closeModal()">×</button></div>
      <div class="modal-body"><div class="form-grid">
        <div class="form-field"><label>SKU</label><input id="inv_sku" /></div>
        <div class="form-field"><label>Name</label><input id="inv_name" /></div>
        <div class="form-field"><label>Kind</label><select id="inv_kind"><option value="finished">Finished piece</option><option value="metal">Metal</option><option value="stone">Stone</option><option value="finding">Finding</option></select></div>
        <div class="form-field"><label>Qty</label><input id="inv_qty" type="number" value="0" /></div>
        <div class="form-field"><label>Unit</label><input id="inv_unit" value="ea" /></div>
        <div class="form-field"><label>Reorder at</label><input id="inv_re" type="number" value="0" /></div>
      </div><button class="btn btn-primary" style="margin-top:12px;" onclick="Commerce.saveStock()">Save</button></div>`;
    document.getElementById("modalBackdrop").hidden = false;
  },

  async saveStock() {
    try {
      await API.floor.addItem({
        sku: document.getElementById("inv_sku").value,
        name: document.getElementById("inv_name").value,
        kind: document.getElementById("inv_kind").value,
        qty: Number(document.getElementById("inv_qty").value || 0),
        unit: document.getElementById("inv_unit").value || "ea",
        reorderLevel: Number(document.getElementById("inv_re").value || 0),
      });
      closeModal();
      Commerce.renderFloor();
    } catch (e) { showToast(e.message); }
  },

  async adjustStock(id) {
    const raw = prompt("Quantity change (use a negative number to issue stock)");
    if (raw == null || raw === "") return;
    try { await API.floor.moveItem(id, { qtyDelta: Number(raw), reason: "manual" }); Commerce.renderFloor(); }
    catch (e) { showToast(e.message); }
  },

  async paintBench() {
    const res = await Commerce._get(() => API.floor.bench());
    const jobs = res.jobs || [];
    const body = document.getElementById("commerceBody");
    if (!body) return;
    body.innerHTML = Commerce.note(res.error) + `
      <button class="btn btn-primary" onclick="Commerce.newBench()">Issue metal and stones</button>
      <div class="card" style="overflow-x:auto;margin-top:12px;"><table class="table">
        <thead><tr><th>Job</th><th>Order</th><th>Status</th><th class="right">Issued g</th><th class="right">Returned g</th><th class="right">Loss g</th><th></th></tr></thead>
        <tbody>${jobs.map(j => `<tr>
          <td>${esc(j.job_number)}</td><td>${esc(j.card?.code || "")}</td><td>${esc(j.status)}</td>
          <td class="right">${esc(j.metal_issued_g)}</td><td class="right">${esc(j.metal_returned_g)}</td><td class="right">${esc(j.loss_g)}</td>
          <td>${j.status !== "reconciled" ? `<button class="btn btn-sm" onclick="Commerce.receiveBench('${j.id}')">Receive</button>` : ""}</td>
        </tr>`).join("") || `<tr><td colspan="7" class="empty">No bench jobs</td></tr>`}</tbody>
      </table></div>`;
  },

  newBench() {
    document.getElementById("modal").innerHTML = `
      <div class="modal-header"><div><h2 class="modal-title">Issue to the bench</h2></div><button class="modal-close" onclick="closeModal()">×</button></div>
      <div class="modal-body"><div class="form-grid">
        <div class="form-field"><label>Metal issued (grams)</label><input id="bj_g" type="number" min="0" step="0.001" /></div>
        <div class="form-field"><label>Stone name</label><input id="bj_stone" placeholder="Diamond melee" /></div>
        <div class="form-field"><label>Stone qty</label><input id="bj_sq" type="number" min="0" step="0.01" value="0" /></div>
        <div class="form-field full"><label>Notes</label><input id="bj_notes" /></div>
      </div><button class="btn btn-primary" style="margin-top:12px;" onclick="Commerce.saveBench()">Issue</button></div>`;
    document.getElementById("modalBackdrop").hidden = false;
  },

  async saveBench() {
    const stones = [];
    const name = document.getElementById("bj_stone").value;
    const qty = Number(document.getElementById("bj_sq").value || 0);
    if (name && qty) stones.push({ name, qty });
    try {
      await API.floor.issueJob({ metalIssuedG: Number(document.getElementById("bj_g").value || 0), stones, notes: document.getElementById("bj_notes").value });
      closeModal();
      Commerce.renderFloor();
    } catch (e) { showToast(e.message); }
  },

  async receiveBench(id) {
    const raw = prompt("Metal returned, in grams");
    if (raw == null) return;
    try {
      const job = await API.floor.receiveJob(id, { metalReturnedG: Number(raw), stonesReturned: [] });
      showToast(`Loss ${job.loss_g} g`);
      Commerce.renderFloor();
    } catch (e) { showToast(e.message); }
  },

  async paintAppraisals() {
    const res = await Commerce._get(() => API.floor.appraisals());
    const rows = res.appraisals || [];
    const body = document.getElementById("commerceBody");
    if (!body) return;
    body.innerHTML = Commerce.note(res.error) + `
      <button class="btn btn-primary" onclick="Commerce.newAppraisal()">Add certificate</button>
      <div class="card" style="overflow-x:auto;margin-top:12px;"><table class="table">
        <thead><tr><th>Piece</th><th>Lab</th><th>Number</th><th class="right">Appraisal</th></tr></thead>
        <tbody>${rows.map(a => `<tr>
          <td>${esc(a.card?.code || a.card?.title || "")}</td>
          <td>${esc(a.lab)}</td><td>${esc(a.cert_number)}</td><td class="right">${inr(a.appraisal_value)}</td>
        </tr>`).join("") || `<tr><td colspan="4" class="empty">No certificates yet</td></tr>`}</tbody>
      </table></div>`;
  },

  newAppraisal() {
    const cards = (DATA.cards || []).filter(c => c.dbId).map(c => `<option value="${esc(c.dbId)}">${esc(c.id)} · ${esc(c.title)}</option>`).join("");
    document.getElementById("modal").innerHTML = `
      <div class="modal-header"><div><h2 class="modal-title">Appraisal</h2></div><button class="modal-close" onclick="closeModal()">×</button></div>
      <div class="modal-body"><div class="form-grid">
        <div class="form-field full"><label>Piece</label><select id="ap_card">${cards}</select></div>
        <div class="form-field"><label>Lab</label><select id="ap_lab"><option>GIA</option><option>IGI</option><option value="other">Other</option></select></div>
        <div class="form-field"><label>Certificate number</label><input id="ap_num" /></div>
        <div class="form-field"><label>Appraisal value USD</label><input id="ap_val" type="number" min="0" step="0.01" /></div>
        <div class="form-field full"><label>Certificate file</label><input id="ap_file" type="file" /></div>
      </div><button class="btn btn-primary" style="margin-top:12px;" onclick="Commerce.saveAppraisal()">Save</button></div>`;
    document.getElementById("modalBackdrop").hidden = false;
  },

  async saveAppraisal() {
    try {
      const cardId = document.getElementById("ap_card").value;
      let fileId;
      const file = document.getElementById("ap_file").files?.[0];
      if (file) {
        const uploaded = await API.files.upload({ file, ownerType: "appraisal", ownerId: cardId, visibility: "private" });
        fileId = uploaded.id;
      }
      await API.floor.addAppraisal({
        cardId,
        lab: document.getElementById("ap_lab").value,
        certNumber: document.getElementById("ap_num").value,
        appraisalValue: Number(document.getElementById("ap_val").value || 0),
        fileId,
      });
      closeModal();
      Commerce.renderFloor();
    } catch (e) { showToast(e.message); }
  },

  async paintRepairs() {
    const res = await Commerce._get(() => API.floor.repairs());
    const rows = res.repairs || [];
    const body = document.getElementById("commerceBody");
    if (!body) return;
    body.innerHTML = Commerce.note(res.error) + `
      <button class="btn btn-primary" onclick="Commerce.newRepair()">Intake</button>
      <div class="card" style="overflow-x:auto;margin-top:12px;"><table class="table">
        <thead><tr><th>Repair</th><th>Client</th><th>Status</th><th class="right">Charge</th><th>Warranty</th><th></th></tr></thead>
        <tbody>${rows.map(r => `<tr>
          <td>${esc(r.repair_number)}</td><td>${esc(r.client?.name || "")}</td><td>${esc(r.status)}</td>
          <td class="right">${inr(r.service_charge)}</td><td>${esc(r.warranty_until || "")}</td>
          <td>${r.status !== "picked_up" ? `<button class="btn btn-sm" onclick="Commerce.advanceRepair('${r.id}','${r.status}')">Next</button>` : "Picked up"}</td>
        </tr>`).join("") || `<tr><td colspan="6" class="empty">No repairs</td></tr>`}</tbody>
      </table></div>`;
  },

  newRepair() {
    const clients = (DATA.clients || []).map(c => `<option value="${esc(c.id)}">${esc(c.name || c.code)}</option>`).join("");
    document.getElementById("modal").innerHTML = `
      <div class="modal-header"><div><h2 class="modal-title">Repair intake</h2></div><button class="modal-close" onclick="closeModal()">×</button></div>
      <div class="modal-body"><div class="form-grid">
        <div class="form-field"><label>Client</label><select id="rp_client">${clients}</select></div>
        <div class="form-field"><label>Service charge USD</label><input id="rp_fee" type="number" min="0" step="0.01" value="0" /></div>
        <div class="form-field"><label>Warranty until</label><input id="rp_w" type="date" /></div>
        <div class="form-field full"><label>Intake notes</label><textarea id="rp_notes" rows="3"></textarea></div>
      </div><button class="btn btn-primary" style="margin-top:12px;" onclick="Commerce.saveRepair()">Save intake</button></div>`;
    document.getElementById("modalBackdrop").hidden = false;
  },

  async saveRepair() {
    try {
      await API.floor.addRepair({
        clientId: document.getElementById("rp_client").value || undefined,
        intakeNotes: document.getElementById("rp_notes").value,
        serviceCharge: Number(document.getElementById("rp_fee").value || 0),
        warrantyUntil: document.getElementById("rp_w").value || undefined,
      });
      closeModal();
      Commerce.renderFloor();
    } catch (e) { showToast(e.message); }
  },

  async advanceRepair(id, status) {
    const next = { intake: "in_shop", in_shop: "ready", ready: "picked_up" }[status];
    if (!next) return;
    try { await API.floor.repairStatus(id, next); Commerce.renderFloor(); }
    catch (e) { showToast(e.message); }
  },

  async paintTags() {
    const cards = (DATA.cards || []).filter(c => c.dbId);
    const opts = cards.map(c => `<option value="${esc(c.dbId)}">${esc(c.id)} · ${esc(c.title)}</option>`).join("");
    const body = document.getElementById("commerceBody");
    if (!body) return;
    body.innerHTML = `
      <div class="card">
        <div class="card-title">Print a tag</div>
        <div class="form-grid">
          <div class="form-field full"><label>Piece or order</label><select id="tg_card">${opts}</select></div>
        </div>
        <button class="btn btn-primary" style="margin-top:12px;" onclick="Commerce.makeTag()">Create QR</button>
        <div id="tg_out" style="margin-top:16px;"></div>
      </div>
      <div class="card">
        <div class="card-title">Scan a tag</div>
        <video id="qrVideo" playsinline style="width:100%;max-width:360px;border-radius:8px;background:#000;"></video>
        <div style="display:flex;gap:8px;margin-top:8px;">
          <button class="btn" onclick="Commerce.startScan()">Start camera</button>
          <button class="btn" onclick="Commerce.stopScan()">Stop</button>
        </div>
        <div class="form-field" style="margin-top:12px;"><label>Or type the code</label>
          <input id="tg_code" placeholder="AUR-…" />
          <button class="btn" style="margin-top:8px;" onclick="SearchUI.openTag(document.getElementById('tg_code').value)">Open</button>
        </div>
      </div>`;
  },

  async makeTag() {
    try {
      const tag = await API.floor.makeTag({ targetType: "card", targetId: document.getElementById("tg_card").value });
      const svg = await API.floor.tagSvg(tag.code);
      document.getElementById("tg_out").innerHTML = `<div>${svg}</div><div style="margin-top:8px;font-weight:700;">${esc(tag.code)}</div>`;
    } catch (e) { showToast(e.message); }
  },

  async startScan() {
    if (!("BarcodeDetector" in window)) { showToast("This browser cannot scan QR codes. Type the code instead."); return; }
    const video = document.getElementById("qrVideo");
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    Commerce._scanStream = stream;
    video.srcObject = stream;
    await video.play();
    const det = new BarcodeDetector({ formats: ["qr_code"] });
    Commerce._scanTimer = setInterval(async () => {
      try {
        const codes = await det.detect(video);
        const raw = codes[0]?.rawValue || "";
        const tag = (raw.match(/tag=([A-Za-z0-9-]+)/) || raw.match(/(AUR-[A-F0-9]+)/i) || [])[1];
        if (tag) { Commerce.stopScan(); SearchUI.openTag(tag); }
      } catch (e) { /* frame not ready */ }
    }, 400);
  },

  stopScan() {
    clearInterval(Commerce._scanTimer);
    Commerce._scanStream?.getTracks().forEach(t => t.stop());
    Commerce._scanStream = null;
  },
};

const SearchUI = {
  bind() {
    const input = document.getElementById("globalSearch");
    if (!input || input.dataset.bound) return;
    input.dataset.bound = "1";
    const box = document.createElement("div");
    box.id = "searchResults";
    box.className = "search-results";
    box.hidden = true;
    (input.closest(".topbar-search") || input.parentElement).appendChild(box);
    input.addEventListener("input", () => {
      clearTimeout(SearchUI._t);
      SearchUI._t = setTimeout(() => SearchUI.run(input.value), 180);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); SearchUI.close(); }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && document.querySelector(".topbar")?.classList.contains("search-open")) SearchUI.close();
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".topbar-search") && !e.target.closest(".search-toggle")) box.hidden = true;
    });
  },

  close() {
    document.querySelector(".topbar")?.classList.remove("search-open");
    const box = document.getElementById("searchResults");
    const input = document.getElementById("globalSearch");
    if (box) box.hidden = true;
    if (input) input.blur();
  },

  toggle() {
    const bar = document.querySelector(".topbar");
    if (!bar) return;
    if (bar.classList.contains("search-open")) { SearchUI.close(); return; }
    bar.classList.add("search-open");
    document.getElementById("globalSearch")?.focus();
  },

  async run(raw) {
    const seq = (SearchUI._seq = (SearchUI._seq || 0) + 1);
    const q = String(raw || "").trim();
    const box = document.getElementById("searchResults");
    if (!box) return;
    if (q.length < 2) {
      if (seq === SearchUI._seq) box.hidden = true;
      return;
    }
    let results = [];
    try {
      if (window.API?.commerce?.search && window.__AURUM_LIVE__) {
        const res = await API.commerce.search(q);
        results = res.results || [];
      }
    } catch (err) {
      results = SearchUI.local(q);
    }
    if (seq !== SearchUI._seq) return;
    if (!results.length) results = SearchUI.local(q);
    const designer = ((typeof AppState !== "undefined" && AppState.role) || "").toLowerCase() === "designer";
    if (designer) results = results.filter(r => r.type !== "client" && r.type !== "invoice" && r.type !== "quote" && r.type !== "payment");
    box.hidden = false;
    box.innerHTML = results.length
      ? results.map((r, i) => `<button type="button" class="search-hit" onclick="SearchUI.open(${i})"><span class="search-kind">${esc(r.type)}</span> ${esc(r.title || r.code || "")}</button>`).join("")
      : `<div class="search-hit">No matches</div>`;
    SearchUI._hits = results;
  },

  local(q) {
    const s = q.toLowerCase();
    const has = (...parts) => parts.filter(Boolean).join(" ").toLowerCase().includes(s);
    const designer = ((typeof AppState !== "undefined" && AppState.role) || "").toLowerCase() === "designer";
    const out = [];
    (DATA.boards || []).filter(b => has(b.name)).slice(0, 5).forEach(b => out.push({ type: "board", id: b.id, title: b.name }));
    (DATA.cards || []).filter(c => has(c.title, c.id, c.code)).slice(0, 6).forEach(c => out.push({ type: "card", id: c.id, title: c.title, code: c.id }));
    if (!designer) {
      (DATA.clients || []).filter(c => has(c.name, c.code, c.email)).slice(0, 5).forEach(c => out.push({ type: "client", id: c.id, title: c.name, code: c.code }));
      (DATA.invoices || []).filter(i => has(i.id, i.clientName)).slice(0, 5).forEach(i => out.push({ type: "invoice", id: i.dbId || i.id, title: i.id }));
    }
    (DATA.cards || []).forEach(c => (c.attachments || []).forEach(a => {
      if (has(a.name)) out.push({ type: "file", id: c.id, title: a.name, ownerType: "card" });
    }));
    return out.slice(0, 12);
  },

  open(index) {
    const hit = (SearchUI._hits || [])[index];
    document.getElementById("searchResults").hidden = true;
    if (!hit) return;
    if (hit.type === "card" || hit.type === "file") {
      const card = (DATA.cards || []).find(c => c.id === hit.id || c.dbId === hit.id || c.id === hit.code);
      navigate("kanban");
      if (card && window.Kanban) Kanban.openCard(card.id, AppState.role);
      else showToast(hit.title || "Open the card from the board");
      return;
    }
    if (hit.type === "client") {
      const cl = typeof clientById === "function" ? clientById(hit.id) : null;
      navigate("clients");
      if (cl && window.Clients?.openProfile) Clients.openProfile(hit.id, AppState.role);
      else showToast(hit.title || "Client");
      return;
    }
    if (hit.type === "invoice") {
      const inv = (DATA.invoices || []).find(i => i.id === hit.id || i.dbId === hit.id || i.id === hit.title);
      navigate("finance.invoices");
      if (inv && window.Finance?.viewInvoice) Finance.viewInvoice(inv.id);
      else showToast(hit.title || "Invoice");
      return;
    }
    if (hit.type === "board") {
      AppState.navigate("kanban");
      if (window.Kanban?.openBoard) Kanban.openBoard(hit.id);
      return;
    }
  },

  async openTag(code) {
    const clean = String(code || "").trim();
    if (!clean) return;
    try {
      const tag = await API.floor.resolveTag(clean);
      if (tag.target_type === "card") {
        const card = (DATA.cards || []).find(c => c.dbId === tag.target_id || c.id === tag.ref);
        navigate("kanban");
        if (card && window.Kanban) Kanban.openCard(card.id, AppState.role);
        else showToast(tag.title || tag.ref || "Tag opened");
        return;
      }
      showToast(tag.title || "Catalog piece");
      navigate("catalog");
    } catch (e) { showToast(e.message || "Tag not found"); }
  },

  async consumePending() {
    const tag = sessionStorage.getItem("aurum_pending_tag");
    const pay = sessionStorage.getItem("aurum_pending_pay");
    if (pay && window.Forms?.newPayment) {
      sessionStorage.removeItem("aurum_pending_pay");
      const invoice = (DATA.invoices || []).find(i => i.id === pay || i.dbId === pay);
      setTimeout(() => Forms.newPayment(invoice?.id || pay), 400);
    }
    if (tag) {
      sessionStorage.removeItem("aurum_pending_tag");
      setTimeout(() => SearchUI.openTag(tag), 400);
    }
    const cardId = sessionStorage.getItem("aurum_pending_card");
    if (cardId && !SearchUI._cardWait) {
      const openCardLink = () => {
        const card = (DATA.cards || []).find(c => c.id === cardId || c.dbId === cardId || c.code === cardId);
        if (!card || !window.Kanban) return false;
        sessionStorage.removeItem("aurum_pending_card");
        AppState.view = "kanban";
        Kanban.view = "projects";
        Kanban.openCard(card.id, AppState.role);
        AppState.refresh();
        return true;
      };
      if (!openCardLink()) {
        let left = 20;
        SearchUI._cardWait = setInterval(() => {
          left -= 1;
          if (openCardLink() || left <= 0) {
            clearInterval(SearchUI._cardWait);
            SearchUI._cardWait = null;
            if (left <= 0 && sessionStorage.getItem("aurum_pending_card") === cardId) {
              sessionStorage.removeItem("aurum_pending_card");
              if (typeof showToast === "function") showToast("That card is not on this account");
            }
          }
        }, 300);
      }
    }
  },
};
