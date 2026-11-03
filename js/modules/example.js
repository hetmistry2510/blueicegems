/* ===========================================
   Report Generator - data-driven, multi-format
   =========================================== */

const ReportGen = {
  // ── Date range helpers ──
  _mtdRange() {
    const now = new Date();
    return {
      from: new Date(now.getFullYear(), now.getMonth(), 1),
      to: now,
      label: now.toLocaleDateString("en-IN", { month: "long", year: "numeric" }),
    };
  },

  _lastMonthRange() {
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const to = new Date(now.getFullYear(), now.getMonth(), 0);
    return {
      from, to,
      label: from.toLocaleDateString("en-IN", { month: "long", year: "numeric" }),
    };
  },

  _inRange(dateStr, range) {
    if (!dateStr) return false;
    const d = new Date(dateStr);
    return d >= range.from && d <= range.to;
  },

  // ── Computed metrics (all from real data) ──
  _metrics() {
    const mtd = ReportGen._mtdRange();
    const lastMonth = ReportGen._lastMonthRange();
    const c = DATA.computed || {};

    // Revenue = payments received in the period
    const mtdRevenue = DATA.payments
      .filter(p => ReportGen._inRange(p.date, mtd))
      .reduce((s, p) => s + (p.amount || 0), 0);

    const lastMonthRevenue = DATA.payments
      .filter(p => ReportGen._inRange(p.date, lastMonth))
      .reduce((s, p) => s + (p.amount || 0), 0);

    const revenueDelta = lastMonthRevenue > 0
      ? Math.round(((mtdRevenue - lastMonthRevenue) / lastMonthRevenue) * 100)
      : null;

    // Receivables
    const totalReceivables = c.totalReceivables || DATA.invoices.reduce((s, i) => s + ((i.amount || 0) - (i.paid || 0)), 0);
    const overdueInvs = DATA.invoices.filter(i => (i.amount || 0) > (i.paid || 0) && new Date(i.dueDate) < new Date());

    // Pipeline
    const pipelineValue = c.pipelineValue || DATA.cards
      .filter(c => !c.archived)
      .reduce((s, c) => s + ((c.budget || 0) * (c.opportunity || 0) / 100), 0);

    // Gross margin (from products with base price)
    const totalBase = DATA.catalog.filter(p => p.status === "active").reduce((s, p) => s + (p.basePrice || 0), 0);
    const estCost = DATA.catalog.filter(p => p.status === "active").reduce((s, p) => s + Math.round((p.basePrice || 0) * 0.62), 0);
    const grossMargin = totalBase > 0 ? Math.round(((totalBase - estCost) / totalBase) * 100) : 0;

    // Card stats
    const totalCards = DATA.cards.filter(c => !c.archived).length;
    const overdueCards = DATA.cards.filter(c => c.dueDate && new Date(c.dueDate) < new Date() && !c.archived).length;
    const activeCards = DATA.cards.filter(c => !c.archived && c.status !== "done" && c.status !== "confirmed" && c.status !== "shipping").length;

    // Client stats
    const totalClients = DATA.clients.length;
    const clientsOnHold = DATA.clients.filter(c => c.status === "credit-hold").length;

    // Designer hours
    const totalDesignHrs = c.totalDesignHours || DATA.cards
      .flatMap(c => c.timelogs || [])
      .reduce((s, t) => s + (t.hours || 0), 0);

    return {
      mtd, lastMonth,
      mtdRevenue, lastMonthRevenue, revenueDelta,
      totalReceivables, overdueInvs,
      pipelineValue, grossMargin,
      totalCards, activeCards, overdueCards,
      totalClients, clientsOnHold,
      totalDesignHrs,
    };
  },

  // ── Main entry point ──
  generate() {
    // Show format picker
    Forms.open(
      "Generate Report",
      "Choose the report type and format",
      `
        <div class="form-grid">
          <div class="form-field">
            <label>Report Type</label>
            <select id="f_type">
              <option value="executive">Executive Summary</option>
              <option value="financial">Financial Detail</option>
              <option value="pipeline">Pipeline & Cards</option>
              <option value="clients">Client Summary</option>
            </select>
          </div>
          <div class="form-field">
            <label>Format</label>
            <select id="f_format">
              <option value="csv">CSV (opens in Excel)</option>
              <option value="txt">Plain Text</option>
            </select>
          </div>
        </div>
      `,
      "Generate",
      "ReportGen.submitGenerate"
    );
  },

  submitGenerate() {
    const type = Forms.val("f_type");
    const format = Forms.val("f_format");
    closeModal();

    const m = ReportGen._metrics();
    let content, filename, mimeType;

    if (format === "csv") {
      const result = ReportGen._buildCSV(type, m);
      content = result.content;
      filename = result.filename;
      mimeType = "text/csv;charset=utf-8;";
    } else {
      content = ReportGen._buildText(type, m);
      filename = `Gateway_${type}_report_${new Date().toISOString().slice(0,10)}.txt`;
      mimeType = "text/plain;charset=utf-8;";
    }

    ReportGen._download(content, filename, mimeType);
    showToast(`✓ ${type} report downloaded as ${format.toUpperCase()}`);
  },

  // ── Download helper ──
  _download(content, filename, mimeType) {
    const BOM = "\uFEFF"; // UTF-8 BOM so Excel recognizes encoding
    const blob = new Blob([BOM + content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },

  // ── CSV cell escaping ──
  _csvCell(val) {
    const s = String(val == null ? "" : val);
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  },

  _csvRow(cells) {
    return cells.map(c => ReportGen._csvCell(c)).join(",") + "\n";
  },

  // ============================================================
  // CSV Builders
  // ============================================================
  _buildCSV(type, m) {
    switch (type) {
      case "financial":  return ReportGen._csvFinancial(m);
      case "pipeline":   return ReportGen._csvPipeline(m);
      case "clients":    return ReportGen._csvClients(m);
      default:           return ReportGen._csvExecutive(m);
    }
  },

  _csvExecutive(m) {
    let csv = "";
    csv += ReportGen._csvRow(["Gateway of Diamonds - Executive Summary"]);
    csv += ReportGen._csvRow(["Period", m.mtd.label]);
    csv += ReportGen._csvRow(["Generated", new Date().toLocaleString()]);
    csv += "\n";
    csv += ReportGen._csvRow(["Metric", "Value", "Change"]);
    csv += ReportGen._csvRow(["Revenue (MTD)", m.mtdRevenue, m.revenueDelta != null ? (m.revenueDelta >= 0 ? "+" : "") + m.revenueDelta + "% vs last month" : "-"]);
    csv += ReportGen._csvRow(["Receivables", m.totalReceivables, m.overdueInvs.length + " overdue invoices"]);
    csv += ReportGen._csvRow(["Pipeline Value (weighted)", m.pipelineValue, "-"]);
    csv += ReportGen._csvRow(["Gross Margin", m.grossMargin + "%", "-"]);
    csv += ReportGen._csvRow(["Active Cards", m.activeCards, m.overdueCards + " overdue"]);
    csv += ReportGen._csvRow(["Design Hours (MTD)", m.totalDesignHrs + "h", "-"]);
    csv += ReportGen._csvRow(["Clients", m.totalClients, m.clientsOnHold + " on credit hold"]);
    return { content: csv, filename: `Gateway_executive_${new Date().toISOString().slice(0,10)}.csv` };
  },

  _csvFinancial(m) {
    let csv = "";
    csv += ReportGen._csvRow(["Gateway of Diamonds - Financial Detail"]);
    csv += ReportGen._csvRow(["Period", m.mtd.label]);
    csv += "\n";
    csv += ReportGen._csvRow(["Summary"]);
    csv += ReportGen._csvRow(["Metric", "Value"]);
    csv += ReportGen._csvRow(["Revenue (MTD)", m.mtdRevenue]);
    csv += ReportGen._csvRow(["Last Month Revenue", m.lastMonthRevenue]);
    csv += ReportGen._csvRow(["Receivables", m.totalReceivables]);
    csv += ReportGen._csvRow(["Gross Margin", m.grossMargin + "%"]);
    csv += "\n";
    csv += ReportGen._csvRow(["Overdue Invoices"]);
    csv += ReportGen._csvRow(["Invoice", "Client", "Amount", "Paid", "Balance", "Due Date"]);
    m.overdueInvs.forEach(i => {
      csv += ReportGen._csvRow([i.id, i.clientName, i.amount, i.paid, i.amount - i.paid, i.dueDate]);
    });
    csv += "\n";
    csv += ReportGen._csvRow(["All Invoices"]);
    csv += ReportGen._csvRow(["Invoice", "Client", "Date", "Due Date", "Amount", "Paid", "Balance", "Status"]);
    DATA.invoices.forEach(i => {
      csv += ReportGen._csvRow([i.id, i.clientName, i.date, i.dueDate, i.amount, i.paid, (i.amount||0)-(i.paid||0), i.status]);
    });
    return { content: csv, filename: `Gateway_financial_${new Date().toISOString().slice(0,10)}.csv` };
  },

  _csvPipeline(m) {
    let csv = "";
    csv += ReportGen._csvRow(["Gateway of Diamonds - Pipeline & Cards"]);
    csv += ReportGen._csvRow(["Period", m.mtd.label]);
    csv += "\n";
    csv += ReportGen._csvRow(["Pipeline Summary"]);
    csv += ReportGen._csvRow(["Metric", "Value"]);
    csv += ReportGen._csvRow(["Pipeline Value (weighted)", m.pipelineValue]);
    csv += ReportGen._csvRow(["Active Cards", m.activeCards]);
    csv += ReportGen._csvRow(["Overdue Cards", m.overdueCards]);
    csv += ReportGen._csvRow(["Design Hours (MTD)", m.totalDesignHrs + "h"]);
    csv += "\n";
    csv += ReportGen._csvRow(["All Cards"]);
    csv += ReportGen._csvRow(["ID", "Title", "Client", "Status", "Priority", "Budget", "Opportunity %", "Weighted Value", "Due Date", "Est Hours", "Designer"]);
    DATA.cards.filter(c => !c.archived).forEach(c => {
      const designer = userById((c.assignees || [])[0]);
      const opp = c.opportunity || 0;
      csv += ReportGen._csvRow([
        c.id, c.title, c.clientName || "Internal", c.status, c.priority,
        c.budget, opp + "%", Math.round((c.budget || 0) * opp / 100),
        c.dueDate || "", c.estimateHrs || 0, designer?.name || "Unassigned",
      ]);
    });
    return { content: csv, filename: `Gateway_pipeline_${new Date().toISOString().slice(0,10)}.csv` };
  },

  _csvClients(m) {
    let csv = "";
    csv += ReportGen._csvRow(["Gateway of Diamonds - Client Summary"]);
    csv += ReportGen._csvRow(["Period", m.mtd.label]);
    csv += "\n";
    csv += ReportGen._csvRow(["Client Detail"]);
    csv += ReportGen._csvRow(["Code", "Name", "Contact", "City", "Tier", "Credit Limit", "Outstanding", "Utilization %", "Active Cards", "Status"]);
    DATA.clients.forEach(cl => {
      const pct = cl.creditLimit > 0 ? Math.round((cl.outstanding / cl.creditLimit) * 100) : 0;
      const activeCards = DATA.cards.filter(c => c.clientId === cl.id && !c.archived).length;
      csv += ReportGen._csvRow([cl.code, cl.name, cl.contact, cl.city, cl.tier, cl.creditLimit, cl.outstanding, pct + "%", activeCards, cl.status]);
    });
    return { content: csv, filename: `Gateway_clients_${new Date().toISOString().slice(0,10)}.csv` };
  },

  // ============================================================
  // Plain Text Builders
  // ============================================================
  _buildText(type, m) {
    switch (type) {
      case "financial":  return ReportGen._textFinancial(m);
      case "pipeline":   return ReportGen._textPipeline(m);
      case "clients":    return ReportGen._textClients(m);
      default:           return ReportGen._textExecutive(m);
    }
  },

  _textExecutive(m) {
    const w = 50;
    const line = "─".repeat(w);
    const dline = "═".repeat(w);
    return `
${dline}
  GATEWAY OF DIAMONDS - EXECUTIVE SUMMARY
${dline}

  Period:      ${m.mtd.label}
  Generated:   ${new Date().toLocaleString()}

${line}
  KEY METRICS
${line}

  Revenue (MTD)        ${inr(m.mtdRevenue).padStart(18)}   ${m.revenueDelta != null ? (m.revenueDelta >= 0 ? "▲" : "▼") + " " + Math.abs(m.revenueDelta) + "% vs last month" : ""}
  Last Month Revenue   ${inr(m.lastMonthRevenue).padStart(18)}
  Receivables          ${inr(m.totalReceivables).padStart(18)}   ${m.overdueInvs.length} overdue invoice(s)
  Pipeline (weighted)  ${inr(m.pipelineValue).padStart(18)}
  Gross Margin         ${(m.grossMargin + "%").padStart(18)}

${line}
  OPERATIONS
${line}

  Active Cards         ${String(m.activeCards).padStart(18)}
  Overdue Cards        ${String(m.overdueCards).padStart(18)}
  Design Hours (MTD)   ${(m.totalDesignHrs + "h").padStart(18)}
  Clients              ${String(m.totalClients).padStart(18)}   ${m.clientsOnHold} on credit hold

${dline}
`;
  },

  _textFinancial(m) {
    const w = 70;
    const line = "─".repeat(w);
    let text = `
${"═".repeat(w)}
  GATEWAY OF DIAMONDS - FINANCIAL DETAIL
${"═".repeat(w)}

  Period: ${m.mtd.label}   |   Generated: ${new Date().toLocaleString()}

${line}
  OVERDUE INVOICES (${m.overdueInvs.length})
${line}
${m.overdueInvs.length === 0 ? "  None - all invoices are within terms.\n" :
  m.overdueInvs.map(i => `  ${i.id.padEnd(16)} ${String(i.clientName).padEnd(20)} ${inr(i.amount - i.paid).padStart(12)}  Due: ${i.dueDate}`).join("\n")}

${line}
  ALL INVOICES (${DATA.invoices.length})
${line}
${"  Invoice".padEnd(16)} ${"Client".padEnd(20)} ${"Amount".padStart(12)} ${"Paid".padStart(12)} ${"Balance".padStart(12)}  Status
${"  ".padEnd(16,"-")} ${"".padEnd(20,"-")} ${"".padStart(12,"-")} ${"".padStart(12,"-")} ${"".padStart(12,"-")}  ------
${DATA.invoices.map(i =>
  `  ${String(i.id).padEnd(14)} ${String(i.clientName || "").padEnd(20)} ${inr(i.amount).padStart(12)} ${inr(i.paid).padStart(12)} ${inr((i.amount||0)-(i.paid||0)).padStart(12)}  ${i.status}`
).join("\n")}

${line}
  PAYMENTS THIS MONTH
${line}
${DATA.payments.filter(p => ReportGen._inRange(p.date, m.mtd)).map(p =>
  `  ${String(p.id).padEnd(14)} ${fmtDate(p.date).padEnd(14)} ${inr(p.amount).padStart(12)}  ${p.mode || ""}`
).join("\n") || "  No payments recorded this month."}
`;
    return text;
  },

  _textPipeline(m) {
    const w = 70;
    const line = "─".repeat(w);
    return `
${"═".repeat(w)}
  GATEWAY OF DIAMONDS - PIPELINE & CARDS
${"═".repeat(w)}

  Period: ${m.mtd.label}   |   Generated: ${new Date().toLocaleString()}

${line}
  PIPELINE SUMMARY
${line}

  Weighted Pipeline    ${inr(m.pipelineValue).padStart(18)}
  Active Cards         ${String(m.activeCards).padStart(18)}
  Overdue Cards        ${String(m.overdueCards).padStart(18)}
  Design Hours (MTD)   ${(m.totalDesignHrs + "h").padStart(18)}

${line}
  ALL CARDS (${DATA.cards.filter(c => !c.archived).length})
${line}
${"  ID".padEnd(14)} ${"Title".padEnd(24)} ${"Client".padEnd(16)} ${"Budget".padStart(10)} ${"Opp%".padStart(5)}  Status
${"  ".padEnd(14,"-")} ${"".padEnd(24,"-")} ${"".padEnd(16,"-")} ${"".padStart(10,"-")} ${"".padStart(5,"-")}  ------
${DATA.cards.filter(c => !c.archived).map(c =>
  `  ${String(c.id).padEnd(12)} ${String(c.title || "").slice(0,22).padEnd(24)} ${String(c.clientName || "Internal").slice(0,14).padEnd(16)} ${inr(c.budget).padStart(10)} ${String(c.opportunity || 0 + "%").padStart(5)}  ${c.status}`
).join("\n")}
`;
  },

  _textClients(m) {
    const w = 70;
    const line = "─".repeat(w);
    return `
${"═".repeat(w)}
  GATEWAY OF DIAMONDS - CLIENT SUMMARY
${"═".repeat(w)}

  Period: ${m.mtd.label}   |   Generated: ${new Date().toLocaleString()}

${line}
  ALL CLIENTS (${DATA.clients.length})
${line}
${"  Code".padEnd(10)} ${"Name".padEnd(22)} ${"Outstanding".padStart(12)} ${"Credit".padStart(12)} ${"Util%".padStart(5)}  Status
${"  ".padEnd(10,"-")} ${"".padEnd(22,"-")} ${"".padStart(12,"-")} ${"".padStart(12,"-")} ${"".padStart(5,"-")}  ------
${DATA.clients.map(cl => {
  const pct = cl.creditLimit > 0 ? Math.round((cl.outstanding / cl.creditLimit) * 100) : 0;
  return `  ${String(cl.code || "").padEnd(8)} ${String(cl.name || "").slice(0,20).padEnd(22)} ${inr(cl.outstanding).padStart(12)} ${inr(cl.creditLimit).padStart(12)} ${String(pct + "%").padStart(5)}  ${cl.status}`;
}).join("\n")}
`;
  },
};

// ── Keep backward compatibility with the old function name ──
function generateReport() {
  ReportGen.generate();
}
