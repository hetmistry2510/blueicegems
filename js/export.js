/* =============================================================
   Export utilities - CSV download + print-to-PDF windows
   Used by: Reports, Finance, Clients, Team, Activity Log, Cards
   ============================================================= */

const Exporter = {
  /** CSS for the "Design" column + click-to-enlarge viewer inside print windows. */
  DESIGN_CSS: `
    .design-cell { display:flex; flex-wrap:wrap; gap:6px; }
    .design-thumb { width:84px; height:84px; object-fit:cover; border:1px solid #d3d8e2; border-radius:6px; cursor:zoom-in; }
    .design-hint { font-size:10px; color:#8c95a8; margin-top:4px; }
    #designLightbox { display:none; position:fixed; inset:0; background:rgba(0,0,0,.85); z-index:9999; align-items:center; justify-content:center; padding:20px; cursor:zoom-out; }
    #designLightbox.open { display:flex; }
    #designLightbox img { max-width:100%; max-height:100%; border-radius:8px; background:#fff; }
    @media print { #designLightbox, .design-hint { display:none !important; } .design-thumb { width:110px; height:110px; } }
  `,

  /** Lightbox markup + script (goes at the end of a print window's <body>). */
  DESIGN_LIGHTBOX: '<div id="designLightbox" onclick="this.classList.remove(\'open\')"><img alt="Design"></div>' +
    '<script>function openDesign(src){var lb=document.getElementById("designLightbox");lb.querySelector("img").src=src;lb.classList.add("open");}' +
    'document.addEventListener("keydown",function(e){if(e.key==="Escape")document.getElementById("designLightbox").classList.remove("open");});<\/script>',

  /** "Payment Proof" section for an invoice PDF (screenshots uploaded when recording payments). */
  paymentProofHtml(invoiceId) {
    const pays = (typeof DATA !== "undefined" && DATA.payments || [])
      .filter(p => p.invoice === invoiceId && (p.screenshots || []).length);
    if (!pays.length) return "";
    const e = v => String(v == null ? "" : v).replace(/&/g,"&amp;").replace(/</g,"&lt;");
    return '<h2>Payment Proof</h2><table><tr><th>Payment</th><th>Date</th><th class="right">Amount</th><th>Proof</th></tr>' +
      pays.map(p => `<tr><td>${e(p.id)}</td><td>${e(p.date)}</td><td class="right">$${Number(p.amount || 0).toLocaleString("en-IN")}</td><td>${Exporter.designCell(p.screenshots)}</td></tr>`).join("") +
      '</table>';
  },

  /** In-app full-size image viewer (click anywhere / Esc to close). */
  viewImage(src) {
    const old = document.getElementById("appImageViewer");
    if (old) old.remove();
    const el = document.createElement("div");
    el.id = "appImageViewer";
    el.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px;cursor:zoom-out;";
    el.innerHTML = `<img src="${src}" alt="Design" style="max-width:100%;max-height:100%;border-radius:8px;background:#fff;">`;
    const close = () => { el.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = e => { if (e.key === "Escape") close(); };
    el.onclick = close;
    document.addEventListener("keydown", onKey);
    document.body.appendChild(el);
  },

  /** HTML for a table cell listing clickable design thumbnails (images stored on the invoice). */
  designCell(urls) {
    const list = (urls || []).filter(Boolean);
    if (!list.length) return '<span class="muted">-</span>';
    return '<div class="design-cell">' +
      list.map((u, i) => `<img class="design-thumb" src="${u}" alt="Design ${i + 1}" title="Click to view" onclick="openDesign(this.src)">`).join("") +
      '</div><div class="design-hint">Click a design to view it</div>';
  },

  /** Download rows as a CSV file. headers: string[], rows: array of arrays. */
  csv(filename, headers, rows) {
    const esc = v => {
      const s = String(v == null ? "" : v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = [headers.map(esc).join(",")];
    for (const r of rows) lines.push(r.map(esc).join(","));
    // ﻿ BOM so Excel opens UTF-8 ($, names) correctly
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename.endsWith(".csv") ? filename : filename + ".csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    showToast("📥 " + a.download + " downloaded");
  },

  /**
   * Open a print-ready window (user saves as PDF via the browser dialog).
   * Used for "Export PDF" / invoice PDFs / receipts.
   */
  print(title, bodyHtml, opts) {
    const bare = !!(opts && opts.bare);
    const w = window.open("", "_blank", "width=900,height=700");
    if (!w) { showToast("⚠ Allow pop-ups to export PDF"); return; }
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${title}</title>
      <style>
        body { font-family: -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #1a1f36; margin: ${bare ? "0" : "32px"}; }
        h1 { font-size: 20px; margin: 0 0 4px; } h2 { font-size: 15px; margin: 18px 0 8px; }
        .muted { color: #8c95a8; font-size: 12px; }
        table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px; }
        th { text-align: left; background: #f1f3f8; padding: 8px 10px; border-bottom: 2px solid #d3d8e2; }
        td { padding: 8px 10px; border-bottom: 1px solid #e5e8ef; }
        .right { text-align: right; }
        .total { font-weight: 700; font-size: 15px; }
        .brand { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #1e2a5e; padding-bottom: 12px; margin-bottom: 16px; }
        .brand .logo { font-family: Georgia, serif; font-size: 24px; font-weight: 700; color: #1e2a5e; }
        .pill { display: inline-block; padding: 2px 10px; border-radius: 10px; font-size: 11px; font-weight: 700; background: #e8ecf7; color: #1e2a5e; }
        /* This popup writes its own standalone document (see Exporter.print
           below), so nothing in styles.css - including its extensive mobile
           work - ever reaches it. Without the viewport tag above, a phone
           browser renders this at desktop width and shrinks the whole page
           to fit, making it unreadable without pinch-zoom. This block is
           the mobile-equivalent of styles.css's own @media (max-width: 640px)
           section, scoped down to just what this popup actually needs. */
        @media (max-width: 640px) {
          body { margin: ${bare ? "0" : "16px"}; font-size: 13px; }
          h1 { font-size: 17px; }
          .brand .logo { font-size: 19px; }
          .brand { flex-direction: column; align-items: flex-start; gap: 4px; }
          /* Item tables (invoices) can have more columns than a narrow
             screen fits - scroll the table itself rather than shrinking
             its text past readable, matching the same tradeoff styles.css
             makes for .matrix-table on the main app. */
          table { display: block; overflow-x: auto; -webkit-overflow-scrolling: touch; white-space: nowrap; font-size: 12px; }
        }
        /* Zero page margin hides the browser header/footer
           ("about:blank" and "1/1") in Chrome and Edge. */
        @page { margin: 0; }
        @media print { body { margin: ${bare ? "0" : "12mm"}; } }
        ${Exporter.DESIGN_CSS}
      </style></head><body>
      ${bare ? "" : `<div class="brand"><div class="logo">Gateway of Diamonds</div><div class="muted">${new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</div></div>`}
      ${bodyHtml}
      ${Exporter.DESIGN_LIGHTBOX}
      <script>window.onload = () => setTimeout(() => window.print(), 250);<\/script>
      </body></html>`);
    w.document.close();
  },

  /** Letterhead used when company settings are still blank. */
  letterheadDefaults() {
    return {
      name: "Gateway of Diamonds",
      address: "48 STREET, 48 WEST 600 SUITE New York 10036|U.S.A",
      phone: "646 284 1191",
      email: "gatewayofdiamonds@gmail.com",
      bankName: "Bank of America",
      accountName: "GATEWAY OF DIAMONDS LLC",
      accountNumber: "483115310451",
      zelle: "gatewayofdiamonds@gmail.com",
      achRouting: "021000322",
      wireRouting: "026009593",
      terms: "All sales are final (no returns/exchanges except for manufacturing defects). Goods are conflict-free regarding Russia (EU 833/2014 compliant), explicitly disclosed as laboratory-grown diamonds, and remain property of Gateway of Diamonds LLC until paid in full. Late payments incur a 2.5% monthly interest charge.",
    };
  },

  companyProfile() {
    const fromData = (typeof DATA !== "undefined" && DATA.company) || {};
    const extra = (typeof window !== "undefined" && window.AURUM_COMPANY) || {};
    const defaults = Exporter.letterheadDefaults();
    const profile = { ...defaults, ...fromData, ...extra };
    for (const key of Object.keys(defaults)) {
      if (!String(profile[key] ?? "").trim()) profile[key] = defaults[key];
    }
    const raw = String(profile.name || "").trim();
    if (!raw || /^aurum(\s+erp)?$/i.test(raw)) profile.name = "Gateway of Diamonds";
    if (/^aurum(\s+erp)?$/i.test(String(profile.accountName || "").trim())) profile.accountName = "GATEWAY OF DIAMONDS LLC";
    return profile;
  },

  /** GOD mark the user added under images/. Absolute so the print window can load it. */
  logoUrl() {
    const file = "images/Gateway of Diamond-Logo-GOD PNG.png";
    if (typeof window === "undefined" || !window.location) return file;
    const encoded = "images/" + encodeURIComponent("Gateway of Diamond-Logo-GOD PNG.png");
    const loc = window.location;
    if (loc.protocol === "file:") {
      const href = String(loc.href || "").split("#")[0];
      const base = href.slice(0, href.lastIndexOf("/") + 1);
      return base + encoded;
    }
    const path = loc.pathname || "/";
    const dir = path.endsWith("/") ? path : path.replace(/[^/]*$/, "");
    return loc.origin + dir + encoded;
  },

  /** http(s) or a data-image URL that is safe to put in an img src. */
  safeImageSrc(url) {
    const s = String(url || "").trim();
    if (/^https?:\/\//i.test(s)) return s;
    if (/^data:image\/(?:jpeg|jpg|png|webp|gif);/i.test(s)) return s;
    return "";
  },

  /** One client invoice: every product, qty, rate, amount, ready to print or save as PDF. */
  invoiceFromRecord(inv) {
    const cl = (inv && inv.client) || (typeof clientById === "function" ? clientById(inv?.clientId) : null);
    const lines = (inv && Array.isArray(inv.lines) && inv.lines.length) ? inv.lines : null;
    const fallbackTotal = Number(inv?.subtotal) || Number(inv?.amount) || 0;
    const items = lines ? lines.map(line => ({
      item: line.item || "Item",
      description: line.description || "",
      quantity: Number(line.quantity ?? line.qty) || 1,
      unit: line.unit || "pcs",
      rate: Number(line.rate ?? line.unit_price) || 0,
      amount: Number(line.total ?? line.amount) || ((Number(line.quantity ?? line.qty) || 1) * (Number(line.rate ?? line.unit_price) || 0)),
      image: Exporter.safeImageSrc(line.image || line.imageUrl),
    })) : [{
      item: inv?.description || "Jewelry order",
      description: "",
      quantity: 1,
      unit: "pcs",
      rate: fallbackTotal,
      amount: fallbackTotal,
    }];
    const subtotal = items.reduce((s, line) => s + (Number(line.amount) || 0), 0);
    const shipping = Number(inv?.shipping) || 0;
    const stateTax = Number(inv?.stateTax) || 0;
    const localTax = Number(inv?.localTax) || 0;
    const total = Number(inv?.amount) || (subtotal + shipping + stateTax + localTax);
    const paid = Number(inv?.paid) || 0;
    const addressBits = String(cl?.address || "").split(/\n/).map(s => s.trim()).filter(Boolean);
    const city = cl?.city && cl.city !== "-" ? cl.city : "";
    const bill = [
      cl?.name || inv?.clientName || "",
      cl?.contact || "",
      ...addressBits,
      city,
      cl?.phone || "",
      cl?.email || "",
    ].filter(Boolean);
    return {
      number: inv?.id || "DRAFT",
      date: inv?.date || "",
      dueDate: inv?.dueDate || "",
      terms: inv?.termsLabel || cl?.terms || "Due on Receipt",
      po: inv?.poNumber || "",
      notes: inv?.notes || "",
      bill,
      items,
      subtotal,
      shipping,
      stateTax,
      localTax,
      total,
      paid,
      balance: Math.max(0, total - paid),
    };
  },

  invoiceHtml(model) {
    const e = v => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
    const money = n => "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const plain = n => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const qty = n => {
      const v = Number(n);
      if (!Number.isFinite(v)) return "0.00";
      const rounded = Math.round(v * 1000) / 1000;
      return Math.abs(rounded - Math.round(rounded)) < 1e-9 ? rounded.toFixed(2) : String(rounded);
    };
    const dateLabel = iso => {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
      if (!m) return iso || "";
      const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      return `${m[3]} ${months[Number(m[2]) - 1] || ""} ${m[1]}`;
    };
    const co = Exporter.companyProfile();
    const legalName = /^gateway of diamonds$/i.test(String(co.name || "").trim())
      ? "GATEWAY OF DIAMONDS LLC"
      : String(co.name || "Gateway of Diamonds").toUpperCase();
    const address = String(co.address || "").split(/\s*\|\s*|\n/).map(s => s.trim()).filter(Boolean);
    const terms = co.terms || Exporter.letterheadDefaults().terms;
    const bank = [
      co.bankName ? `<div class="bank-name">${e(String(co.bankName).toUpperCase())}</div>` : "",
      co.accountName ? `<div>ACCOUNT NAME : ${e(co.accountName)}</div>` : "",
      co.zelle ? `<div>ZELLE : ${e(co.zelle)}</div>` : "",
      co.accountNumber ? `<div>ACCOUNT NUMBER : ${e(co.accountNumber)}</div>` : "",
      co.achRouting ? `<div>For electronic transfers, payments, direct deposits, and ordering checks: ${e(co.achRouting)}</div>` : "",
      co.wireRouting ? `<div>For U.S. wire transfers: ${e(co.wireRouting)}</div>` : "",
    ].filter(Boolean).join("");
    const rows = (model.items || []).map((line, i) => `
      <tr>
        <td class="num">${i + 1}</td>
        <td>
          <div class="item-line">
            ${line.image ? `<img class="item-photo" src="${e(line.image)}" alt="" />` : ""}
            <div>
              <div class="item-name">${e(line.item || "Item")}</div>
              ${line.description ? `<div class="item-desc">${e(line.description)}</div>` : ""}
            </div>
          </div>
        </td>
        <td class="num"><div>${e(qty(line.quantity))}</div><div class="unit">${e(line.unit || "pcs")}</div></td>
        <td class="num">${e(plain(line.rate))}</td>
        <td class="num">${e(plain(line.amount))}</td>
      </tr>`).join("");
    return `
      <style>
        .sheet { max-width: 760px; margin: 0 auto; padding: 28px 36px 48px; color: #1c1c1c; font-family: Arial, Helvetica, sans-serif; }
        .top, .mid { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
        .brand-lockup { width: 188px; }
        .logo { width: 188px; height: auto; display: block; }
        .wordmark { margin-top: 2px; text-align: center; color: #175c57; font-family: Georgia, "Times New Roman", serif; font-size: 13px; letter-spacing: 0.2px; }
        .co-block { margin-top: 16px; }
        .co { font-size: 13px; font-weight: 700; letter-spacing: 0.2px; }
        .co-line { font-size: 12px; line-height: 1.45; color: #222; }
        .doc-title { font-size: 28px; font-weight: 500; text-align: right; color: #222; }
        .doc-no { text-align: right; font-size: 13px; margin-top: 2px; }
        .bal-k { text-align: right; font-size: 12px; color: #555; margin-top: 14px; }
        .bal-v { text-align: right; font-size: 18px; font-weight: 700; }
        .mid { margin-top: 26px; }
        .k { font-size: 12px; color: #666; margin-bottom: 4px; }
        .bill-name { font-weight: 700; font-size: 13px; }
        .bill-line { font-size: 12px; line-height: 1.45; }
        .facts { width: auto; margin: 0; font-size: 12px; }
        .facts td { border: 0; background: transparent; padding: 2px 8px 2px 0; white-space: nowrap; }
        .items { margin-top: 18px; font-size: 12px; }
        .items th { background: #3a3a3a; color: #fff; border: 0; font-size: 12px; font-weight: 600; padding: 7px 8px; }
        .items td { border-bottom: 1px solid #e6e6e6; vertical-align: top; padding: 8px; }
        .num { text-align: right; }
        .item-name { font-weight: 700; text-transform: uppercase; }
        .item-desc, .unit { color: #444; font-size: 11px; }
        .item-line { display: flex; gap: 8px; align-items: flex-start; }
        .item-photo { width: 52px; height: 52px; object-fit: cover; border: 1px solid #d3d8e2; border-radius: 4px; }
        .sum { width: 280px; margin-left: auto; margin-top: 8px; font-size: 13px; }
        .sum table { margin: 0; }
        .sum td { border: 0; background: transparent; padding: 3px 8px; }
        .grand td { font-weight: 700; border-top: 1px solid #c5c9d1; }
        .due td { font-weight: 700; background: #ececec; }
        .notes { margin-top: 28px; font-size: 12px; min-height: 48px; }
        .bank-page { margin-top: 36px; font-size: 12px; line-height: 1.55; }
        .bank-name { font-weight: 700; margin-bottom: 4px; }
        .terms { margin-top: 16px; }
        .terms .k { font-weight: 700; color: #1c1c1c; }
        @media print {
          .sheet { padding: 14mm 12mm 16mm; }
          .items th, .due td { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      </style>
      <div class="sheet">
        <div class="top">
          <div class="brand-lockup">
            <img class="logo" src="${e(Exporter.logoUrl())}" alt="Gateway of Diamonds" />
            <div class="wordmark">Gateway of Diamonds</div>
          </div>
          <div>
            <div class="doc-title">Invoice</div>
            <div class="doc-no"># ${e(model.number || "")}</div>
            <div class="bal-k">Balance Due</div>
            <div class="bal-v">${e(money(model.balance))}</div>
          </div>
        </div>
        <div class="co-block">
          <div class="co">${e(legalName)}</div>
          ${address.map(line => `<div class="co-line">${e(line)}</div>`).join("")}
          ${co.phone ? `<div class="co-line">${e(co.phone)}</div>` : ""}
          ${co.email ? `<div class="co-line">${e(co.email)}</div>` : ""}
        </div>
        <div class="mid">
          <div>
            <div class="k">Bill To</div>
            ${(model.bill || []).map((line, i) => `<div class="${i === 0 ? "bill-name" : "bill-line"}">${e(line)}</div>`).join("")}
          </div>
          <table class="facts">
            <tr><td>Invoice Date</td><td>: ${e(dateLabel(model.date))}</td></tr>
            <tr><td>Terms</td><td>: ${e(model.terms || "Due on Receipt")}</td></tr>
            <tr><td>Due Date</td><td>: ${e(dateLabel(model.dueDate))}</td></tr>
            <tr><td>P.O.#</td><td>: ${e(model.po || "-")}</td></tr>
          </table>
        </div>
        <table class="items">
          <thead>
            <tr>
              <th class="num" style="width:36px;">#</th>
              <th>Item &amp; Description</th>
              <th class="num" style="width:90px;">Qty</th>
              <th class="num" style="width:90px;">Rate</th>
              <th class="num" style="width:110px;">Amount</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="sum">
          <table>
            <tr><td>Sub Total</td><td class="num">${e(plain(model.subtotal))}</td></tr>
            <tr><td>Shipping charge</td><td class="num">${e(plain(model.shipping))}</td></tr>
            ${model.stateTax ? `<tr><td>State sales tax</td><td class="num">${e(plain(model.stateTax))}</td></tr>` : ""}
            ${model.localTax ? `<tr><td>Local sales tax</td><td class="num">${e(plain(model.localTax))}</td></tr>` : ""}
            <tr class="grand"><td>Total</td><td class="num">${e(money(model.total))}</td></tr>
            <tr class="due"><td>Balance Due</td><td class="num">${e(money(model.balance))}</td></tr>
          </table>
        </div>
        ${model.notes ? `<div class="notes"><div class="k">Notes</div><div>${e(model.notes)}</div></div>` : `<div class="notes"><div class="k">Notes</div></div>`}
        <div class="bank-page">
          ${bank}
          <div class="terms">
            <div class="k">Terms &amp; Conditions</div>
            <div>${e(terms)}</div>
          </div>
        </div>
      </div>`;
  },
};

if (typeof window !== "undefined") window.Exporter = Exporter;