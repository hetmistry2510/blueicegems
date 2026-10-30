/* ===========================================
   Dashboard Module  -  role-specific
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
function localYMD(d) {
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return "";
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const day = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function mtdPayments() {
  const prefix = localYMD(new Date()).slice(0, 7);
  return (DATA.payments || []).filter(p => String(p.date || "").slice(0, 7) === prefix);
}

function mtdRevenue() {
  return mtdPayments().reduce((s, p) => s + (Number(p.amount) || 0), 0);
}

// ── Category label from card labels ──
function categoryLabel(labels) {
  if (!labels || !labels.length) return " - ";
  const map = {
    Necklace: "📿 Necklace", Ring: "💍 Ring", Earring: "💎 Earring",
    Pendant: "📍 Pendant", Bracelet: "💠 Bracelet", "Nose Pin": "💍 Nose Pin",
    Solitaire: "💎 Solitaire Halo",
  };
  return labels.map(l => map[l] || l).join(", ");
}

const Dashboard = {

  _salesChartMetric: 'revenue',
  _salesChartDays: 365,
  _selectedStatus: null,
  _selectedBoardId: null,

  setSalesChartMetric(metric) {
    Dashboard._salesChartMetric = metric;
    if (typeof ClientPortal !== "undefined" && ClientPortal._closeChartAmount) ClientPortal._closeChartAmount();
    const el = document.getElementById("dailySalesChartContainer");
    if (el) el.outerHTML = Dashboard.renderDailySalesChart();
    Dashboard._bindSalesChart();
  },

  setSalesChartDays(days) {
    Dashboard._salesChartDays = days;
    if (typeof ClientPortal !== "undefined" && ClientPortal._closeChartAmount) ClientPortal._closeChartAmount();
    const el = document.getElementById("dailySalesChartContainer");
    if (el) el.outerHTML = Dashboard.renderDailySalesChart();
    Dashboard._bindSalesChart();
  },

  // Same sideways chart as the client portal: bars keep their width,
  // and the chart opens on the latest day or month.
  _bindSalesChart() {
    const scroller = document.getElementById("dailySalesChartScroller");
    if (!scroller) return;
    const showLatest = () => { scroller.scrollLeft = scroller.scrollWidth; };
    showLatest();
    requestAnimationFrame(showLatest);
    scroller.onscroll = () => {
      if (typeof ClientPortal !== "undefined" && ClientPortal._closeChartAmount) ClientPortal._closeChartAmount();
    };
    const col = scroller.querySelector(".chart-bar-col");
    if (col && typeof ClientPortal !== "undefined" && ClientPortal._armChartDismiss) ClientPortal._armChartDismiss(col);
  },

  selectPipelineStatus(statusId, boardId) {
    Dashboard._selectedStatus = statusId;
    if (boardId) Dashboard._selectedBoardId = boardId;

    // 1. Update the showcase card
    const showcaseContainer = document.getElementById("pipelineCardsShowcase");
    if (showcaseContainer) {
      showcaseContainer.outerHTML = Dashboard.renderStatusShowcase();
    } else {
      Dashboard.render(AppState.role);
    }

    // 2. Update active style on all status rows
    const sLower = String(statusId).toLowerCase();
    document.querySelectorAll(".status-pipeline-row").forEach(row => {
      const rid = (row.getAttribute("data-status-id") || "").toLowerCase();
      const rname = (row.getAttribute("data-status-name") || "").toLowerCase();
      const indicator = row.querySelector(".status-row-indicator");
      const isMatch = (rid === sLower || rname === sLower || rname.includes(sLower) || sLower.includes(rname));
      if (isMatch) {
        row.classList.add("active-status-row");
        row.style.background = "var(--color-surface-2)";
        row.style.borderColor = "var(--color-primary)";
        if (indicator) {
          indicator.textContent = "● Viewing";
          indicator.style.fontWeight = "700";
          indicator.style.color = "var(--color-primary)";
        }
      } else {
        row.classList.remove("active-status-row");
        row.style.background = "transparent";
        row.style.borderColor = "transparent";
        if (indicator) {
          indicator.textContent = "→";
          indicator.style.fontWeight = "400";
          indicator.style.color = "var(--color-primary)";
        }
      }
    });

    // 3. Smooth scroll to showcase card so user sees the cards immediately
    const updated = document.getElementById("pipelineCardsShowcase");
    if (updated) {
      updated.scrollIntoView({ behavior: "smooth", block: "nearest" });
      updated.style.transition = "transform 0.25s ease, box-shadow 0.25s ease";
      updated.style.boxShadow = "0 0 0 3px var(--color-primary), 0 8px 24px rgba(201, 168, 108, 0.25)";
      setTimeout(() => {
        if (updated) updated.style.boxShadow = "";
      }, 1200);
    }
  },

  _getCardsForStatus(statusId, boardId) {
    if (!statusId) return [];
    const sLower = String(statusId).toLowerCase().trim();
    const sNorm = sLower.replace(/[s_-]+/g, "");
    return (DATA.cards || []).filter(c => {
      if (c.archived) return false;
      const cStatus = String(c.status || "").toLowerCase().trim();
      const cNorm = cStatus.replace(/[s_-]+/g, "");
      if (cStatus === sLower || cNorm === sNorm) return true;
      if ((sLower === "new" || sNorm.includes("newdesign")) && (c.approvalStatus === "pending" || cNorm.includes("newdesign") || cStatus === "new")) return true;
      if ((sNorm.includes("progress") || sLower === "progress") && cNorm.includes("progress")) return true;
      if ((sNorm.includes("revision") || sNorm.includes("change")) && (cNorm.includes("revision") || cNorm.includes("change"))) return true;
      if ((sNorm.includes("completed") || sLower === "done") && (cNorm.includes("completed") || cNorm.includes("done") || cStatus === "done")) return true;
      if ((sNorm.includes("sales") || sNorm.includes("awaiting")) && (cNorm.includes("sales") || cNorm.includes("awaiting") || c.approvalStatus === "pending")) return true;
      const col = (typeof getBoardColumn === "function" ? getBoardColumn(c.boardId, c.status) : null)
               || (typeof statusMeta === "function" ? statusMeta(c.status) : null);
      if (col) {
        const colId = String(col.id || "").toLowerCase().trim();
        const colName = String(col.name || "").toLowerCase().trim();
        if (colId === sLower || colName === sLower || colId.replace(/[s_-]+/g, "") === sNorm || colName.replace(/[s_-]+/g, "") === sNorm) return true;
      }
      return false;
    });
  },

  renderStatusShowcase() {
    const designBoard = Dashboard._designBoard() || (DATA.boards || [])[0];
    const boardId = Dashboard._selectedBoardId || designBoard?.id || "b1";
    const board = (DATA.boards || []).find(b => b.id === boardId) || designBoard;

    let statusId = Dashboard._selectedStatus;
    if (!statusId) {
      const pendingCount = (DATA.cards || []).filter(c => !c.archived && c.approvalStatus === "pending").length;
      if (pendingCount > 0) {
        statusId = "new";
      } else {
        const firstCol = board?.columns?.[0];
        statusId = firstCol ? firstCol.id : "new";
      }
      Dashboard._selectedStatus = statusId;
    }

    const sLower = String(statusId).toLowerCase();
    let col = board?.columns?.find(c => c.id === statusId || c.name.toLowerCase() === sLower);
    if (!col) {
      col = (DATA.boards || []).flatMap(b => b.columns || []).find(c => c.id === statusId || c.name.toLowerCase() === sLower);
    }
    const colName = col ? col.name : (statusId.replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase()));
    const colColor = col?.color || (statusId.includes("new") ? "var(--color-warning)" : "var(--color-primary)");

    const cards = Dashboard._getCardsForStatus(statusId, boardId);
    const totalVal = cards.reduce((sum, c) => sum + (Number(c.budget) || Number(c.finalPrice) || 0), 0);
    const isApprovalStage = statusId === "new" || sLower.includes("new") || cards.some(c => c.approvalStatus === "pending");
    const badgeText = isApprovalStage
      ? (cards.filter(c => c.approvalStatus === "pending").length > 0
          ? cards.filter(c => c.approvalStatus === "pending").length + " awaiting approval"
          : cards.length + " cards")
      : cards.length + (cards.length === 1 ? " card" : " cards");

    return `
      <div id="pipelineCardsShowcase" class="card" style="margin-top:18px;margin-bottom:20px;border-left:4px solid ${colColor};transition:all 0.3s ease;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <div class="card-title" style="margin:0;font-size:14px;font-weight:700;display:flex;align-items:center;flex-wrap:wrap;gap:6px;">
            <span>${esc(colName)}</span>
            <span class="label-pill" style="font-size:11px;">${badgeText}</span>
          </div>
          <div style="display:flex;align-items:center;gap:12px;font-size:11.5px;color:var(--color-text-muted);">
            <span>${cards.length} active · <strong>${inr(totalVal)}</strong></span>
            <button class="btn btn-sm btn-ghost" onclick="Dashboard.openPipelineStatus('${esc(statusId)}', '${esc(boardId)}')" style="font-size:11px;padding:3px 8px;color:var(--color-primary);" title="Open full board in Kanban">
              Open Board ↗
            </button>
          </div>
        </div>
        <div class="design-requests-scroll" style="max-height:280px;overflow-y:auto;-webkit-overflow-scrolling:touch;padding-right:4px;">
          ${cards.map(c => {
            const clientCode = esc(c.clientCode || (typeof clientById === "function" && clientById(c.clientId)?.code) || (typeof clientLabel === "function" && clientLabel(c.clientId)) || c.clientName || "CL-001");
            const metalOrCat = esc(c.category || c.metal || (c.labels && c.labels[0]) || "gold");
            const priceVal = inr(c.budget || c.finalPrice || 0);
            const needsApprove = c.approvalStatus === "pending";
            return `
              <div class="approval-row" style="cursor:pointer;" onclick="Kanban.openCard('${esc(c.id)}','owner')">
                <div class="approval-row-icon">${c.icon || "💍"}</div>
                <div class="approval-row-main">
                  <div class="approval-row-title">${esc(c.title)}</div>
                  <div class="approval-row-meta">${clientCode} · ${esc(c.id)} · ${metalOrCat} · ${priceVal}</div>
                </div>
                <div class="approval-row-actions" onclick="event.stopPropagation()">
                  <button class="btn btn-sm" onclick="Kanban.openCard('${esc(c.id)}','owner')">View</button>
                  ${needsApprove ? `
                    <button class="btn btn-sm btn-primary" onclick="Dashboard.quickApprove('${esc(c.id)}')">Approve</button>
                    <button class="btn btn-sm" style="color:var(--color-danger);" onclick="Dashboard.rejectRequest('${esc(c.id)}')">Reject</button>
                  ` : `
                    <button class="btn btn-sm btn-primary" onclick="Kanban.openCard('${esc(c.id)}','owner')">Open</button>
                  `}
                </div>
              </div>
            `;
          }).join("")}
          ${cards.length === 0 ? `
            <div class="empty" style="padding:28px 0;">
              <div class="empty-icon">📭</div>
              <div style="font-weight:600;font-size:13px;color:var(--color-text);">No cards in ${esc(colName)}</div>
              <div style="font-size:11.5px;color:var(--color-text-muted);margin-top:4px;">Select another status in Cards by Status or create a new order.</div>
            </div>
          ` : ""}
        </div>
      </div>
    `;
  },

  openPipelineStatus(statusId, targetBoardId) {
    let targetBoard = null;
    if (targetBoardId) {
      targetBoard = (DATA.boards || []).find(b => b.id === targetBoardId);
    }
    if (!targetBoard && statusId) {
      const sLower = String(statusId).toLowerCase();
      targetBoard = (DATA.boards || []).find(b => (b.columns || []).some(c => c.id === statusId || String(c.id).toLowerCase() === sLower));
      if (!targetBoard) {
        targetBoard = (DATA.boards || []).find(b => (b.columns || []).some(c => c.name.toLowerCase() === sLower || c.name.toLowerCase().includes(sLower) || sLower.includes(c.name.toLowerCase())));
      }
      if (!targetBoard) {
        const cardMatch = (DATA.cards || []).find(c => c.status === statusId || String(c.status).toLowerCase() === sLower);
        if (cardMatch && cardMatch.boardId) {
          targetBoard = (DATA.boards || []).find(b => b.id === cardMatch.boardId);
        }
      }
    }
    if (!targetBoard) {
      targetBoard = Dashboard._designBoard() || (DATA.boards || [])[0];
    }
    const finalBoardId = targetBoard ? targetBoard.id : "b1";

    if (typeof Kanban !== "undefined") {
      Kanban.view = "board";
      Kanban.currentBoardId = finalBoardId;
      Kanban.boardSubView = "kanban";
      Kanban.filter = { search: "", priority: "", member: "", label: "" };
    }

    AppState.view = "kanban";
    AppState.subroute = null;
    AppState.render();

    if (statusId) {
      const focusColumn = () => {
        const sLower = String(statusId).toLowerCase();
        let colEl = document.querySelector(`.kanban-col[data-col-id="${statusId}"]`)
                 || document.querySelector(`[data-col-id="${statusId}"]`);
        if (!colEl) {
          const allCols = Array.from(document.querySelectorAll(".kanban-col, [data-col-id]"));
          colEl = allCols.find(el => {
            const cid = (el.getAttribute("data-col-id") || "").toLowerCase();
            if (cid === sLower) return true;
            const headerName = el.querySelector(".kanban-col-name")?.textContent?.trim().toLowerCase() || "";
            return headerName === sLower || headerName.includes(sLower) || sLower.includes(headerName);
          });
        }
        if (colEl) {
          colEl.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
          colEl.style.transition = "all 0.35s cubic-bezier(0.16, 1, 0.3, 1)";
          colEl.style.boxShadow = "0 0 0 3px var(--color-primary), 0 12px 30px rgba(201, 168, 108, 0.35)";
          colEl.style.transform = "translateY(-4px) scale(1.015)";
          colEl.style.zIndex = "10";
          setTimeout(() => {
            colEl.style.transform = "";
            colEl.style.boxShadow = "";
            colEl.style.zIndex = "";
          }, 1800);
        }
      };
      requestAnimationFrame(() => {
        setTimeout(focusColumn, 60);
      });
    }
  },

  renderDailySalesChart() {
    const metric = Dashboard._salesChartMetric || 'revenue';
    const numDays = Dashboard._salesChartDays || 14;
    const isYearly = numDays === 365;
    const days = [];
    const now = new Date();
    const anchorDate = new Date(now);

    if (isYearly) {
      // Build 12 monthly slots ending with current month
      for (let i = 11; i >= 0; i--) {
        const d = new Date(anchorDate.getFullYear(), anchorDate.getMonth() - i, 1);
        const dateStr = localYMD(d).slice(0, 7); // "YYYY-MM"
        const dayLabel = d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
        days.push({
          dateStr,
          label: dayLabel,
          revenue: 0,
          orders: 0
        });
      }
      const dayMap = new Map(days.map(d => [d.dateStr, d]));

      // Aggregate payments by YYYY-MM
      (DATA.payments || []).forEach(p => {
        const d = (p.date || "").slice(0, 7);
        if (d && dayMap.has(d)) {
          dayMap.get(d).revenue += (Number(p.amount) || 0);
        }
      });

      // Aggregate cards by YYYY-MM
      (DATA.cards || []).forEach(c => {
        const d = (c.createdAt || "").slice(0, 7);
        if (d && dayMap.has(d)) {
          dayMap.get(d).orders += 1;
          const val = Number(c.budget) || Number(c.finalPrice) || 0;
          dayMap.get(d).revenue += val;
        }
      });

      // Aggregate invoices by YYYY-MM
      (DATA.invoices || []).forEach(inv => {
        const d = (inv.date || inv.issueDate || "").slice(0, 7);
        if (d && dayMap.has(d)) {
          dayMap.get(d).orders += 1;
        }
      });
    } else {
      // Build array of numDays ending at today
      for (let i = numDays - 1; i >= 0; i--) {
        const d = new Date(anchorDate);
        d.setDate(d.getDate() - i);
        const dateStr = localYMD(d);
        const dayLabel = d.toLocaleDateString("en-US", { day: "numeric", month: "short" });
        days.push({
          dateStr,
          label: dayLabel,
          revenue: 0,
          orders: 0
        });
      }

      const dayMap = new Map(days.map(d => [d.dateStr, d]));

      // Aggregate from DATA.payments (real verified customer cash inflows)
      (DATA.payments || []).forEach(p => {
        const d = (p.date || "").slice(0, 10);
        if (d && dayMap.has(d)) {
          dayMap.get(d).revenue += (Number(p.amount) || 0);
        }
      });

      // Aggregate from DATA.cards (new orders booked & value)
      (DATA.cards || []).forEach(c => {
        const d = (c.createdAt || "").slice(0, 10);
        if (d && dayMap.has(d)) {
          dayMap.get(d).orders += 1;
          const val = Number(c.budget) || Number(c.finalPrice) || 0;
          dayMap.get(d).revenue += val;
        }
      });

      // Aggregate from DATA.invoices
      (DATA.invoices || []).forEach(inv => {
        const d = (inv.date || inv.issueDate || "").slice(0, 10);
        if (d && dayMap.has(d)) {
          dayMap.get(d).orders += 1;
        }
      });
    }

    const isOwner = ((AppState.role || (typeof Session !== "undefined" && Session.roleId && Session.roleId()) || "owner").toLowerCase() === "owner");
    const isRevenue = isOwner && metric === 'revenue';
    const totalRev = days.reduce((sum, d) => sum + d.revenue, 0);
    const totalOrders = days.reduce((sum, d) => sum + d.orders, 0);
    const maxVal = Math.max(1, ...days.map(d => isRevenue ? d.revenue : d.orders));
    const divisor = isYearly ? 12 : numDays;
    const avgLabel = isYearly ? "Monthly Avg" : "Daily Avg";
    const colWidth = isYearly ? 72 : (numDays === 30 ? 44 : 52);
    const titleText = isYearly ? "📊 Sales Performance (Last 1 Year / 12 Months)" : `📊 Daily Sales Performance (Last ${numDays} Days)`;

    return `
      <div id="dailySalesChartContainer" class="card chart-card" style="margin-bottom: 20px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
          <div>
            <div class="card-title" style="margin:0; font-size:16px; font-weight:700;">${titleText}</div>
            <div style="font-size:12px; color:var(--color-text-muted); margin-top:2px;">
              ${isRevenue ? `Total Sales / Revenue: <strong>${inr(totalRev)}</strong> · ${avgLabel}: <strong>${inr(Math.round(totalRev / divisor))}</strong>` : `Total Orders: <strong>${totalOrders}</strong> · ${avgLabel}: <strong>${(totalOrders / divisor).toFixed(1)}</strong>`}
            </div>
          </div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <div style="display:inline-flex; background:var(--color-surface-2); border-radius:6px; padding:2px; border:1px solid var(--color-border);">
              <button class="btn btn-sm ${numDays === 14 ? 'btn-primary' : 'btn-ghost'}" onclick="Dashboard.setSalesChartDays(14)" style="font-size:11.5px; padding:3px 9px; border-radius:4px;">14D</button>
              <button class="btn btn-sm ${numDays === 30 ? 'btn-primary' : 'btn-ghost'}" onclick="Dashboard.setSalesChartDays(30)" style="font-size:11.5px; padding:3px 9px; border-radius:4px;">30D</button>
              <button class="btn btn-sm ${numDays === 365 ? 'btn-primary' : 'btn-ghost'}" onclick="Dashboard.setSalesChartDays(365)" style="font-size:11.5px; padding:3px 9px; border-radius:4px;">1Y</button>
            </div>
            ${isOwner ? `
            <div style="display:inline-flex; gap:4px;">
              <button class="btn btn-sm ${isRevenue ? 'btn-primary' : 'btn-ghost'}" onclick="Dashboard.setSalesChartMetric('revenue')" style="font-size:12px; padding:4px 10px;">💰 Revenue</button>
              <button class="btn btn-sm ${!isRevenue ? 'btn-primary' : 'btn-ghost'}" onclick="Dashboard.setSalesChartMetric('orders')" style="font-size:12px; padding:4px 10px;">📦 Order Volume</button>
            </div>
            ` : ""}
          </div>
        </div>

        <div id="dailySalesChartScroller" class="client-sales-chart">
          <div class="client-sales-chart-track chart-plot" style="gap:8px;">
            ${days.map(d => {
              const val = isRevenue ? d.revenue : d.orders;
              const barHeight = Math.max(4, Math.round((val / maxVal) * 130));
              let displayVal = '0';
              if (isRevenue) {
                if (val >= 1000000) {
                  displayVal = '$' + (val / 1000000).toFixed(1) + 'M';
                } else if (val >= 1000) {
                  displayVal = '$' + (val / 1000).toFixed(0) + 'k';
                } else if (val > 0) {
                  displayVal = '$' + val;
                }
              } else {
                displayVal = val;
              }
              const exact = isRevenue ? inr(val) : `${val} order${val === 1 ? "" : "s"}`;

              return `
                <div class="chart-bar-col" data-label="${esc(d.label)}" data-exact="${esc(exact)}"
                  onclick="event.stopPropagation(); ClientPortal.toggleChartAmount(this)"
                  style="flex:0 0 ${colWidth}px; width:${colWidth}px; display:flex; flex-direction:column; align-items:center; height:100%; justify-content:flex-end;">
                  <span class="chart-bar-label" style="font-size:10px; font-weight:600; color:var(--color-text-soft); margin-bottom:4px; opacity:${val > 0 ? '1' : '0.4'};">${esc(String(displayVal))}</span>
                  <div class="chart-bar-fill" style="
                    width:70%;
                    max-width:36px;
                    height:${barHeight}px;
                    background:${val > 0 ? 'linear-gradient(180deg, var(--color-primary) 0%, rgba(201,168,108,0.7) 100%)' : 'var(--color-border)'};
                    border-radius:4px 4px 0 0;
                  "></div>
                  <span class="chart-date-label" style="font-size:10px; color:var(--color-text-muted); margin-top:8px; white-space:nowrap;">${esc(d.label)}</span>
                </div>
              `;
            }).join("")}
          </div>
        </div>
        <div class="chart-amount-readout is-hint">Click a bar to see the full amount</div>
        <div style="display:flex; justify-content:space-between; margin-top:6px; font-size:11px; color:var(--color-text-muted); padding:0 8px;">
          <span>${days[0].label}</span>
          <span>${isYearly ? 'Current Month (' + days[days.length - 1].label + ')' : 'Today (' + days[days.length - 1].label + ')'}</span>
        </div>
      </div>
    `;
  },

  render(role) {
    try {
      if (role === "owner")      return Dashboard.renderOwner();
      if (role === "sales")      return Dashboard.renderSales();
      if (role === "hod")        return Dashboard.renderHOD();
      if (role === "designer")   return Dashboard.renderDesigner();
      if (role === "client")     return ClientPortal.renderDashboard();
      if (role === "accountant") return Dashboard.renderAccountant();
      return Dashboard.renderGeneric(role);
    } catch (err) {
      console.error("[Dashboard] render failed:", err);
      const el = document.getElementById("content");
      if (el) {
        el.innerHTML = `
          <div class="page-header">
            <div>
              <h1 class="page-title">Dashboard</h1>
              <div class="page-sub">The workspace loaded, but this view could not be drawn.</div>
            </div>
          </div>
          <div class="card">
            <div class="empty">
              <div class="empty-icon">⚠️</div>
              <div style="font-weight:600;">${esc(err && err.message ? err.message : "Unknown error")}</div>
              <div style="margin-top:8px;font-size:12.5px;color:var(--color-text-muted);">Refresh the page. If this keeps happening, the data snapshot is incomplete.</div>
            </div>
          </div>`;
      }
    }
  },

  // ────────────────────────────────────────
  // Accountant: finance-focused
  // ────────────────────────────────────────
  renderAccountant() {
    const c = DATA.computed;
    const overdue = DATA.invoices.filter(i => i.status === "overdue");
    const preview = typeof Session !== "undefined" && Session.isPreviewing && Session.isPreviewing();
    const deptName = preview && Session.departmentForRole ? (Session.departmentForRole("accountant")?.name || "Finance") : "";
    const userName = preview ? "" : (Session?.user ? Session.user.name.split(" ")[0] : "");
    
    
    // Compute live, accurate pipeline metrics
    const designBoard = Dashboard._designBoard() || (DATA.boards || [])[0];
    const designBoardCards = (DATA.cards || []).filter(card => !card.archived && (!card.boardId || card.boardId === designBoard?.id || card.boardId === "b1"));
    const totalPipelineCards = designBoardCards.length || 1;

    const cardsByStatus = (designBoard?.columns || STATUS_COLUMNS).map(col => {
      const matching = Dashboard._getCardsForStatus(col.id, designBoard?.id);
      const val = matching.reduce((sum, card) => sum + (Number(card.budget) || Number(card.finalPrice) || 0), 0);
      return {
        id: col.id,
        boardId: designBoard?.id,
        name: col.name,
        color: col.color || "#6b7280",
        count: matching.length,
        value: val,
      };
    });
    const maxStatusCount = Math.max(1, ...cardsByStatus.map(s => s.count));
    const totalPipelineValue = cardsByStatus.reduce((sum, s) => sum + s.value, 0);

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Finance Desk</h1>
          <div class="page-sub">${preview ? `${esc(deptName)} · invoices, payments &amp; collections` : `Welcome${userName ? ", " + esc(userName) : ""}  -  invoices, payments &amp; collections`}</div>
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
          <div class="card-title">Overdue  -  Needs Follow-up</div>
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
    const preview = typeof Session !== "undefined" && Session.isPreviewing && Session.isPreviewing();
    const dept = preview && Session.departmentForRole ? Session.departmentForRole(role) : null;
    const ids = preview && Session.scopeIds ? Session.scopeIds() : [(typeof Session !== "undefined" && Session.userId()) || null].filter(Boolean);
    const myCards = DATA.cards.filter(c => !c.archived && (c.assignees || []).some(id => ids.includes(id)));
    const roleName = dept?.name || ((typeof roleLabelFor === "function") ? roleLabelFor(role) : role);
    const userName = preview ? "" : (Session?.user ? Session.user.name.split(" ")[0] : "");

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">${preview ? esc(roleName) : `Welcome${userName ? ", " + esc(userName) : ""} 👋`}</h1>
          <div class="page-sub">${preview ? "Department workspace" : `${esc(roleName)} workspace`}</div>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat"><div class="stat-label">${preview ? "Department cards" : "My Cards"}</div><div class="stat-value">${myCards.length}</div></div>
        <div class="stat"><div class="stat-label">Boards</div><div class="stat-value">${(DATA.boards||[]).filter(b=>!b.archived && (!b.clientId || role === "sales")).length}</div></div>
        <div class="stat"><div class="stat-label">My To-Dos</div><div class="stat-value">${(getMyTodos()||[]).filter(t=>!t.done).length}</div></div>
      </div>

      <div class="card">
        <div class="card-title">${preview ? "In this department" : "Assigned to me"}</div>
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

  // Live board columns + card counts for the owner pipeline.
  // Column ids from Supabase are UUIDs, so counts must come from the
  // board itself rather than the prototype status ids.
  _pipelineSnapshot() {
    const designBoard = Dashboard._designBoard() || (DATA.boards || [])[0] || null;
    const columns = (designBoard?.columns && designBoard.columns.length)
      ? designBoard.columns
      : (typeof STATUS_COLUMNS !== "undefined" ? STATUS_COLUMNS : []);
    const cardsByStatus = columns.map(col => {
      const matching = Dashboard._getCardsForStatus(col.id, designBoard?.id);
      const value = matching.reduce((sum, card) => sum + (Number(card.budget) || Number(card.finalPrice) || 0), 0);
      return {
        id: col.id,
        boardId: designBoard?.id || "",
        name: col.name,
        color: col.color || "#6b7280",
        count: matching.length,
        value,
      };
    });
    const designBoardCards = (DATA.cards || []).filter(card => {
      if (card.archived) return false;
      if (!designBoard) return true;
      return !card.boardId || card.boardId === designBoard.id || card.boardId === "b1";
    });
    const counted = cardsByStatus.reduce((sum, s) => sum + s.count, 0);
    return {
      designBoard,
      designBoardCards,
      cardsByStatus,
      totalPipelineCards: Math.max(1, counted || designBoardCards.length),
      maxStatusCount: Math.max(1, ...cardsByStatus.map(s => s.count)),
      totalPipelineValue: cardsByStatus.reduce((sum, s) => sum + s.value, 0),
    };
  },

  // ────────────────────────────────────────
  // Owner dashboard
  // ────────────────────────────────────────
  renderOwner() {
    const c = DATA.computed || {};

    const userName = (Session?.user?.name || "Aarav").split(" ")[0];
    const revenue = mtdRevenue();
    const activeDesigners = (DATA.users || []).filter(u => u.role === "designer" || u.roleId === "designer");

    // ── New design requests submitted by clients, awaiting Owner/Sales approval ──
    // Only cards a client actually submitted (voice order / client portal order)
    // carry approvalStatus  -  staff-created cards never get this field, so they
    // never show up here.
    const pendingRequests = (DATA.cards || []).filter(card => !card.archived && card.approvalStatus === "pending");

    // ── Delay alerts ──
    const cardsWithDue = (DATA.cards || []).filter(card => card.dueDate && !card.archived);
    const overdueCount = cardsWithDue.filter(card => getDelayStatus(card).label === "Overdue").length;
    const atRiskCount  = cardsWithDue.filter(card => getDelayStatus(card).label === "At Risk").length;

    const delayRows = cardsWithDue.map(card => {
      const risk = getDelayStatus(card);
      return `
        <tr>
          <td><strong>${esc(card.id)}</strong></td>
          <td>${esc(card.clientName || " - ")}</td>
          <td>${esc(categoryLabel(card.labels))}</td>
          <td>${esc(card.dueDate)}</td>
          <td>
            <span class="delay-status ${risk.label.toLowerCase().replace(/\s+/g, '-')}">
              ● ${risk.label}${risk.days != null ? " (" + risk.days + "d)" : ""}
            </span>
          </td>
        </tr>`;
    }).join("");

    const pipe = Dashboard._pipelineSnapshot();
    const designBoard = pipe.designBoard;
    const designBoardCards = pipe.designBoardCards;
    const cardsByStatus = pipe.cardsByStatus;
    const totalPipelineCards = pipe.totalPipelineCards;
    const maxStatusCount = pipe.maxStatusCount;
    const totalPipelineValue = pipe.totalPipelineValue;
    const activeDesignCount = cardsByStatus
      .filter(s => /progress|change|revision|done|completed/i.test(`${s.id} ${s.name}`))
      .reduce((sum, s) => sum + s.count, 0);

    const receivables = Number(c.totalReceivables) || 0;
    const overdueInvoices = Number(c.overdueCount) || 0;
    const weightedPipeline = Number(c.pipelineValue) || 0;
    const designHours = Number(c.totalDesignHours) || 0;

    // Real clients that actually have cards — not a fixed name list.
    const stageColors = ["#1ccbd1", "#2563eb", "#16a34a", "#7c3aed", "#b45309", "#0f766e"];
    const clientOrders = (DATA.clients || []).map(cl => {
      const orders = (DATA.cards || []).filter(card =>
        !card.archived && (card.clientId === cl.id || (card.clientName && card.clientName === cl.name))
      );
      return { client: cl.name, orders };
    }).filter(item => item.orders.length > 0)
      .sort((a, b) => b.orders.length - a.orders.length)
      .slice(0, 6);
    const maxClientOrders = Math.max(1, ...clientOrders.map(item => item.orders.length));
    const activeOrdersPipeline = clientOrders.map((item, i) => {
      const stageCounts = {};
      item.orders.forEach(card => {
        const col = (typeof getBoardColumn === "function" ? getBoardColumn(card.boardId, card.status) : null)
          || (typeof statusMeta === "function" ? statusMeta(card.status) : null);
        const stage = (col && col.name) || "In progress";
        stageCounts[stage] = (stageCounts[stage] || 0) + 1;
      });
      const stage = Object.entries(stageCounts).sort((a, b) => b[1] - a[1])[0][0];
      return {
        client: item.client,
        orders: item.orders.length,
        stage,
        color: stageColors[i % stageColors.length],
        width: Math.max(8, Math.round((item.orders.length / maxClientOrders) * 100)),
      };
    });

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Good morning, ${esc(userName)} 👋</h1>
          <div class="page-sub">Here's your business at a glance  -  ${esc(todayLabel())}</div>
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
          <div class="stat-delta">${revenue > 0 ? `From ${mtdPayments().length} payments this month` : `${(DATA.payments || []).length} payments on record`}</div>
        </div>
        <div class="stat">
          <span class="stat-icon">📥</span>
          <div class="stat-label">Receivables</div>
          <div class="stat-value">${inr(receivables)}</div>
          <div class="stat-delta down">${overdueInvoices} overdue invoices</div>
        </div>
        <div class="stat">
          <span class="stat-icon">📈</span>
          <div class="stat-label">Pipeline Value</div>
          <div class="stat-value">${inr(Math.round(weightedPipeline || totalPipelineValue))}</div>
          <div class="stat-delta">Weighted by opportunity %</div>
        </div>
        <div class="stat">
          <span class="stat-icon">🎨</span>
          <div class="stat-label">Active Designs</div>
          <div class="stat-value">${activeDesignCount}</div>
          <div class="stat-delta">Across ${activeDesigners.length} designers</div>
        </div>
        <div class="stat">
          <span class="stat-icon">⏱</span>
          <div class="stat-label">Design Hours Logged</div>
          <div class="stat-value">${designHours}h</div>
          <div class="stat-delta">This month</div>
        </div>
        <div class="stat">
          <span class="stat-icon">⚠️</span>
          <div class="stat-label">Delay Alerts</div>
          <div class="stat-value">${overdueCount + atRiskCount}</div>
          <div class="stat-delta down">${overdueCount} overdue · ${atRiskCount} at risk</div>
        </div>
      </div>

      <!-- ── Daily Sales Chart ── -->
      ${Dashboard.renderDailySalesChart()}

      <!-- ── Status Cards Showcase (Image 2) ── -->
      ${Dashboard.renderStatusShowcase()}

      <!-- ── Pipeline + Credit ── -->
      <div class="row-2">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <div>
              <div class="card-title" style="margin:0;font-size:15px;font-weight:700;">Cards by Status</div>
              <div style="font-size:11.5px;color:var(--color-text-muted);margin-top:2px;">
                ${designBoardCards.length} active cards · ${inr(totalPipelineValue)} pipeline value
              </div>
            </div>
            <button class="btn btn-sm" onclick="Dashboard.openPipelineStatus('', '${designBoard?.id || ''}')" style="font-size:11px;padding:3px 9px;" title="Open custom design pipeline in Kanban">
              Open Kanban →
            </button>
          </div>

          <!-- Multi-stage mini workflow segment line -->
          <div style="display:flex;height:6px;border-radius:4px;overflow:hidden;background:var(--color-border);margin-bottom:14px;gap:2px;">
            ${cardsByStatus.filter(s => s.count > 0).map(s => `
              <div style="flex:${s.count};background:${s.color};transition:all 0.3s;cursor:pointer;"
                   title="${esc(s.name)}: ${s.count} cards (Click to showcase)"
                   onclick="Dashboard.selectPipelineStatus('${esc(s.id)}', '${esc(s.boardId || designBoard?.id || '')}')"></div>
            `).join("")}
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;">
            ${cardsByStatus.map(s => {
              const pctOfMax = Math.round((s.count / maxStatusCount) * 100);
              const pctOfTotal = Math.round((s.count / totalPipelineCards) * 100);
              const barWidth = s.count > 0 ? Math.max(6, pctOfMax) : 0;
              const curSel = String(Dashboard._selectedStatus || "new");
              const sid = String(s.id || "");
              const sname = String(s.name || "");
              const isSelected = (curSel.toLowerCase() === sid.toLowerCase() || curSel.toLowerCase() === sname.toLowerCase() || (curSel === "new" && sid === "new_design_request"));
              return `
                <div class="status-pipeline-row ${isSelected ? 'active-status-row' : ''}"
                     data-status-id="${esc(s.id)}"
                     data-status-name="${esc(s.name)}"
                     onclick="Dashboard.selectPipelineStatus('${esc(s.id)}', '${esc(s.boardId || designBoard?.id || '')}')"
                     style="display:flex;flex-direction:column;gap:4px;padding:8px 10px;border-radius:8px;cursor:pointer;transition:all 0.15s;border:1px solid ${isSelected ? 'var(--color-primary)' : 'transparent'};background:${isSelected ? 'var(--color-surface-2)' : 'transparent'};"
                     onmouseover="if (!this.classList.contains('active-status-row')) { this.style.background='var(--color-surface-2)'; this.style.borderColor='var(--color-border)'; }"
                     onmouseout="if (!this.classList.contains('active-status-row')) { this.style.background='transparent'; this.style.borderColor='transparent'; }"
                     title="Click to showcase '${esc(s.name)}' cards here on Dashboard">
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;">
                    <span style="font-weight:600;color:var(--color-text);display:flex;align-items:center;gap:6px;">
                      <span style="width:8px;height:8px;border-radius:50%;background:${s.color};display:inline-block;flex-shrink:0;"></span>
                      ${esc(s.name)}
                    </span>
                    <div style="display:flex;align-items:center;gap:8px;">
                      ${s.value > 0 ? `<span style="font-size:11px;color:var(--color-text-muted);">${inr(s.value)}</span>` : ''}
                      <span style="font-weight:700;font-size:12px;color:var(--color-text);">${s.count} ${s.count === 1 ? 'card' : 'cards'}</span>
                      <span style="font-size:10.5px;color:var(--color-text-muted);min-width:32px;text-align:right;">${pctOfTotal}%</span>
                      <span class="status-row-indicator" style="font-size:12px;color:var(--color-primary);font-weight:${isSelected ? '700' : '400'};">${isSelected ? '● Viewing' : '→'}</span>
                    </div>
                  </div>
                  <div class="bar-track" style="background:var(--color-border);height:7px;border-radius:4px;overflow:hidden;position:relative;">
                    <div class="bar-fill" style="width:${barWidth}%;background:${s.color};height:100%;border-radius:4px;transition:width 0.4s ease;"></div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
        <div class="card">
          <div class="card-title">Credit Utilization (Top 5)</div>
          ${(DATA.clients || [])
            .filter(cl => Number(cl.creditLimit) > 0)
            .sort((a, b) => (Number(b.outstanding) / Number(b.creditLimit)) - (Number(a.outstanding) / Number(a.creditLimit)))
            .slice(0, 5)
            .map(cl => {
              const pct = Math.min(100, Math.round((Number(cl.outstanding) / Number(cl.creditLimit)) * 100));
              const cls = pct >= 95 ? "danger" : (pct >= 80 ? "warn" : "");
              return `
                <div style="margin-bottom:14px;">
                  <div style="display:flex;justify-content:space-between;font-size:12.5px;">
                    <span>${esc(cl.name)}</span><span><strong>${pct}%</strong></span>
                  </div>
                  <div class="credit-meter"><div class="credit-meter-fill ${cls}" style="width:${pct}%"></div></div>
                  <div style="font-size:11px;color:var(--color-text-muted);">${inr(cl.outstanding)} of ${inr(cl.creditLimit)}</div>
                </div>`;
            }).join("") || '<div class="empty">No credit limits set yet</div>'}
        </div>
      </div>

      <div class="card" style="margin-top:18px;">
        <div class="card-title">Awaiting Approval</div>
        ${pendingRequests.length === 0
          ? '<div class="empty"><div class="empty-icon">✅</div>No design requests waiting on you</div>'
          : `<div class="design-requests-scroll" style="max-height:360px;overflow-y:auto;-webkit-overflow-scrolling:touch;padding-right:4px;">
            ${pendingRequests.map(card => `
              <div class="approval-row">
                <div class="approval-row-icon">${card.icon || "💍"}</div>
                <div class="approval-row-main">
                  <div class="approval-row-title">${esc(card.title)}</div>
                  <div class="approval-row-meta">${esc(card.clientName || "Client")} · ${esc(card.id)} · ${inr(card.budget || card.finalPrice || 0)}</div>
                </div>
                <div class="approval-row-actions">
                  <button class="btn btn-sm" onclick="Kanban.openCard('${esc(card.id)}','owner')">View</button>
                  <button class="btn btn-sm btn-primary" onclick="Dashboard.quickApprove('${esc(card.id)}')">Approve</button>
                  <button class="btn btn-sm" style="color:var(--color-danger);" onclick="Dashboard.rejectRequest('${esc(card.id)}')">Reject</button>
                </div>
              </div>`).join("")}
            </div>`}
      </div>

      <div class="card" style="margin-top:18px;">
        <div class="card-title">📋 Active Orders Pipeline</div>
        ${activeOrdersPipeline.length === 0
          ? '<div class="empty"><div class="empty-icon">📭</div>No client orders on the boards yet</div>'
          : activeOrdersPipeline.map(item => `
          <div style="margin-bottom:18px;">
            <div style="display:flex;justify-content:space-between;gap:12px;">
              <strong>${esc(item.client)}</strong>
              <strong>${item.orders} Active ${item.orders === 1 ? "Order" : "Orders"}</strong>
            </div>
            <div class="credit-meter">
              <div class="credit-meter-fill" style="width:${item.width}%; background:${item.color};"></div>
            </div>
            <div style="font-size:12px;color:var(--color-text-muted);margin-top:4px;">${esc(item.stage)}</div>
          </div>`).join("")}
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
          ${(() => {
            const notes = (DATA.notifications || []).filter(n => !n.role || n.role === "owner").slice(0, 6);
            if (!notes.length) return '<div class="empty">No recent activity yet</div>';
            return notes.map(n => `
            <div class="timeline-item">
              <div class="timeline-dot" style="background:${n.level === 'danger' ? 'var(--color-danger)' : n.level === 'warning' ? 'var(--color-warning)' : n.level === 'success' ? 'var(--color-success)' : 'var(--color-primary)'};"></div>
              <div><div>${esc(n.text)}</div><div class="timeline-meta">${esc(n.time)}</div></div>
            </div>`).join("");
          })()}
        </div>
      </div>

      <!-- ── Recent Invoices ── -->
      <div class="card" style="margin-top:18px;">
        <div class="card-title">Recent Invoices</div>
        <div style="max-height:400px;overflow-y:auto;-webkit-overflow-scrolling:touch;padding-right:4px;">${Dashboard.invoiceMini((DATA.invoices || []).slice(-5).reverse())}</div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
    Dashboard._bindSalesChart();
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
                <td><span class="status-pill status-${esc(i.status || "open")}">${esc(String(i.status || "open").toUpperCase())}</span></td>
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
    const preview = typeof Session !== "undefined" && Session.isPreviewing && Session.isPreviewing();
    const ids = preview && Session.scopeIds ? Session.scopeIds() : [(typeof Session !== "undefined" && Session.userId()) || "u2"];
    const me = preview ? null : userById(ids[0]);
    const myCards = DATA.cards.filter(c => !c.archived && (c.assignees || []).some(id => ids.includes(id)));
    // Only cards a client actually submitted (voice order / client portal order)
    // carry approvalStatus  -  staff-created cards never get this field, so they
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
          <div class="page-sub">${preview ? `${esc(Session.departmentForRole("sales")?.name || "Sales")} · ${pending.length} approvals pending, ${myCards.length} active deals` : `Welcome, ${esc(me?.name || "")}  -  ${pending.length} approvals pending, ${myCards.length} active deals`}</div>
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
            <div class="approval-row">
              <div class="approval-row-icon">${c.icon}</div>
              <div class="approval-row-main">
                <div class="approval-row-title">${esc(c.title)}</div>
                <div class="approval-row-meta">${esc(c.clientCode || clientById(c.clientId)?.code || clientLabel(c.clientId) || c.clientName || "")} · ${esc(c.id)} · ${esc(c.category || c.metal || "Custom")} · ${inr(c.budget)}</div>
              </div>
              <div class="approval-row-actions">
                <button class="btn btn-sm" onclick="Kanban.openCard('${esc(c.id)}','sales')">View</button>
                <button class="btn btn-sm btn-primary" onclick="Dashboard.quickApprove('${esc(c.id)}')">Approve</button>
                <button class="btn btn-sm" style="color:var(--color-danger);" onclick="Dashboard.rejectRequest('${esc(c.id)}')">Reject</button>
              </div>
            </div>`).join("")}
            </div>`}
        </div>
        <div class="card">
          <div class="card-title">Pipeline Funnel</div>
          <div class="funnel">
            ${funnelStages.map(f => {
              const count = DATA.cards.filter(c => c.status === f.id).length;
              const widthPct = funnelMax > 0 ? Math.round((count / funnelMax) * 100) : 0;
              const color = statusMeta(f.id).color;
              return `<div class="funnel-row" style="box-shadow:inset 4px 0 0 ${color};">
                <div class="funnel-fill" style="width:${widthPct}%;background:${color};"></div>
                <span class="funnel-label">${esc(f.name)}</span>
                <span class="funnel-count"><strong style="color:var(--color-text);">${count}</strong> cards</span>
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
                <div><strong>${esc(c.id)}</strong>  -  ${esc(c.title)} pending approval</div>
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
    const fromBoardId = card.boardId;
    const fromStatus = card.status;
    const moved = moveCardToDesignerBoard(card, {
      approverName,
      activityText: `Approved by ${approverName}  -  moved to Designer Board`,
    });

    if (moved) {
      if (typeof announceCardMoved === "function") {
        announceCardMoved(card, fromBoardId, fromStatus, moved.designerBoard.id, moved.targetColumnId);
      }
      const targetColObj = (typeof getBoardColumn === "function")
        ? getBoardColumn(moved.designerBoard.id, moved.targetColumnId)
        : null;

      if (typeof notifyRoles === "function") {
        notifyRoles(["hod", "designer"], {
          type: "design_approved",
          level: "success",
          cardId: card.id,
          clientId: card.clientId,
          text: `${approverName} approved "${card.title}" (${card.id})  -  it's now on the Designer Board, ready to assign`,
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
    // once the backend confirms it  -  see client-portal.js).
    if (typeof persistClientOrderDecision === "function") persistClientOrderDecision(card.id);

    // ROOT-CAUSE FIX: this used to stop here  -  approvalStatus only ever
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
        showToast("⚠ Approved locally, but saving to the server failed  -  it may revert on refresh.");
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
      `${esc(card.title)}  -  ${esc(card.id)}`,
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
    // (migration 0002)  -  this used to be a documented, deliberate limitation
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
        showToast("⚠ Rejected locally, but saving to the server failed  -  it may revert on refresh.");
      }
    }

    if (typeof notifyRoles === "function") {
      notifyRoles(["owner", "sales"], {
        type: "design_rejected",
        level: "warning",
        cardId: card.id,
        clientId: card.clientId,
        text: `${approverName} sent "${card.title}" (${card.id}) back to the client  -  ${reason}`,
      });
    }

    // Let the client know their design was sent back, and why, so they can
    // review the reason and resubmit from their portal.
    if (typeof notifyClientByEmail === "function") {
      notifyClientByEmail(card.clientId, {
        subject: `Action needed on your order ${card.id}  -  changes requested`,
        body:
          `Hi,\n\n` +
          `Your design request "${card.title}" (${card.id}) needs a few changes before we can proceed:\n\n` +
          `  ${reason}\n\n` +
          `Please review the note above and resubmit your order from your client portal.\n\n` +
          ` -  Aurum ERP`,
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
      text: `Your order "${card.title}" (${card.id}) needs changes  -  ${reason}`,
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
          <div class="page-sub">${(typeof Session !== "undefined" && Session.isPreviewing && Session.isPreviewing()) ? `${esc(Session.departmentForRole("hod")?.name || "Design Studio")} · ${allActive.length} active designs across the studio` : `Welcome, ${esc(me?.name || "")}  -  ${allActive.length} active designs across your team`}</div>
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
                <td>${esc(u?.name || " - ")}</td>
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
    const preview = typeof Session !== "undefined" && Session.isPreviewing && Session.isPreviewing();
    const ids = preview && Session.scopeIds ? Session.scopeIds() : [(typeof Session !== "undefined" && Session.userId()) || "u5"];
    const me = preview ? null : userById(ids[0]);
    const myCards = DATA.cards.filter(c => !c.archived && (c.assignees || []).some(id => ids.includes(id)));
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
          <h1 class="page-title">${preview ? "Design Studio" : "My Designs"}</h1>
          <div class="page-sub">${preview ? `${esc(Session.departmentForRole("designer")?.name || "Design Studio")} · ${active.length} active assignments` : `Welcome, ${esc(me?.name || "")}  -  ${active.length} active assignments`}</div>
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
              ${DATA.cards.filter(c => (c.assignees || []).includes(meId)).map(c => `<option value="${esc(c.id)}">${esc(c.id)}  -  ${esc(c.title)}</option>`).join("")}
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