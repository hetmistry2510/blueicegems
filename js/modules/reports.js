/* ===========================================
   Reports Module
   =========================================== */

const Reports = {
  period: "all",   // all | month | lastmonth | quarter | ytd

  setPeriod(p) { Reports.period = p; AppState.refresh(); },

  // Invoices within the selected period
  _periodInvoices() {
    if (Reports.period === "all") return DATA.invoices;
    const now = new Date();
    let start, end = now;
    if (Reports.period === "month")      start = new Date(now.getFullYear(), now.getMonth(), 1);
    else if (Reports.period === "lastmonth") { start = new Date(now.getFullYear(), now.getMonth() - 1, 1); end = new Date(now.getFullYear(), now.getMonth(), 0); }
    else if (Reports.period === "quarter")   start = new Date(now.getFullYear(), now.getMonth() - 3, 1);
    else if (Reports.period === "ytd")       start = new Date(now.getFullYear(), 0, 1);
    return DATA.invoices.filter(i => { const d = new Date(i.date); return d >= start && d <= end; });
  },
  _periodLabel() {
    return ({ all: "All time", month: "This Month", lastmonth: "Last Month", quarter: "Last Quarter", ytd: "Year to Date" })[Reports.period];
  },

  // ---- Exports ----
  exportPDF() {
    const invs = Reports._periodInvoices();
    const rev = invs.reduce((s,i)=>s+i.paid,0), invd = invs.reduce((s,i)=>s+i.amount,0);
    const byClient = {};
    invs.forEach(i => { byClient[i.clientName] = (byClient[i.clientName] || 0) + i.amount; });
    Exporter.print("Aurum Report", `
      <h1>Business Report — ${Reports._periodLabel()}</h1>
      <table>
        <tr><th>Metric</th><th class="right">Value</th></tr>
        <tr><td>Revenue collected</td><td class="right">${inr(rev)}</td></tr>
        <tr><td>Total invoiced</td><td class="right">${inr(invd)}</td></tr>
        <tr><td>Outstanding</td><td class="right">${inr(invd - rev)}</td></tr>
        <tr><td>Invoices</td><td class="right">${invs.length}</td></tr>
        <tr><td>Active clients</td><td class="right">${DATA.clients.length}</td></tr>
      </table>
      <h2>Sales by client</h2>
      <table><tr><th>Client</th><th class="right">Invoiced</th></tr>
        ${Object.entries(byClient).sort((a,b)=>b[1]-a[1]).map(([n,v]) => `<tr><td>${n}</td><td class="right">${inr(v)}</td></tr>`).join("")}
      </table>
    `);
  },

  buildReport() {
    document.getElementById("modal").innerHTML = `
      <div class="modal-header">
        <div><h2 class="modal-title">📊 Build Report</h2><div class="modal-subtitle">Pick what to include, then export</div></div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body">
        ${[["rb_sales","Sales by client",true],["rb_aging","Aging receivables",true],["rb_pay","Payments by mode",false],["rb_prod","Top products",false]]
          .map(([id,label,chk]) => `<label style="display:flex;gap:10px;padding:8px 0;font-size:14px;"><input type="checkbox" id="${id}" ${chk?'checked':''}/> ${label}</label>`).join("")}
        <div style="display:flex;gap:8px;margin-top:14px;">
          <button class="btn btn-primary" onclick="Reports.runBuiltReport()">Generate (print/PDF)</button>
          <button class="btn" onclick="closeModal()">Cancel</button>
        </div>
      </div>`;
    document.getElementById("modalBackdrop").hidden = false;
  },

  runBuiltReport() {
    const invs = Reports._periodInvoices();
    let html = `<h1>Custom Report — ${Reports._periodLabel()}</h1>`;
    if (document.getElementById("rb_sales")?.checked) {
      const byClient = {};
      invs.forEach(i => { byClient[i.clientName] = (byClient[i.clientName] || 0) + i.amount; });
      html += `<h2>Sales by client</h2><table><tr><th>Client</th><th class="right">Invoiced</th></tr>
        ${Object.entries(byClient).sort((a,b)=>b[1]-a[1]).map(([n,v]) => `<tr><td>${n}</td><td class="right">${inr(v)}</td></tr>`).join("")}</table>`;
    }
    if (document.getElementById("rb_aging")?.checked) {
      const today = new Date(); const buckets = { "0-30":0, "31-60":0, "61-90":0, "90+":0 };
      invs.filter(i=>i.status!=="paid").forEach(i => {
        const days = Math.round((today - new Date(i.dueDate)) / 86400000); const owed = i.amount - i.paid;
        if (days<=30) buckets["0-30"]+=owed; else if (days<=60) buckets["31-60"]+=owed; else if (days<=90) buckets["61-90"]+=owed; else buckets["90+"]+=owed;
      });
      html += `<h2>Aging receivables</h2><table><tr><th>Bucket</th><th class="right">Amount</th></tr>
        ${Object.entries(buckets).map(([b,v]) => `<tr><td>${b} days</td><td class="right">${inr(v)}</td></tr>`).join("")}</table>`;
    }
    if (document.getElementById("rb_pay")?.checked) {
      const byMode = {};
      DATA.payments.forEach(p => { byMode[p.mode] = (byMode[p.mode] || 0) + p.amount; });
      html += `<h2>Payments by mode</h2><table><tr><th>Mode</th><th class="right">Amount</th></tr>
        ${Object.entries(byMode).map(([m,v]) => `<tr><td>${m}</td><td class="right">${inr(v)}</td></tr>`).join("")}</table>`;
    }
    if (document.getElementById("rb_prod")?.checked) {
      html += `<h2>Top products</h2><table><tr><th>Product</th><th class="right">Base price</th></tr>
        ${DATA.catalog.slice().sort((a,b)=>b.basePrice-a.basePrice).slice(0,8).map(p => `<tr><td>${p.name}</td><td class="right">${inr(p.basePrice)}</td></tr>`).join("")}</table>`;
    }
    closeModal();
    Exporter.print("Custom Report", html);
  },

  exportGSTR() {
    const rows = Reports._periodInvoices().map(i => {
      const gst = Math.round(i.amount * 0.03), base = i.amount - gst;
      return [i.id, i.clientName, i.date, base, Math.round(gst/2), Math.round(gst/2), 0, i.amount];
    });
    Exporter.csv("GSTR-1", ["Invoice","Client","Date","Taxable Value","CGST","SGST","IGST","Total"], rows);
  },
  exportTally() {
    const rows = Reports._periodInvoices().map(i => [i.date, "Sales", i.clientName, i.id, i.amount, i.paid >= i.amount ? "Yes" : "No"]);
    Exporter.csv("tally-vouchers", ["Date","Voucher Type","Party","Reference","Amount","Settled"], rows);
  },
  exportZoho() {
    const rows = Reports._periodInvoices().map(i => [i.id, i.clientName, i.date, i.dueDate, i.amount, i.paid, i.status]);
    Exporter.csv("zoho-books-invoices", ["Invoice Number","Customer Name","Invoice Date","Due Date","Total","Paid","Status"], rows);
  },

  render(role) {
    const isOwner = role === "owner";
    const periodInvs = Reports._periodInvoices();
    const totalRev = periodInvs.reduce((s,i) => s + i.paid, 0);
    const totalInvoiced = periodInvs.reduce((s,i)=>s+i.amount,0);

    // Owner cost calculations
    let totalSalaryCost = 0;
    DATA.cards.forEach(c => (c.timelogs || []).forEach(t => {
      const u = userById(t.user);
      if (u) totalSalaryCost += u.hourlyCost * t.hours;
    }));
    const totalMaterial = DATA.cards.filter(c => c.finalPrice).reduce((s,c)=>s + c.finalPrice * 0.38, 0);
    const totalOverhead = DATA.cards.filter(c => c.finalPrice).reduce((s,c)=>s + c.finalPrice * 0.08, 0);
    const totalCost = totalSalaryCost + totalMaterial + totalOverhead;
    const grossProfit = totalRev - totalCost;
    const marginPct = totalRev > 0 ? Math.round((grossProfit / totalRev) * 100) : 0;

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Reports &amp; Analytics</h1>
          <div class="page-sub">${Reports._periodLabel()} · Live data</div>
        </div>
        <div class="page-actions">
          <select onchange="Reports.setPeriod(this.value)">
            <option value="all" ${Reports.period==='all'?'selected':''}>All Time</option>
            <option value="month" ${Reports.period==='month'?'selected':''}>This Month</option>
            <option value="lastmonth" ${Reports.period==='lastmonth'?'selected':''}>Last Month</option>
            <option value="quarter" ${Reports.period==='quarter'?'selected':''}>Last Quarter</option>
            <option value="ytd" ${Reports.period==='ytd'?'selected':''}>YTD</option>
          </select>
          <button class="btn" onclick="Reports.exportPDF()">📥 Export PDF</button>
          <button class="btn btn-primary" onclick="Reports.buildReport()">📊 Build Report</button>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat">
          <div class="stat-label">Total Revenue</div>
          <div class="stat-value">${inr(totalRev)}</div>
        </div>
        <div class="stat">
          <div class="stat-label">Invoiced</div>
          <div class="stat-value">${inr(totalInvoiced)}</div>
        </div>
        <div class="stat">
          <div class="stat-label">Active Orders</div>
          <div class="stat-value">${DATA.cards.filter(c=>c.status!=="shipping").length}</div>
        </div>
        ${isOwner ? `
          <div class="owner-only stat" style="border-left: 3px solid var(--color-accent);">
            <div class="stat-label">🔒 Gross Profit</div>
            <div class="stat-value">${inr(Math.round(grossProfit))}</div>
            <div class="stat-delta up">${marginPct}% margin</div>
          </div>
        ` : ""}
      </div>

      <div class="row-2">
        <div class="card">
          <div class="card-title">Sales by Client</div>
          <div class="bar-chart">
            ${DATA.clients
              .map(cl => ({
                name: clientLabel(cl.id),
                value: DATA.invoices.filter(i => i.clientId === cl.id).reduce((s,i)=>s+i.amount,0)
              }))
              .sort((a,b) => b.value - a.value)
              .slice(0, 7)
              .map(d => {
                const max = totalInvoiced;
                return `
                  <div class="bar-row">
                    <div class="bar-name">${d.name}</div>
                    <div class="bar-track"><div class="bar-fill" style="width:${d.value/max*100}%;"></div></div>
                    <div class="bar-value">${inr(d.value)}</div>
                  </div>
                `;
              }).join("")}
          </div>
        </div>
        <div class="card">
          <div class="card-title">Sales by Salesperson</div>
          ${DATA.users.filter(u => u.role === "sales").map(s => {
            const cards = DATA.cards.filter(c => (c.assignees || []).includes(s.id));
            const value = cards.reduce((sum,c) => sum + c.budget, 0);
            const weighted = cards.reduce((sum,c) => sum + c.budget * (c.opportunity || 0) / 100, 0);
            return `
              <div style="padding:14px 0;border-bottom:1px solid var(--color-border);">
                <div style="display:flex;justify-content:space-between;font-weight:600;">
                  <span>${s.name}</span><span>${inr(value)}</span>
                </div>
                <div style="font-size:11.5px;color:var(--color-text-muted);margin-top:2px;">
                  ${cards.length} cards · Weighted: ${inr(Math.round(weighted))}
                </div>
                <div class="progress" style="margin-top:6px;"><div class="progress-bar" style="width:${Math.min((weighted/value*100) || 0, 100)}%"></div></div>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      ${isOwner ? `
        <div class="owner-only" style="margin-bottom:18px;">
          <div class="owner-only-label">🔒 Owner-only — Profit &amp; Loss (May 2026)</div>
          <div class="row-3">
            <div>
              <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:0.5px;">Revenue</div>
              <div style="font-size:22px;font-weight:700;color:var(--color-success);margin-top:4px;">${inr(totalRev)}</div>
            </div>
            <div>
              <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:0.5px;">Total Cost</div>
              <div style="font-size:22px;font-weight:700;color:var(--color-danger);margin-top:4px;">${inr(Math.round(totalCost))}</div>
            </div>
            <div>
              <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:0.5px;">Gross Profit</div>
              <div style="font-size:22px;font-weight:700;color:var(--color-primary);margin-top:4px;">${inr(Math.round(grossProfit))} (${marginPct}%)</div>
            </div>
          </div>
          <div style="margin-top:14px;padding-top:14px;border-top:1px solid #e0c890;font-size:13px;">
            <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Designer salary cost</span><strong>${inr(Math.round(totalSalaryCost))}</strong></div>
            <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Material cost (gold, stones, findings)</span><strong>${inr(Math.round(totalMaterial))}</strong></div>
            <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Overhead (rent, utilities, admin)</span><strong>${inr(Math.round(totalOverhead))}</strong></div>
          </div>
        </div>
      ` : ""}

      <div class="row-2">
        <div class="card">
          <div class="card-title">Cycle Time by Stage (avg days)</div>
          <div class="bar-chart">
            ${[
              {name: "New → Sales", value: 1.2},
              {name: "Sales → In Progress", value: 0.8},
              {name: "In Progress → Done", value: 7.5},
              {name: "Design Changes loop", value: 3.2},
              {name: "Done → Confirmed", value: 2.1},
              {name: "Confirmed → Shipping", value: 14.5},
            ].map(d => `
              <div class="bar-row">
                <div class="bar-name">${d.name}</div>
                <div class="bar-track"><div class="bar-fill" style="width:${d.value/15*100}%"></div></div>
                <div class="bar-value">${d.value} days</div>
              </div>
            `).join("")}
          </div>
        </div>
        <div class="card">
          <div class="card-title">Top Products (revenue)</div>
          <div class="bar-chart">
            ${[
              {name: "Polki Choker Set", value: 770000},
              {name: "Solitaire Halo Ring", value: 425000},
              {name: "Tennis Bracelet", value: 396000},
              {name: "Chandelier Earrings", value: 290000},
              {name: "Bangle Pair (22k)", value: 250000},
            ].map(d => `
              <div class="bar-row">
                <div class="bar-name">${d.name}</div>
                <div class="bar-track"><div class="bar-fill" style="width:${d.value/770000*100}%;background:var(--color-accent);"></div></div>
                <div class="bar-value">${inr(d.value)}</div>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },
};

const Attendance = {
  render() {
    const WORKING_DAYS = 26;
    const HOURS_PER_DAY = 10;
    const REQUIRED_MONTH_HOURS = WORKING_DAYS * HOURS_PER_DAY;

    const today = new Date();
    const currentMonth = today.getMonth();
    const currentYear = today.getFullYear();

    // Current month attendance records only
    const monthRecords = (DATA.attendance || []).filter(a => {
      if (!a.date) return false;
      const d = new Date(a.date);
      return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    });

    const salaryMap = {
      "Aarav Mehta": 100000,
      "Priya Shah": 40000,
      "Vikram Joshi": 40000,
      "Neha Kapoor": 70000,
      "Riya Patel": 35000,
      "Karan Singh": 45000,
      "Anjali Rao": 30000,
      "Dev Sharma": 40000,
      "Meera Iyer": 50000,
      "Karthik Iyer": 38000,
      "Aanya Sharma": 40000
    };

    const employeeRows = (DATA.users || [])
      .filter(user =>
        ["owner", "sales", "hod", "designer", "accountant"].includes(user.role) &&
        user.name !== "Indi Jewels"
      )
      .map(user => {
        const records = monthRecords.filter(r => r.userId === user.id);

        const totalWorkedHours = records.reduce((sum, r) => {
          return sum + Number(r.workedHours || 0);
        }, 0);

        const latestRecord = records.length ? records[records.length - 1] : null;
        const inTime = latestRecord?.inTime || "-";
        const outTime = latestRecord?.outTime || "-";

        const preferredSalary = Number(
          user.monthlysalary ||
          salaryMap[user.name] ||
          0
        );

        const hourlyRate = preferredSalary / REQUIRED_MONTH_HOURS;
        const payableSalary = Math.round(hourlyRate * totalWorkedHours);

        const todayStr = new Date().toISOString().slice(0, 10);
        const todayRecord = monthRecords.find(
          r => r.userId === user.id && r.date === todayStr
        );

        const status = todayRecord ? "Present" : "Absent";

        return `
          <tr>
            <td>${user.name}</td>
            <td>${user.role}</td>
            <td>${preferredSalary.toLocaleString()}</td>
            <td>${inTime}</td>
            <td>${outTime}</td>
            <td>${totalWorkedHours.toFixed(2)} hrs</td>
            <td>₹${payableSalary.toLocaleString()}</td>
            <td>
              <span class="label-pill" style="
                background:${status === "Present" ? "#dcfce7" : "#fee2e2"};
                color:${status === "Present" ? "#166534" : "#991b1b"};
              ">
                ${status}
              </span>
            </td>
          </tr>
        `;
      })
      .join("");
      const selectedDepartment =
  document.getElementById("attendanceDepartment")?.value || "";

const selectedEmployee =
  document.getElementById("attendanceEmployee")?.value || "";

const selectedMonth =
  document.getElementById("attendanceMonth")?.value || "";
      const filteredAttendance = (DATA.attendance || []).filter(a => {

  const user = DATA.users.find(u => u.id === a.userId);

  if (!user) return false;

  // Department filter
  if (selectedDepartment && user.role !== selectedDepartment)
    return false;

  // Employee filter
  if (selectedEmployee && user.id !== selectedEmployee)
    return false;

  // Month filter
  if (selectedMonth !== "") {
    const month = new Date(a.date).getMonth();

    if (month != selectedMonth)
      return false;
  }

  return true;
});

const attendanceRows = filteredAttendance.map(a => `
<tr>
    <td>${a.date}</td>
    <td>${a.status || "Present"}</td>
    <td>${a.inTime || "-"}</td>
    <td>${a.outTime || "-"}</td>
</tr>
`).join("");
const employeeOptions = DATA.users.map(emp => `
  <option value="${emp.id}">
    ${emp.name}
  </option>
`).join("");

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Attendance</h1>
          <div class="page-sub">Monthly attendance & salary summary</div>
        </div>
      </div>
      <div class="card" style="margin-bottom:18px;padding:18px;">
  <div style="display:flex;gap:18px;flex-wrap:wrap;align-items:end;">

    <div style="min-width:220px;">
      <label style="display:block;font-weight:600;margin-bottom:6px;">
        Department
      </label>

      <select id="attendanceDepartment" class="input">
        <option>All Departments</option>
        <option>Owner</option>
        <option>Sales</option>
        <option>HOD</option>
        <option>Designer</option>
      </select>
    </div>

    <div style="min-width:220px;">
      <label style="display:block;font-weight:600;margin-bottom:6px;">
        Employee
      </label>

      <select id="attendanceEmployee" class="input">
        <option>All Employees</option>
         ${employeeOptions}
      </select>
    </div>

    <div style="min-width:220px;">
      <label style="display:block;font-weight:600;margin-bottom:6px;">
        Month
      </label>

      <select id="attendanceMonth" class="input">
      <option value="">All Months</option>
      <option value="0">January</option>
      <option value="1">February</option>
      <option value="2">March</option>
      <option value="3">April</option>
      <option value="4">May</option>
      <option value="5">June</option>
      <option value="6">July</option>
      <option value="7">August</option>
      <option value="8">September</option>
      <option value="9">October</option>
      <option value="10">November</option>
      <option value="11">December</option>
</select>
    </div>

  </div>
</div>

    

      <div class="card">
        <table class="table">
          <thead>
            <tr>
              <thead>
              <tr>
              <th>Date</th>
              <th>Status</th>
              <th>In Time</th>
              <th>Out Time</th>
              </tr>
              </thead>
            </tr>
          </thead>
          <tbody>
            ${attendanceRows}
          </tbody>
        </table>
      </div>
    `;

    document.getElementById("content").innerHTML = html;
  }
};