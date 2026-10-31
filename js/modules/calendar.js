/* ===========================================
   Calendar Module - Full Interactive Schedule
   - Month Grid View (interactive 7-column calendar)
   - Schedule List View (chronological deadline agenda)
   - Month / Year Switcher + "Today" Jump
   - Filter by Board & Priority
   - Overdue, Today & Pipeline KPI Cards
   =========================================== */

function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function coverSrc(card) {
  const src = card && typeof card.coverImage === "string" ? card.coverImage.trim() : "";
  if (!src || /^(javascript:|data:text)/i.test(src)) return "";
  if (/^(https?:|data:image\/|blob:|\/)/i.test(src)) return src;
  return "";
}

function scheduleCoverHtml(card, { thumb = false } = {}) {
  const src = coverSrc(card);
  if (!src) return `<span class="schedule-fallback-icon">${card?.icon || "💍"}</span>`;
  const cls = thumb ? "schedule-cover-thumb" : "schedule-cover-img";
  return `<img class="${cls}" src="${escapeHtml(src)}" alt="" />`;
}

const Calendar = {
  currentYear: new Date().getFullYear(),
  currentMonth: new Date().getMonth(),
  viewMode: "grid", // "grid" | "list"
  boardFilter: "all",
  priorityFilter: "all",
  _initialized: false,

  // Local calendar date. Avoid toISOString(), which is UTC and can land on yesterday.
  _localToday() {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const day = now.getDate();
    const key = year + "-" + String(month + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
    return { year, month, day, key };
  },

  init() {
    if (!Calendar._initialized) {
      Calendar._initialized = true;
      const today = Calendar._localToday();
      Calendar.currentYear = today.year;
      Calendar.currentMonth = today.month;
      if (typeof window !== "undefined" && window.innerWidth <= 640) {
        Calendar.viewMode = "list";
      }
    }
  },

  prevMonth() {
    if (Calendar.currentMonth === 0) {
      Calendar.currentMonth = 11;
      Calendar.currentYear--;
    } else {
      Calendar.currentMonth--;
    }
    Calendar.refresh();
  },

  nextMonth() {
    if (Calendar.currentMonth === 11) {
      Calendar.currentMonth = 0;
      Calendar.currentYear++;
    } else {
      Calendar.currentMonth++;
    }
    Calendar.refresh();
  },

  today() {
    const today = Calendar._localToday();
    Calendar.currentYear = today.year;
    Calendar.currentMonth = today.month;
    Calendar.refresh();
  },

  setViewMode(mode) {
    Calendar.viewMode = mode;
    Calendar.refresh();
  },

  setBoardFilter(val) {
    Calendar.boardFilter = val;
    Calendar.refresh();
  },

  setPriorityFilter(val) {
    Calendar.priorityFilter = val;
    Calendar.refresh();
  },

  refresh() {
    if (typeof AppState !== "undefined" && AppState.view === "calendar") {
      AppState.render();
    } else {
      Calendar.render();
    }
  },

  _getFilteredCards() {
    const all = (DATA.cards || []).filter(c => c.dueDate && !c._mirrored && !c.id.endsWith("-DES"));
    return all.filter(c => {
      if (Calendar.boardFilter !== "all" && c.boardId !== Calendar.boardFilter) return false;
      if (Calendar.priorityFilter !== "all" && (c.priority || "medium").toLowerCase() !== Calendar.priorityFilter) return false;
      return true;
    });
  },

  render() {
    Calendar.init();
    const cards = Calendar._getFilteredCards();
    const year = Calendar.currentYear;
    const month = Calendar.currentMonth;

    const monthDate = new Date(year, month, 1);
    const monthName = monthDate.toLocaleString("en-US", { month: "long" });
    const monthShort = monthDate.toLocaleString("en-US", { month: "short" });

    // Cards due specifically in this viewed month
    const thisMonthCards = cards.filter(c => {
      const d = new Date(c.dueDate);
      return d.getFullYear() === year && d.getMonth() === month;
    });

    // Overdue cards (due before current viewed month or past due today)
    const overdueCards = cards.filter(c => {
      const d = new Date(c.dueDate);
      return (typeof daysFromNow === "function" ? daysFromNow(c.dueDate) < 0 : d < new Date().setHours(0,0,0,0));
    });

    // Total pipeline budget due this month
    const monthValue = thisMonthCards.reduce((s, c) => s + (c.budget || c.finalPrice || 0), 0);
    const isMobile = (typeof window !== "undefined" && window.innerWidth <= 640);
    const activeView = isMobile ? "list" : Calendar.viewMode;
    const isOwner = ((AppState.role || (typeof Session !== "undefined" && Session.roleId && Session.roleId()) || "owner").toLowerCase() === "owner");

    const html = `
      <div class="page-header" style="margin-bottom:18px;">
        <div>
          <h1 class="page-title">📅 Calendar & Production Deadlines</h1>
          <div class="page-sub">Track customer delivery dates, CAD reviews, stone setting, and shipping milestones</div>
        </div>
        <div class="page-actions" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;background:var(--color-surface);border:1px solid var(--color-border);border-radius:8px;padding:3px 6px;">
            <button class="btn btn-sm btn-ghost" onclick="Calendar.prevMonth()" title="Previous month" style="padding:4px 8px;font-size:13px;">◀</button>
            <span style="font-weight:800;font-size:15px;color:var(--color-text);min-width:130px;text-align:center;user-select:none;">
              ${monthName} ${year}
            </span>
            <button class="btn btn-sm btn-ghost" onclick="Calendar.nextMonth()" title="Next month" style="padding:4px 8px;font-size:13px;">▶</button>
          </div>
          <button class="btn btn-sm" onclick="Calendar.today()" style="font-weight:600;">Today</button>

          <!-- View Mode Toggle (desktop/tablet only - mobile always uses clean schedule list) -->
          ${!isMobile ? `
          <div class="calendar-view-toggle" style="display:flex;background:var(--color-surface);border:1px solid var(--color-border);border-radius:8px;overflow:hidden;padding:2px;">
            <button class="btn btn-sm ${activeView === 'grid' ? 'btn-primary' : 'btn-ghost'}" 
                    style="border:none;border-radius:6px;font-size:12px;padding:5px 10px;" 
                    onclick="Calendar.setViewMode('grid')">
              📅 Month Grid
            </button>
            <button class="btn btn-sm ${activeView === 'list' ? 'btn-primary' : 'btn-ghost'}" 
                    style="border:none;border-radius:6px;font-size:12px;padding:5px 10px;" 
                    onclick="Calendar.setViewMode('list')">
              📋 Schedule List
            </button>
          </div>` : ""}
        </div>
      </div>

      <!-- KPI Bar -->
      <div class="stats-grid" style="grid-template-columns:repeat(auto-fit, minmax(200px, 1fr));gap:12px;margin-bottom:18px;">
        <div class="stat" style="padding:14px 16px;cursor:pointer;" onclick="Calendar.setViewMode('list')" title="Click to view schedule agenda">
          <span class="stat-icon">📦</span>
          <div class="stat-label">Orders Due in ${monthShort}</div>
          <div class="stat-value" style="font-size:22px;font-weight:800;">${thisMonthCards.length}</div>
          <div class="stat-delta">Scheduled deliverables</div>
        </div>
        <div class="stat" style="padding:14px 16px;cursor:pointer;" onclick="Calendar.setViewMode('list')" title="Click to view schedule agenda">
          <span class="stat-icon" style="color:var(--color-danger);">⚠️</span>
          <div class="stat-label">Overdue Deadlines</div>
          <div class="stat-value" style="font-size:22px;font-weight:800;color:${overdueCards.length ? 'var(--color-danger)' : 'var(--color-success)'};


">
            ${overdueCards.length}
          </div>
          <div class="stat-delta ${overdueCards.length ? 'down' : 'up'}">${overdueCards.length ? 'Requires artisan attention' : 'All milestones on schedule'}</div>
        </div>
        ${isOwner ? `
        <div class="stat" style="padding:14px 16px;cursor:pointer;" onclick="Calendar.setViewMode('list')" title="Click to view schedule agenda">
          <span class="stat-icon">💰</span>
          <div class="stat-label">Scheduled Value</div>
          <div class="stat-value" style="font-size:22px;font-weight:800;">${inr(monthValue)}</div>
          <div class="stat-delta">For ${monthShort} ${year}</div>
        </div>
        ` : `
        <div class="stat" style="padding:14px 16px;cursor:pointer;" onclick="Calendar.setViewMode('list')" title="Click to view schedule agenda">
          <span class="stat-icon">🎯</span>
          <div class="stat-label">Milestone Targets</div>
          <div class="stat-value" style="font-size:22px;font-weight:800;">${thisMonthCards.length}</div>
          <div class="stat-delta">Active deadlines for ${monthShort}</div>
        </div>
        `}
        <div class="stat" style="padding:14px 16px;">
          <span class="stat-icon">🔍</span>
          <div class="stat-label">Filter by Board</div>
          <select id="calendarBoardFilter" onchange="Calendar.setBoardFilter(this.value)" style="width:100%;padding:4px 8px;margin-top:4px;border:1px solid var(--color-border);border-radius:6px;font-size:12px;background:var(--color-surface);color:var(--color-text);">
            <option value="all" ${Calendar.boardFilter === 'all' ? 'selected' : ''}>🏢 All Boards (${(DATA.boards || []).length})</option>
            ${(DATA.boards || []).map(b => `<option value="${b.id}" ${Calendar.boardFilter === b.id ? 'selected' : ''}>${b.icon} ${escapeHtml(b.name)}</option>`).join("")}
          </select>
        </div>
      </div>

      <!-- Main Calendar Body -->
      <div class="card" style="padding:0;overflow:hidden;border:1px solid var(--color-border);border-radius:12px;box-shadow:var(--shadow-sm);">
        ${activeView === 'grid' ? Calendar.renderGrid(year, month, cards) : Calendar.renderList(cards, year, month)}
      </div>
    `;

    const el = document.getElementById("content");
    if (el) el.innerHTML = html;
  },

  renderGrid(year, month, allCards) {
    const isOwner = ((AppState.role || (typeof Session !== "undefined" && Session.roleId && Session.roleId()) || "owner").toLowerCase() === "owner");
    // 7 weekdays starting Monday
    const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    
    // First day of month (0 is Sun, 1 is Mon) -> convert to 0 is Mon, 6 is Sun
    const firstDayObj = new Date(year, month, 1);
    const startDayIndex = (firstDayObj.getDay() + 6) % 7;
    const totalDaysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    // Map cards by date string "YYYY-MM-DD"
    const cardsByDate = {};



    allCards.forEach(c => {
      if (!c.dueDate) return;
      const key = c.dueDate.slice(0, 10);
      cardsByDate[key] = cardsByDate[key] || [];
      cardsByDate[key].push(c);
    });

    const todayStr = Calendar._localToday().key;

    let cellsHtml = "";

    // 1. Previous month trailing days
    for (let i = startDayIndex - 1; i >= 0; i--) {
      const dayNum = prevMonthDays - i;
      cellsHtml += `
        <div style="background:#f8fafc;opacity:0.45;padding:8px;min-height:110px;border-right:1px solid var(--color-border);border-bottom:1px solid var(--color-border);font-size:12px;color:var(--color-text-muted);">
          <div style="font-weight:600;margin-bottom:4px;">${dayNum}</div>
        </div>
      `;
    }

    // 2. Current month days
    for (let day = 1; day <= totalDaysInMonth; day++) {
      const mStr = String(month + 1).padStart(2, "0");
      const dStr = String(day).padStart(2, "0");
      const dateKey = `${year}-${mStr}-${dStr}`;
      const dayCards = cardsByDate[dateKey] || [];
      const isToday = (dateKey === todayStr);

      cellsHtml += `
        <div style="background:#fff;padding:8px;min-height:115px;border-right:1px solid var(--color-border);border-bottom:1px solid var(--color-border);transition:background 0.15s;display:flex;flex-direction:column;"
             onmouseover="this.style.background='rgba(26,95,180,0.02)'" 
             onmouseout="this.style.background='#fff'">
          
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <span style="font-weight:700;font-size:13px;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;${isToday ? 'background:var(--color-primary);color:#fff;' : 'color:var(--color-text);'}">
              ${day}
            </span>
            ${dayCards.length > 0 ? `<span style="font-size:10px;font-weight:700;color:var(--color-primary);background:rgba(26,95,180,0.1);padding:1px 6px;border-radius:10px;">${dayCards.length} ${dayCards.length === 1 ? 'task' : 'tasks'}</span>` : ""}
          </div>

          <div style="display:flex;flex-direction:column;gap:5px;flex:1;">
            ${dayCards.slice(0, 3).map(c => {
              const prio = (c.priority || "medium").toLowerCase();
              const prioColor = prio === "urgent" ? "#ef4444" : prio === "high" ? "#f97316" : prio === "low" ? "#10b981" : "#3b82f6";
              const cardPrice = c.budget || c.finalPrice || c.totalPrice || c.opportunity || c.price || 0;
                      return `
                <div onclick="event.stopPropagation(); BoardView.openCardDetail('${escapeHtml(c.id)}', AppState.role)" 
                     style="background:#f8fafc;border:1px solid #e2e8f0;border-left:3px solid ${prioColor};


border-radius:5px;padding:4px 6px;cursor:pointer;transition:transform 0.15s, box-shadow 0.15s;"
                     onmouseover="this.style.transform='translateY(-1px)';this.style.boxShadow='0 2px 6px rgba(0,0,0,0.08)';"
                     onmouseout="this.style.transform='none';this.style.boxShadow='none';">
                  <div style="font-size:11.5px;font-weight:700;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:4px;">
                    ${scheduleCoverHtml(c, { thumb: true })}
                    <span>${escapeHtml(c.title || c.id)}</span>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:2px;font-size:10.5px;">
                    ${(AppState.role || "").toLowerCase() === "designer" ? "" : `<span style="color:#64748b;font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:80px;">${escapeHtml(c.clientName || 'Internal')}</span>`}
                    ${isOwner ? (cardPrice > 0 ? `<span style="font-weight:800;color:#0f172a;font-size:10.5px;">💰${inr(cardPrice)}</span>` : `<span style="font-weight:700;color:#2563eb;font-size:9.5px;">💰Set Price</span>`) : ''}
                  </div>
                </div>
              `;
            }).join("")}

            ${dayCards.length > 3 ? `
              <div onclick="Calendar.setViewMode('list')" style="font-size:10.5px;font-weight:700;color:var(--color-primary);cursor:pointer;padding:2px 4px;text-align:center;">
                +${dayCards.length - 3} more →
              </div>
            ` : ""}
          </div>
        </div>
      `;
    }

    // 3. Next month leading days to complete week grid
    const totalRendered = startDayIndex + totalDaysInMonth;
    const remaining = (7 - (totalRendered % 7)) % 7;
    for (let day = 1; day <= remaining; day++) {
      cellsHtml += `
        <div style="background:#f8fafc;opacity:0.45;padding:8px;min-height:110px;border-right:1px solid var(--color-border);border-bottom:1px solid var(--color-border);font-size:12px;color:var(--color-text-muted);">
          <div style="font-weight:600;margin-bottom:4px;">${day}</div>
        </div>
      `;
    }

    return `
      <!-- Weekday Header -->
      <div style="display:grid;grid-template-columns:repeat(7, 1fr);background:var(--color-surface-2);border-bottom:1px solid var(--color-border);">
        ${weekdays.map(w => `
          <div style="padding:10px 8px;text-align:center;font-weight:700;font-size:12px;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:0.5px;">
            ${w}
          </div>
        `).join("")}
      </div>

      <!-- Days Grid -->
      <div style="display:grid;grid-template-columns:repeat(7, 1fr);background:var(--color-border);">
        ${cellsHtml}
      </div>
    `;
  },

  renderList(allCards, year, month) {
    const isOwner = ((AppState.role || (typeof Session !== "undefined" && Session.roleId && Session.roleId()) || "owner").toLowerCase() === "owner");
    const sorted = [...allCards].sort((a,b) => new Date(a.dueDate) - new Date(b.dueDate));

    const overdue = [];
    const thisMonth = [];
    const later = [];

    sorted.forEach(c => {
      const d = new Date(c.dueDate);
      const isPast = (typeof daysFromNow === "function" ? daysFromNow(c.dueDate) < 0 : d < new Date().setHours(0,0,0,0));
      if (isPast) {
        overdue.push(c);
      } else if (d.getFullYear() === year && d.getMonth() === month) {
        thisMonth.push(c);
      } else {
        later.push(c);
      }
    });

    const renderItem = (c) => {
      const d = new Date(c.dueDate);
      const days = (typeof daysFromNow === "function" ? daysFromNow(c.dueDate) : Math.ceil((d - Date.now()) / 86400000));
      const isOverdue = days < 0;
      const board = (typeof getBoard === "function" ? getBoard(c.boardId) : null);
      const col = (typeof getBoardColumn === "function" ? getBoardColumn(c.boardId, c.status) : null);
      const colColor = col?.color || "#6b7280";
      const colName = col?.name || c.status;
      const cardPrice = c.budget || c.finalPrice || c.totalPrice || c.opportunity || c.price || 0;
      const hasCover = !!coverSrc(c);

      return `
        <div class="schedule-item-card" onclick="BoardView.openCardDetail('${escapeHtml(c.id)}', AppState.role)">
          <div class="schedule-card-main">
            <!-- Date Badge -->
            <div class="schedule-date-box ${isOverdue ? 'is-overdue' : ''}">
              <span class="schedule-date-num">${d.getDate()}</span>
              <span class="schedule-date-mon">${d.toLocaleDateString("en", { month: "short" })}</span>
            </div>

            <div class="schedule-icon-box${hasCover ? " has-cover" : ""}">
              ${scheduleCoverHtml(c)}
            </div>

            <!-- Title & Meta -->
            <div class="schedule-info-box">
              <div class="schedule-card-title">${escapeHtml(c.title || "Untitled Card")}</div>
              <div class="schedule-card-meta">
                ${(AppState.role || "").toLowerCase() === "designer" ? "" : `<span>👤 ${escapeHtml(c.clientName || 'Internal')}</span><span class="meta-dot">·</span>`}
                <span class="schedule-card-id">${escapeHtml(c.id)}</span>
                ${board ? `<span class="meta-dot">·</span><span>${board.icon || '📋'} ${escapeHtml(board.name)}</span>` : ''}
              </div>
            </div>
          </div>

          <!-- Bottom / Right Badges -->
          <div class="schedule-card-badges">
            <span class="schedule-status-tag" style="background:${colColor}18;color:${colColor};border-color:${colColor}40;">
              ${escapeHtml(colName)}
            </span>

            ${isOwner ? `
            <div class="schedule-price-tag">
              ${cardPrice > 0 ? `💰 ${inr(cardPrice)}` : `<span style="color:#2563eb;">💰 Set Price</span>`}
            </div>
            ` : ""}

            <span class="schedule-countdown-tag ${isOverdue ? 'is-overdue' : days === 0 ? 'is-today' : ''}">
              ${isOverdue ? `🚨 ${Math.abs(days)}d overdue` : days === 0 ? '✓ Due today' : `⏰ in ${days}d`}
            </span>

            <button class="btn btn-sm btn-ghost schedule-view-btn" onclick="event.stopPropagation(); BoardView.openCardDetail('${escapeHtml(c.id)}', AppState.role)">
              View →
            </button>
          </div>
        </div>
      `;
    };




    return `
      <div style="padding:14px 18px;border-bottom:1px solid var(--color-border);background:var(--color-surface-2);display:flex;justify-content:space-between;align-items:center;">
        <span style="font-weight:700;font-size:13px;color:var(--color-text);">Total Scheduled Tasks: <strong>${sorted.length}</strong></span>
        <span style="font-size:12px;color:var(--color-text-muted);">Click any row to open full jewelry job ticket</span>
      </div>

      ${overdue.length > 0 ? `
        <div style="background:#fef2f2;padding:10px 18px;font-weight:800;font-size:13px;color:#dc2626;border-bottom:1px solid #fecaca;display:flex;align-items:center;gap:6px;">
          <span>🚨 OVERDUE DELIVERABLES (${overdue.length})</span>
        </div>
        ${overdue.map(renderItem).join("")}
      ` : ""}

      <div style="background:var(--color-surface-2);padding:10px 18px;font-weight:800;font-size:13px;color:var(--color-text);border-bottom:1px solid var(--color-border);">
        📌 SCHEDULED IN ${new Date(year, month, 1).toLocaleString('en', {month:'long'}).toUpperCase()} ${year} (${thisMonth.length})
      </div>
      ${thisMonth.length === 0 ? `<div style="padding:24px;text-align:center;color:var(--color-text-muted);font-size:13px;">No deliveries scheduled in this month</div>` : thisMonth.map(renderItem).join("")}

      ${later.length > 0 ? `
        <div style="background:var(--color-surface-2);padding:10px 18px;font-weight:800;font-size:13px;color:var(--color-text-muted);border-bottom:1px solid var(--color-border);margin-top:10px;">
          🔮 UPCOMING LATER (${later.length})
        </div>
        ${later.map(renderItem).join("")}
      ` : ""}
    `;
  }
};

window.Calendar = Calendar;



