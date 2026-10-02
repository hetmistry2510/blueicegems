/* =============================================================
   Export utilities — CSV download + print-to-PDF windows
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
    if (!list.length) return '<span class="muted">—</span>';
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
  print(title, bodyHtml) {
    const w = window.open("", "_blank", "width=900,height=700");
    if (!w) { showToast("⚠ Allow pop-ups to export PDF"); return; }
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${title}</title>
      <style>
        body { font-family: -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #1a1f36; margin: 32px; }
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
           below), so nothing in styles.css — including its extensive mobile
           work — ever reaches it. Without the viewport tag above, a phone
           browser renders this at desktop width and shrinks the whole page
           to fit, making it unreadable without pinch-zoom. This block is
           the mobile-equivalent of styles.css's own @media (max-width: 640px)
           section, scoped down to just what this popup actually needs. */
        @media (max-width: 640px) {
          body { margin: 16px; font-size: 13px; }
          h1 { font-size: 17px; }
          .brand .logo { font-size: 19px; }
          .brand { flex-direction: column; align-items: flex-start; gap: 4px; }
          /* Item tables (invoices) can have more columns than a narrow
             screen fits — scroll the table itself rather than shrinking
             its text past readable, matching the same tradeoff styles.css
             makes for .matrix-table on the main app. */
          table { display: block; overflow-x: auto; -webkit-overflow-scrolling: touch; white-space: nowrap; font-size: 12px; }
        }
        @media print { body { margin: 12mm; } }
        ${Exporter.DESIGN_CSS}
      </style></head><body>
      <div class="brand"><div class="logo">Aurum ERP</div><div class="muted">${new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</div></div>
      ${bodyHtml}
      ${Exporter.DESIGN_LIGHTBOX}
      <script>window.onload = () => setTimeout(() => window.print(), 250);<\/script>
      </body></html>`);
    w.document.close();
  },
};

if (typeof window !== "undefined") window.Exporter = Exporter;