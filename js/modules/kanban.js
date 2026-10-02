/* ===========================================
   Boards (Trello-style) Module
   - Projects landing (all boards)
   - BoardView (Kanban with dynamic columns)
   - Drag-and-drop for cards + columns
   - Full card detail with checklists, attachments, watchers
   =========================================== */

// Live-mode helpers: persist to Supabase only when live AND the id is a real UUID.
function isLiveMode() { return !!(window.__AURUM_LIVE__ && window.API); }
function isUuid(s) { return typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s); }

// Escape user-entered text before injecting into HTML (prevents broken markup / XSS).
function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// Map an API card row (snake_case) → the local DATA.cards shape (camelCase the UI expects).
function mapApiCardToLocal(row) {
  const cl = (DATA.clients || []).find(c => c.id === row.client_id);
  return {
    id: row.code || row.id,
    dbId: row.id,
    title: row.title,
    boardId: row.board_id,
    status: row.column_id,
    clientId: row.client_id || null,
    clientName: cl?.name || "Internal",
    priority: row.priority || "medium",
    metal: row.metal || "yellow",
    icon: row.icon || "💎",
    labels: row.labels || [],
    assignees: [],
    watchers: [],
    opportunity: row.opportunity_pct || 0,
    budget: Number(row.budget) || 0,
    finalPrice: row.final_price != null ? Number(row.final_price) : undefined,
    dueDate: row.due_date || null,
    createdAt: (row.created_at || "").slice(0, 10) || "2026-06-10",
    description: row.description || "",
    diamondType: row.diamond_type || "—",
    gemstone: row.gemstone || "—",
    size: row.size || "—",
    estimateHrs: Number(row.estimate_hours) || 0,
    actualHrs: 0,
    archived: !!row.archived,
    attachments: [],
    checklists: [],
    comments: [],
    activity: [{ time: "just now", text: "Card created" }],
    timelogs: [],
  };
}

const Kanban = {
  moveCardUp(cardId) {
  const idx = DATA.cards.findIndex(c => c.id === cardId);
    if (idx > 0 && DATA.cards[idx - 1]) {
    [DATA.cards[idx - 1], DATA.cards[idx]] =
    [DATA.cards[idx], DATA.cards[idx - 1]];
    AppState.refresh();
  }
},

moveCardDown(cardId) {
  const idx = DATA.cards.findIndex(c => c.id === cardId);
    if (idx < DATA.cards.length - 1 && DATA.cards[idx + 1]) {
    [DATA.cards[idx + 1], DATA.cards[idx]] =
    [DATA.cards[idx], DATA.cards[idx + 1]];
    AppState.refresh();
  }
},
  view: "projects",       // "projects" | "board"
  currentBoardId: null,
  boardSubView: "kanban", // "kanban" | "list" | "calendar" | "members"
  filter: { search: "", priority: "", member: "", label: "" },
  composerColId: null,    // which column has the inline quick-add composer open

  render(role) {
    // Designers must land on their fixed Designer Board immediately on the
    // first click of "Boards" — never on a stale/foreign board (e.g. a
    // Client Board left over from a previous "Preview as" role) and never
    // via an intermediate board-selection screen. If the board currently
    // selected isn't the Designer Board and isn't a board this designer
    // created themselves, resolve straight to the Designer Board.
    if (role === "designer") {
      const designerBoard = (typeof getDesignerBoard === "function") ? getDesignerBoard() : null;
      const current = Kanban.currentBoardId ? DATA.boards.find(b => b.id === Kanban.currentBoardId) : null;
      const validForDesigner = current && (current.id === designerBoard?.id || current.createdByRole === "designer");
      if (designerBoard && (Kanban.view !== "board" || !validForDesigner)) {
        Kanban.view = "board";
        Kanban.currentBoardId = designerBoard.id;
      }
    }
    if (Kanban.view === "board" && Kanban.currentBoardId) {
      return BoardView.render(role, Kanban.currentBoardId);
    }
    return ProjectsView.render(role);
  },

  openBoard(boardId) {
    // Designers are locked to the fixed Designer Board for boards they didn't
    // create — but a board a designer created themselves should still open.
    if (typeof AppState !== "undefined" && AppState.role === "designer") {
      const designerBoard = (typeof getDesignerBoard === "function") ? getDesignerBoard() : null;
      const board = DATA.boards.find(b => b.id === boardId);
      const isOwn = board && board.createdByRole === "designer";
      if (designerBoard && !isOwn) boardId = designerBoard.id;
    }
    Kanban.view = "board"; 
    Kanban.currentBoardId = boardId;
    Kanban.boardSubView = "kanban";
    Kanban.filter = { search: "", priority: "", member: "", label: "" };
    AppState.refresh();
  },

  backToProjects() {
    Kanban.view = "projects";
    Kanban.currentBoardId = null;
    if (typeof AppState !== "undefined" && AppState.role === "client") {
      navigate("client-boards");
      return;
    }
    AppState.refresh();
  },

  // ---- Legacy: open a card from elsewhere (notifications, client portal) ----
  openCard(cardId, role) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    let boardId = c.boardId;
    // Designers are locked to the single Designer Board.
    if (role === "designer") {
      const designerBoard = (typeof getDesignerBoard === "function") ? getDesignerBoard() : null;
      if (designerBoard) boardId = designerBoard.id;
    }
    if (Kanban.view !== "board") {
      Kanban.view = "board";
      Kanban.currentBoardId = boardId;
    }
    BoardView.openCardDetail(cardId, role);
  },
};

/* ============================================================
   PROJECTS / BOARDS LANDING
   ============================================================ */
const ProjectsView = {
  filter: "all",
  deptFilter: "all",
  search: "",

  boardDepartmentId(b) {
    // Boards don't store a department directly — derive it from the
    // department most of the board's members belong to.
    if (!b.members || !b.members.length) return null;
    const counts = {};
    b.members.forEach(uid => {
      const u = userById(uid);
      const did = u?.departmentId;
      if (did) counts[did] = (counts[did] || 0) + 1;
    });
    const entries = Object.entries(counts);
    if (!entries.length) return null;
    entries.sort((a, b2) => b2[1] - a[1]);
    return entries[0][0];
  },

  render(role) {
    // Client-created order boards are hidden from most internal roles — staff
    // other than owner/sales manage client orders through the Clients section.
    // Owner and Sales need visibility into new order boards clients create.
    let boards = DATA.boards.filter(b =>
      !b.archived &&
      (!b.clientId || role === "sales" || role === "owner") &&
      (!b.visibleToRoles || b.visibleToRoles.includes(role))
    );

    // Designers always see the fixed "Designer Board" plus any boards they've
    // created themselves — new boards created from the designer's "My Boards"
    // page must stay visible there instead of disappearing.
    if (role === "designer") {
      const designerBoard = (typeof getDesignerBoard === "function") ? getDesignerBoard() : null;
      const ownBoards = DATA.boards.filter(b => !b.archived && b.id !== designerBoard?.id && b.createdByRole === "designer");
      boards = designerBoard ? [designerBoard, ...ownBoards] : ownBoards;
    }

    if (ProjectsView.filter === "starred") boards = boards.filter(b => b.starred);
    if (ProjectsView.deptFilter !== "all") {
      boards = boards.filter(b => ProjectsView.boardDepartmentId(b) === ProjectsView.deptFilter);
    }
    if (ProjectsView.search.trim()) {
      const q = ProjectsView.search.trim().toLowerCase();
      boards = boards.filter(b => (b.name || "").toLowerCase().includes(q) || (b.description || "").toLowerCase().includes(q));
    }

    const deptOpts = DATA.departments.map(d => `<option value="${d.id}" ${ProjectsView.deptFilter === d.id ? "selected" : ""}>${d.icon} ${d.name}</option>`).join("");

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Boards</h1>
          <div class="page-sub">${boards.length} active boards · Trello-style project management</div>
        </div>
        <div class="page-actions">
          <button class="btn" onclick="ProjectsView.toggleFilter()">${ProjectsView.filter === "starred" ? "★ Starred only" : "Show all"}</button>
          <button class="btn">📋 Templates</button>
          <button class="btn btn-primary" onclick="Forms.newBoard()">+ Create Board</button>
        </div>
      </div>

      <div style="display:flex;gap:10px;align-items:center;margin-bottom:18px;flex-wrap:wrap;">
        <select id="boardsDeptFilter" onchange="ProjectsView.setDeptFilter(this.value)" style="padding:8px 10px;border:1px solid var(--color-border);border-radius:8px;font-size:13px;">
          <option value="all" ${ProjectsView.deptFilter === "all" ? "selected" : ""}>🏢 All Departments</option>
          ${deptOpts}
        </select>
        <input id="boardsSearchInput" type="search" placeholder="🔍 Search boards…" value="${escapeHtml(ProjectsView.search)}" oninput="ProjectsView.setSearch(this.value)" style="flex:1;min-width:200px;padding:8px 12px;border:1px solid var(--color-border);border-radius:8px;font-size:13px;" />
      </div>

      <div class="boards-section">
        <div class="boards-section-title">⭐ Starred Boards</div>
        <div class="boards-grid">
          ${boards.filter(b => b.starred).map(b => ProjectsView.boardCard(b)).join("")}
          ${boards.filter(b => b.starred).length === 0 ? `<div class="empty" style="grid-column:1/-1;">No starred boards yet.</div>` : ""}
        </div>
      </div>

      <div class="boards-section" style="margin-top:24px;">
        <div class="boards-section-title">All Boards</div>
        <div class="boards-grid">
          ${boards.map(b => ProjectsView.boardCard(b)).join("")}
          <div class="board-card board-card-new" onclick="Forms.newBoard()">
            <div class="board-card-new-inner">
              <div style="font-size:32px;">+</div>
              <div style="margin-top:6px;font-weight:600;">Create new board</div>
              <div style="font-size:11px;color:var(--color-text-muted);margin-top:4px;">From template or blank</div>
            </div>
          </div>
        </div>
      </div>

      <div class="boards-section" style="margin-top:24px;">
        <div class="boards-section-title">📁 Templates</div>
        <div class="boards-grid">
          ${Object.entries(COLUMN_TEMPLATES).map(([name, cols]) => `
            <div class="board-card" style="background:linear-gradient(135deg,#475569,#64748b);" onclick="Forms.newBoard('${name}')">
              <div class="board-card-inner">
                <div style="font-size:22px;">📋</div>
                <div class="board-card-name">${name}</div>
                <div class="board-card-meta">Template · ${cols.length} columns</div>
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  setDeptFilter(deptId) {
    ProjectsView.deptFilter = deptId;
    AppState.refresh();
  },

  setSearch(val) {
    ProjectsView.search = val;
    AppState.refresh();
  },

  toggleFilter() {
    ProjectsView.filter = ProjectsView.filter === "all" ? "starred" : "all";
    AppState.refresh();
  },

  boardCard(b) {
    const total = cardsOnBoard(b.id).length;
    const memberAvatars = b.members.slice(0, 4).map(uid => {
      const u = userById(uid);
      return u ? `<div class="kcard-avatar" style="background:${u.color};width:20px;height:20px;font-size:9px;" title="${u.name}">${u.initials}</div>` : "";
    }).join("");
    const extra = b.members.length > 4 ? `<div class="kcard-avatar" style="background:#aaa;width:20px;height:20px;font-size:9px;">+${b.members.length - 4}</div>` : "";

    return `
      <div class="board-card" style="background:${BOARD_BACKGROUNDS[b.background] || BOARD_BACKGROUNDS.slate};" onclick="Kanban.openBoard('${b.id}')">
        <button class="board-star ${b.starred ? 'starred' : ''}" onclick="event.stopPropagation();ProjectsView.toggleStar('${b.id}')" title="Star">★</button>
        <div class="board-card-inner">
          <div style="font-size:28px;">${b.icon}</div>
          <div class="board-card-name">${b.name}</div>
          <div class="board-card-meta">${total} cards · ${b.columns.length} lists</div>
          ${b.clientId ? `<div style="font-size:10px;margin-top:4px;padding:2px 8px;border-radius:10px;background:rgba(255,255,255,0.25);display:inline-block;">👤 Client order</div>` : ""}
        </div>
        <div class="board-card-footer">
          <div style="display:flex;">${memberAvatars}${extra}</div>
          <span style="font-size:10px;opacity:0.8;">${b.visibility}</span>
        </div>
      </div>
    `;
  },

  async toggleStar(boardId) {
    const b = getBoard(boardId);
    if (!b) return;
    b.starred = !b.starred;
    if (isLiveMode() && isUuid(boardId)) {
      try { b.starred ? await API.boards.star(boardId) : await API.boards.unstar(boardId); } catch (e) {}
    }
    AppState.refresh();
    showToast(b.starred ? "★ Starred" : "Unstarred");
  },
};

/* ============================================================
   BOARD VIEW (single board's Kanban)
   ============================================================ */
  const BoardView = {
  // Mobile board zoom: the default mobile column width (42vw, ~2 columns
  // + a partial third visible — see styles.css) IS the "zoomed out" state,
  // no toggle needed for it. This only tracks the opposite: "zoomed in",
  // which widens columns back to the original close-up single-column
  // view, for anyone who wants to actually read a column's cards without
  // the narrower default squeezing things down. Persisted per-browser so
  // the choice survives a refresh, same pattern as Background's localStorage use.
  _ZOOM_KEY: "aurum_board_zoomed_in_v1",

  isZoomedIn() {
    try { return localStorage.getItem(BoardView._ZOOM_KEY) === "1"; }
    catch (e) { return false; }
  },

  toggleZoom() {
    const next = !BoardView.isZoomedIn();
    try { localStorage.setItem(BoardView._ZOOM_KEY, next ? "1" : "0"); } catch (e) {}
    AppState.refresh();
  },

  moveCardUp(cardId) {
  const card = DATA.cards.find(c => c.id === cardId);
  if (!card) return;

  const cardsInColumn = DATA.cards.filter(c => c.status === card.status);

  const index = cardsInColumn.findIndex(c => c.id === cardId);
  if (index <= 0) return;

  const current = cardsInColumn[index];
  const previous = cardsInColumn[index - 1];

  const currentGlobal = DATA.cards.findIndex(c => c.id === current.id);
  const previousGlobal = DATA.cards.findIndex(c => c.id === previous.id);

  [DATA.cards[currentGlobal], DATA.cards[previousGlobal]] =
  [DATA.cards[previousGlobal], DATA.cards[currentGlobal]];

  AppState.refresh();
},
moveCardDown(cardId) {
  const card = DATA.cards.find(c => c.id === cardId);
  if (!card) return;

  const cardsInColumn = DATA.cards.filter(c => c.status === card.status);

  const index = cardsInColumn.findIndex(c => c.id === cardId);
  if (index >= cardsInColumn.length - 1) return;

  const current = cardsInColumn[index];
  const next = cardsInColumn[index + 1];

  const currentGlobal = DATA.cards.findIndex(c => c.id === current.id);
  const nextGlobal = DATA.cards.findIndex(c => c.id === next.id);

  [DATA.cards[currentGlobal], DATA.cards[nextGlobal]] =
  [DATA.cards[nextGlobal], DATA.cards[currentGlobal]];

  AppState.refresh();
},
  render(role) {
    const board = getBoard(Kanban.currentBoardId);
    if (!board) { Kanban.backToProjects(); return; }

    // Defensive backstop for ProjectsView's list filter above — blocks
    // direct navigation (a stale link, a role switch mid-session, etc.)
    // to a board this role was never meant to see, e.g. Production Floor
    // is Owner/Sales/HOD only; Designer and Accountant are redirected.
    if (board.visibleToRoles && !board.visibleToRoles.includes(role)) {
      showToast("🔒 You don't have access to this board");
      Kanban.backToProjects();
      return;
    }

    let cards = cardsOnBoard(board.id);

    // Once a design is handed off to Production Floor ("Order Confirmed"
    // onward), the Designer's involvement with it is over — never show that
    // card to a Designer, on this board or anywhere else it might be listed.
    if (role === "designer") {
      cards = cards.filter(c => !c.hiddenFromDesigner);
    }

    // Client board and Designer Board: arrange designs by card number, descending
    if (board.clientId || board.name === "Designer Board") {
      cards = [...cards].sort((a, b) => {
        const numA = parseInt((String(a.id).match(/\d+/) || ["0"])[0], 10);
        const numB = parseInt((String(b.id).match(/\d+/) || ["0"])[0], 10);
        return numB - numA;
      });
    }

    // Apply filters
    const f = Kanban.filter;
    if (f.search) cards = cards.filter(c => (c.title + c.description + c.id).toLowerCase().includes(f.search.toLowerCase()));
    if (f.priority) cards = cards.filter(c => c.priority === f.priority);
    if (f.member) cards = cards.filter(c => (c.assignees || []).includes(f.member));
    if (f.label) cards = cards.filter(c => (c.labels || []).includes(f.label));

    // Designers only see cards assigned to them on the design board
    const designBoardId = (typeof Session !== "undefined" && Session.designBoardId && Session.designBoardId());
    if (role === "designer" && board.id === designBoardId) {
      const meId = (typeof Session !== "undefined" && Session.userId()) || "u5";
      cards = cards.filter(c => (c.assignees || []).includes(meId));
    }

    const allLabels = [...new Set(DATA.cards.filter(c => c.boardId === board.id).flatMap(c => c.labels || []))];

    const html = `
      <div class="board-header" style="background:${BOARD_BACKGROUNDS[board.background] || BOARD_BACKGROUNDS.navy};">
        <div class="board-header-left">
          <button class="btn-ghost" style="color:white;font-size:13px;" onclick="Kanban.backToProjects()">← Boards</button>
          <h1 class="board-header-title">${board.icon} ${board.name}</h1>
          <button class="board-star ${board.starred ? 'starred' : ''}" style="position:static;font-size:18px;" onclick="ProjectsView.toggleStar('${board.id}')">★</button>
          <span class="board-visibility">${board.visibility}</span>
        </div>
        <div class="board-header-right">
          <div class="board-members">
            ${board.members.slice(0, 6).map(uid => {
              const u = userById(uid);
              return u ? `<div class="kcard-avatar" style="background:${u.color};border-color:rgba(255,255,255,0.4);" title="${u.name}">${u.initials}</div>` : "";
            }).join("")}
            ${board.members.length > 6 ? `<div class="kcard-avatar" style="background:#fff;color:#333;border-color:rgba(255,255,255,0.4);">+${board.members.length - 6}</div>` : ""}
          </div>
          <button class="btn-ghost" style="color:white;" onclick="BoardView.showMembers()">👥 Members</button>
          <button class="btn-ghost" style="color:white;" onclick="BoardView.showAutomations()">⚡ Automations</button>
          <button class="btn-ghost" style="color:white;" onclick="Forms.editBoard('${board.id}')">⋯ Settings</button>
        </div>
      </div>

      <div class="board-subnav">
        <div class="board-tabs">
          <button class="board-tab ${Kanban.boardSubView === 'kanban' ? 'active' : ''}" onclick="BoardView.setSubView('kanban')">📋 Board</button>
          <button class="board-tab ${Kanban.boardSubView === 'list' ? 'active' : ''}" onclick="BoardView.setSubView('list')">☰ List</button>
          <button class="board-tab ${Kanban.boardSubView === 'calendar' ? 'active' : ''}" onclick="BoardView.setSubView('calendar')">📅 Calendar</button>
          <button class="board-tab ${Kanban.boardSubView === 'members' ? 'active' : ''}" onclick="BoardView.setSubView('members')">👥 Members</button>
        </div>
        <div class="board-toolbar">
          <input id="board_search" placeholder="Filter cards..." oninput="BoardView.applyFilter('search', this.value)" value="${f.search}" />
          <select onchange="BoardView.applyFilter('priority', this.value)">
            <option value="">All priorities</option>
            ${["urgent","high","medium","low"].map(p => `<option value="${p}" ${f.priority === p ? "selected" : ""}>${p}</option>`).join("")}
          </select>
          <select onchange="BoardView.applyFilter('member', this.value)">
            <option value="">All members</option>
            ${board.members.map(uid => { const u = userById(uid); return u ? `<option value="${uid}" ${f.member === uid ? "selected" : ""}>${u.name}</option>` : ""; }).join("")}
          </select>
          <select onchange="BoardView.applyFilter('label', this.value)">
            <option value="">All labels</option>
            ${allLabels.map(l => `<option value="${l}" ${f.label === l ? "selected" : ""}>${l}</option>`).join("")}
          </select>
          ${(f.search || f.priority || f.member || f.label) ? `<button class="btn btn-sm" onclick="BoardView.clearFilters()">✕ Clear</button>` : ""}
        </div>
      </div>

      ${BoardView.renderSubView(board, cards, role)}
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ---------- PHASE VISIBILITY RULES ----------
  // Matched by normalized column NAME (not ID) since every board generates
  // its own copy of these columns with different UUIDs — confirmed against
  // live data (e.g. "Sent to Customer" has a different column_id on every
  // client's board).
  //
  // This is a pure DISPLAY rule only: a card's real status/column_id,
  // board_id, activity history, comments, attachments, and dbId are never
  // touched here — only which columns render for the current viewer.
  // Recomputed fresh from persistent column/card data on every render, so
  // it's automatically correct after refresh, logout/login, or role switch
  // without any localStorage/session caching.
  ROLE_HIDDEN_PHASE_NAMES: {
    // Designer doesn't see the client-only handoff phases, nor the
    // production-floor stages that begin once Order Confirmed is reached —
    // those are HOD/Production Floor territory, not Designer Board.
    designer: [
      "sent to customer", "awaiting confirmation",
      "cad", "wax model", "casting", "stone setting", "polishing",
      "quality check", "ready to ship", "shipped", "delivered",
    ],
    // Client, Sales, Owner, HOD are intentionally NOT listed here — they
    // see every phase, matching the corrected requirement (previously
    // Client had Sent to Customer/Awaiting Confirmation hidden — that was
    // wrong; Client is the one who moves cards INTO those phases).
  },

  _normalizePhaseName(name) {
    return (name || "").replace(/[^\p{L}\p{N}\s]/gu, "").trim().toLowerCase();
  },

  isColumnHiddenForRole(col, role) {
    const hidden = BoardView.ROLE_HIDDEN_PHASE_NAMES[role];
    if (!hidden) return false;
    return hidden.includes(BoardView._normalizePhaseName(col.name));
  },

  renderSubView(board, cards, role) {
    // Applied once here (not per-view) so Kanban/List/Calendar all stay
    // consistent — a card in a role-hidden phase shouldn't reappear just
    // by switching view mode.
    const hiddenColIds = new Set(
      board.columns.filter(col => BoardView.isColumnHiddenForRole(col, role)).map(col => col.id)
    );
    if (hiddenColIds.size) cards = cards.filter(c => !hiddenColIds.has(c.status));
    if (Kanban.boardSubView === "list") return BoardView.renderListView(board, cards, role);
    if (Kanban.boardSubView === "calendar") return BoardView.renderCalendarView(board, cards, role);
    if (Kanban.boardSubView === "members") return BoardView.renderMembersView(board, role);
    return BoardView.renderKanbanView(board, cards, role);
  },

  setSubView(v) {
    Kanban.boardSubView = v;
    AppState.refresh();
  },

  applyFilter(k, v) {
    Kanban.filter[k] = v;
    AppState.refresh();
  },

  clearFilters() {
    Kanban.filter = { search: "", priority: "", member: "", label: "" };
    AppState.refresh();
  },

  // ---------- KANBAN VIEW ----------
  renderKanbanView(board, cards, role) {
    // Columns themselves are hidden (not just their cards) for a role that
    // shouldn't see this phase at all — a card sitting in a hidden column
    // simply won't render anywhere, satisfying "disappears until it
    // reaches a visible phase again" without needing per-card reassignment.
    const visibleColumns = board.columns.filter(col => !BoardView.isColumnHiddenForRole(col, role));
    const zoomedIn = BoardView.isZoomedIn();
    return `
      <div class="kanban${zoomedIn ? ' kanban-zoomed-in' : ''}" id="kanban_${board.id}">
        ${visibleColumns.map((col, idx) => BoardView.renderColumn(board, col, idx, cards.filter(c => c.status === col.id), role)).join("")}
        <div class="kanban-col-new" onclick="Forms.newColumn('${board.id}')">
          <div style="font-size:22px;color:var(--color-text-muted);">+</div>
          <div style="font-size:12px;color:var(--color-text-muted);margin-top:4px;">Add list</div>
        </div>
      </div>
      <button class="kanban-zoom-btn" onclick="BoardView.toggleZoom()"
        title="${zoomedIn ? 'Zoom out — show more phases at once' : 'Zoom in — see this phase up close'}"
        aria-label="${zoomedIn ? 'Zoom out' : 'Zoom in'}">
        ${zoomedIn ? '🔍−' : '🔍+'}
      </button>
    `;
  },

  renderColumn(board, col, idx, cards, role) {
    const wipBreached = col.wipLimit && cards.length > col.wipLimit;
    const isClientSubUser = !!(board.clientId && typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser());
    const canAddCard = !isClientSubUser || Session.hasClientPerm("editor");
    return `
      <div class="kanban-col" draggable="true" data-col-id="${col.id}"
           ondragstart="BoardView.colDragStart(event,'${col.id}')"
           ondragover="event.preventDefault();this.classList.add('dragover');"
           ondragleave="this.classList.remove('dragover')"
           ondrop="BoardView.colDrop(event,'${col.id}')">
        <div class="kanban-col-header">
          <div class="kanban-col-bar" style="background:${col.color}"></div>
          <div class="kanban-col-name" ondblclick="BoardView.renameColumn('${board.id}','${col.id}')">${col.name}</div>
          <div class="kanban-col-count ${wipBreached ? 'wip-breached' : ''}" title="${col.wipLimit ? cards.length + '/' + col.wipLimit + ' (WIP limit)' : cards.length + ' cards'}">${cards.length}${col.wipLimit ? '/' + col.wipLimit : ''}</div>
          <button class="kanban-col-menu" onclick="BoardView.showColumnMenu(event,'${board.id}','${col.id}')">⋯</button>
        </div>
        <div class="kanban-col-body"
             style="max-height:calc(100vh - 260px);overflow-y:auto;"
             ondragover="event.preventDefault();this.parentElement.classList.add('dragover');"
             ondragleave="this.parentElement.classList.remove('dragover')"
             ondrop="BoardView.cardDrop(event,'${col.id}')">
          ${cards.map(c => BoardView.renderCard(c, role)).join("")}
          ${cards.length === 0 ? `<div style="color:#bbb;font-size:11px;text-align:center;padding:10px;">Drop cards here</div>` : ""}
        </div>
        ${Kanban.composerColId === col.id ? `
          <div class="kanban-col-composer">
            <textarea id="composer_${col.id}"
                      placeholder="Enter a title for this card..."
                      onkeydown="BoardView.composerKey(event,'${col.id}')"></textarea>
            <div class="composer-actions">
              <button class="btn btn-sm btn-primary" onclick="BoardView.submitComposer('${col.id}')">Add card</button>
              <button class="btn-ghost composer-close" onclick="BoardView.closeComposer()">✕</button>
              <span style="flex:1;"></span>
              <button class="btn-ghost composer-advanced" onclick="BoardView.closeComposer();Forms.newCard('${col.id}','${board.id}')" title="Open full form">⋯</button>
            </div>
          </div>
        ` : (canAddCard ? `
          <button class="kanban-col-add" onclick="${board.clientId ? `Forms.newClientOrderCard('${col.id}','${board.id}')` : `BoardView.openComposer('${col.id}')`}">+ Add a card</button>
        ` : "")}
      </div>
    `;
  },

  // ---------- Inline quick-add composer ----------
  openComposer(colId) {
    Kanban.composerColId = colId;
    AppState.refresh();
    setTimeout(() => {
      const ta = document.getElementById('composer_' + colId);
      if (ta) ta.focus();
    }, 0);
  },

  closeComposer() {
    Kanban.composerColId = null;
    AppState.refresh();
  },

  composerKey(e, colId) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      BoardView.submitComposer(colId);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      BoardView.closeComposer();
    }
  },

  async submitComposer(colId) {
    const ta = document.getElementById('composer_' + colId);
    if (!ta || !ta.value.trim()) return;
    const board = getBoard(Kanban.currentBoardId);
    const title = ta.value.trim();
    ta.value = "";

    // LIVE MODE — persist to Supabase, then add the real row locally
    if (window.__AURUM_LIVE__ && window.API) {
      try {
        const row = await API.cards.create({
          boardId: board.id,
          columnId: colId,
          title,
          priority: "medium",
          metal: "yellow",
          icon: board.icon || "💎",
        });
        DATA.cards.push(mapApiCardToLocal(row));
        showToast(`✓ ${row.code || "Card"} saved`);
        AppState.refresh();
        setTimeout(() => document.getElementById('composer_' + colId)?.focus(), 0);
        return;
      } catch (e) {
        showToast("✗ Could not save card: " + e.message);
        ta.value = title; // restore so the user doesn't lose their text
        return;
      }
    }

    // PROTOTYPE MODE — in-memory only
    const prefix = (board.name || "CARD").split(/[\s-]/)[0].slice(0, 3).toUpperCase();
    const card = {
      id: prefix + "-" + (500 + DATA.cards.length),
      boardId: board.id, title, clientId: null, clientName: "Internal",
      status: colId, priority: "medium", metal: "yellow", icon: board.icon || "📋",
      labels: [], assignees: [], opportunity: 0, budget: 0, dueDate: null,
      createdAt: "2026-06-10", description: "", diamondType: "—", gemstone: "—", size: "—",
      estimateHrs: 0, comments: [], attachments: [], checklists: [], watchers: [], archived: false,
      activity: [{ time: "just now", text: "Card created" }],
    };
    DATA.cards.push(card);
    showToast(`✓ ${card.id} added`);
    AppState.refresh();
    setTimeout(() => document.getElementById('composer_' + colId)?.focus(), 0);
  },

  renderCard(c, role) {
  const priority = (c.priority || (c.labels && c.labels[0]) || "MEDIUM").toUpperCase();

  const priorityClass =
    priority === "URGENT" ? "urgent" :
    priority === "HIGH" ? "high" :
    priority === "LOW" ? "low" : "medium";

  const category =
    c.category ||
    (c.labels && c.labels[1]) ||
    "Jewellery";

  const dueText = c.dueDate ? fmtDate(c.dueDate) : "20 Jun";
  const checklistDone = c.checklist?.done ?? 1;
  const checklistTotal = c.checklist?.total ?? 0;
  const commentsCount = c.comments?.length ?? 0;
  const progress = c.progress ?? 50;
  const hasVoiceNote = !!c.voiceNote || (c.attachments || []).some(a => a.type === "voice");

  // Jewellery icon / emoji in cover
  const jewelleryIcon = c.icon || "💍";

  // Multi-photo support: combine any image-type attachments with the legacy
  // single coverImage (older cards), de-duplicated, for a thumbnail gallery
  // on the cover instead of a single replaceable image.
  const cardPhotos = (() => {
    const fromAttachments = (c.attachments || [])
      .filter(a => a.type === "image" && (a.dataUrl || a.url || a.fileUrl))
      .map(a => a.dataUrl || a.url || a.fileUrl);
    const list = c.coverImage ? [c.coverImage, ...fromAttachments] : fromAttachments;
    return [...new Set(list)];
  })();
  const extraPhotoCount = Math.max(0, cardPhotos.length - 1);

  return `
    <div class="kcard" draggable="${c._mirrored ? "false" : "true"}" data-card-id="${c.id}"
         ${c._mirrored ? "" : `ondragstart="BoardView.cardDragStart(event,'${c.id}')"`}
         ondragend="BoardView.cardDragEnd(event)"
         onclick="${c.approvalStatus === 'rejected' && AppState.role === 'client' ? `Forms.editAndResubmitOrder('${c.id}')` : `BoardView.openCardDetail('${c.id}','${AppState.role}')`}"
         style="
           background:#fff;
           border-radius:18px;
           overflow:hidden;
           box-shadow:0 8px 24px rgba(15,23,42,0.08);
           border:${c.approvalStatus === 'rejected' ? '2px solid var(--color-danger)' : '1px solid #eef2f7'};
           ${c._mirrored ? "opacity:0.85;" : ""}
         ">
      ${c._mirrored ? `<div style="font-size:10.5px;font-weight:700;text-align:center;padding:4px 8px;background:var(--color-surface-2);color:var(--color-text-muted);">👁 View only — managed on ${esc((typeof getBoard === "function" && getBoard(c._realBoardId)?.name) || "another board")}</div>` : ""}
      ${c.approvalStatus === 'rejected' ? `<div style="font-size:11px;font-weight:700;text-align:center;padding:5px 8px;background:var(--color-danger-soft, #fdecea);color:var(--color-danger);">❌ Not approved${c.rejectionReason ? ' — ' + esc(c.rejectionReason) : ''}${AppState.role === 'client' ? ' · tap to edit &amp; resubmit' : ''}</div>` : ""}

      <!-- TOP COVER -->
      <div class="kcard-cover" style="
        position:relative;
        min-height:150px;
        background:${cardPhotos[0]
          ? `url('${cardPhotos[0]}') center/cover no-repeat`
          : 'linear-gradient(135deg,#f6dc72 0%, #efc84d 100%)'};
        overflow:hidden;
      ">

        ${cardPhotos[0] ? `
          <div style="
            position:absolute;
            inset:0;
            background:linear-gradient(to top, rgba(15,23,42,0.18), rgba(15,23,42,0.03));
            z-index:1;
          "></div>
          <button class="btn"
            style="
              position:absolute;
              bottom:8px;
              right:8px;
              z-index:4;
              background:rgba(255,255,255,0.95);
              color:#0f172a;
              border:none;
              border-radius:8px;
              padding:5px 10px;
              font-size:11px;
              font-weight:700;
              box-shadow:0 4px 14px rgba(0,0,0,0.18);
              cursor:pointer;
            "
            onclick="event.stopPropagation(); BoardView.addAttachment('${c.id}')">
            ${extraPhotoCount > 0 ? `🖼 +${extraPhotoCount}` : "＋ Add"}
          </button>
        ` : ""}

        ${hasVoiceNote ? `
          <button class="btn btn-sm" style="
            position:absolute;
            bottom:8px;
            left:8px;
            z-index:4;
            background:rgba(255,255,255,0.95);
            color:#0f172a;
            border:none;
            border-radius:8px;
            padding:5px 9px;
            font-size:11px;
            font-weight:700;
            box-shadow:0 4px 14px rgba(0,0,0,0.18);
            cursor:pointer;
          " onclick="event.stopPropagation(); BoardView.playVoice('${c.id}', 0)">▶ Listen</button>
        ` : ""}

        <!-- Card ID pill -->
        <div style="
          position:absolute;
          top:8px;
          left:8px;
          z-index:3;
          background:#fff;
          color:#0f172a;
          padding:4px 9px;
          border-radius:8px;
          font-size:11px;
          font-weight:700;
          box-shadow:0 2px 10px rgba(0,0,0,0.06);
        ">
          ${esc(c.id)}
        </div>

        <!-- Priority pill -->
        <div style="
          position:absolute;
          top:8px;
          right:8px;
          z-index:3;
          padding:4px 9px;
          border-radius:8px;
          font-size:11px;
          font-weight:700;
          color:#fff;
          background:${
            priorityClass === "urgent" ? "#e11d48" :
            priorityClass === "high" ? "#dc2626" :
            priorityClass === "low" ? "#16a34a" :
            "#2563eb"
          };
          box-shadow:0 2px 10px rgba(0,0,0,0.08);
        ">
          ${esc(priority)}
        </div>

        <!-- Jewellery icon / cover image placeholder -->
        ${!cardPhotos[0] ? `
          <div style="
            position:absolute;
            inset:0;
            z-index:2;
            display:flex;
            flex-direction:column;
            align-items:center;
            justify-content:center;
            gap:14px;
          ">
            <div style="
  font-size:46px;
  line-height:1;
  margin-top:6px;
  filter:drop-shadow(0 6px 12px rgba(0,0,0,0.10));
">
  ${jewelleryIcon}
</div>

            <div style="
              width:84px;
              height:84px;
              border-radius:24px;
              background:rgba(255,255,255,0.82);
              display:flex;
              align-items:center;
              justify-content:center;
              font-size:34px;
              box-shadow:0 10px 24px rgba(0,0,0,0.10);
              backdrop-filter:blur(3px);
            ">🖼️</div>

            <button class="btn btn-primary"
              style="
                border-radius:999px;
                padding:12px 26px;
                font-size:16px;
                font-weight:700;
                background:#172b7a;
                border:none;
                box-shadow:0 10px 24px rgba(23,43,122,0.22);
              "
              onclick="event.stopPropagation(); BoardView.addAttachment('${c.id}')">
              + Add Image
            </button>
          </div>
        ` : ""}
      </div>

      <!-- BOTTOM WHITE AREA -->
      <div style="
        background:#fff;
        padding:16px 18px 18px;
        border-top:1px dashed #e5e7eb;
      ">
        <!-- Footer meta row -->
        <div style="
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:12px;
          flex-wrap:wrap;
          color:#475569;
          font-size:14px;
        ">
          ${(() => {
            // Client code is only shown while the card is still sitting on the
            // client's own order board (i.e. pre-approval). Once approved and
            // moved to the Designer Board (or any other internal board), it's
            // no longer shown on the card face.
            const board = (typeof getBoard === "function") ? getBoard(c.boardId) : null;
            const onClientBoard = board && board.clientId && board.clientId === c.clientId;
            const code = c.clientCode || (typeof clientById === "function" && clientById(c.clientId)?.code);
            return (onClientBoard && code) ? `
              <span style="
                display:inline-flex;
                align-items:center;
                padding:5px 12px;
                border-radius:8px;
                font-size:12.5px;
                font-weight:700;
                background:#eef2ff;
                color:#3730a3;
              ">👤 ${esc(code)}</span>
            ` : "";
          })()}
        </div>
      </div>
    </div>
  `;
},

  // ---------- LIST VIEW ----------
  renderListView(board, cards, role) {
    return `
      <table class="table">
        <thead><tr>
          <th>Card</th><th>Status</th><th>Priority</th><th>Members</th><th>Labels</th><th>Due</th><th></th>
        </tr></thead>
        <tbody>
          ${cards.map(c => {
            const col = getBoardColumn(c.boardId, c.status);
            return `<tr onclick="BoardView.openCardDetail('${c.id}','${role}')" style="cursor:pointer;">
              <td>
                <div style="display:flex;align-items:center;gap:10px;">
                  <div style="font-size:22px;">${c.icon}</div>
                  <div>
                    <strong>${c.title}</strong>
                    <div style="font-size:11px;color:var(--color-text-muted);">${c.id} · ${c.clientName}</div>
                  </div>
                </div>
              </td>
              <td><span class="status-pill" style="background:${col?.color}22;color:${col?.color};">${col?.name || c.status}</span></td>
              <td><span class="kcard-cover-prio prio-${c.priority}" style="position:static;">${c.priority.toUpperCase()}</span></td>
              <td><div class="kcard-assignees">${(c.assignees || []).map(uid => { const u = userById(uid); return u ? `<div class="kcard-avatar" style="background:${u.color}">${u.initials}</div>` : ""; }).join("")}</div></td>
              <td><div class="kcard-labels">${(c.labels || []).map(l => `<span class="label-pill ${l.toLowerCase()}">${l}</span>`).join("")}</div></td>
              <td>${fmtDate(c.dueDate)}</td>
              <td><button class="btn btn-sm" onclick="event.stopPropagation();BoardView.openCardDetail('${c.id}','${role}')">Open</button></td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    `;
  },

  // ---------- CALENDAR VIEW ----------
  renderCalendarView(board, cards, role) {
    const byDate = {};
    cards.forEach(c => {
      if (!c.dueDate) return;
      (byDate[c.dueDate] = byDate[c.dueDate] || []).push(c);
    });
    const dates = Object.keys(byDate).sort();
    return `
      <div class="card">
        <div class="card-title">Cards by Due Date</div>
        ${dates.map(d => `
          <div style="padding:14px 0;border-bottom:1px solid var(--color-border);">
            <div style="font-weight:600;color:var(--color-primary);margin-bottom:8px;">${fmtDate(d)} · ${daysFromNow(d) === 0 ? "Today" : daysFromNow(d) < 0 ? Math.abs(daysFromNow(d)) + " days overdue" : "in " + daysFromNow(d) + " days"}</div>
            ${byDate[d].map(c => `
              <div style="display:flex;gap:10px;padding:6px 0;cursor:pointer;" onclick="BoardView.openCardDetail('${c.id}','${role}')">
                <span style="font-size:18px;">${c.icon}</span>
                <span style="flex:1;"><strong>${c.id}</strong> · ${c.title}</span>
                <span style="font-size:11px;color:var(--color-text-muted);">${c.clientName}</span>
              </div>
            `).join("")}
          </div>
        `).join("")}
        ${dates.length === 0 ? '<div class="empty">No cards with due dates</div>' : ""}
      </div>
    `;
  },

  // ---------- MEMBERS VIEW ----------
  renderMembersView(board, role) {
    return `
      <div class="card">
        <div class="card-title">Board Members (${board.members.length})</div>
        ${board.members.map(uid => {
          const u = userById(uid);
          if (!u) return "";
          const assignedCards = cardsOnBoard(board.id).filter(c => (c.assignees || []).includes(uid));
          return `
            <div style="display:flex;gap:14px;padding:14px 0;border-bottom:1px solid var(--color-border);align-items:center;">
              <div class="kcard-avatar" style="width:42px;height:42px;font-size:13px;background:${u.color};border:none;">${u.initials}</div>
              <div style="flex:1;">
                <strong>${u.name}</strong>
                <div style="font-size:12px;color:var(--color-text-muted);">${u.email} · ${u.role}</div>
              </div>
              <div style="text-align:right;font-size:12px;">
                <div><strong>${assignedCards.length}</strong> cards</div>
                <div style="color:var(--color-text-muted);">on this board</div>
              </div>
              <button class="btn btn-sm">Remove</button>
            </div>
          `;
        }).join("")}
        <div style="margin-top:14px;">
          <button class="btn btn-primary" onclick="Forms.addBoardMember('${board.id}')">+ Add member</button>
        </div>
      </div>
    `;
  },

  // ---------- DRAG & DROP ----------
  cardDragStart(e, cardId) {
    e.dataTransfer.setData("text/cardId", cardId);
    e.dataTransfer.effectAllowed = "move";
    e.target.classList.add("dragging");
  },
  cardDragEnd(e) {
    e.target.classList.remove("dragging");
    document.querySelectorAll(".kanban-col.dragover").forEach(el => el.classList.remove("dragover"));
  },
  async cardDrop(e, colId) {
    e.preventDefault();
    e.stopPropagation();
    const cardId = e.dataTransfer.getData("text/cardId");
    if (!cardId) return;
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    if (c.boardId !== Kanban.currentBoardId) {
      showToast("This order is managed on its working board — open it from there to change its stage.");
      AppState.refresh();
      return;
    }
    if (c.status === colId) { AppState.refresh(); return; }
    const col = getBoardColumn(c.boardId, colId);
    if (col?.name === "Design" && !Session.can("move_to_design")) {
  showToast("Permission denied");
  return;
}

if (col?.name === "Production" && !Session.can("move_to_production")) {
  showToast("Permission denied");
  return;
}

if (col?.name === "Delivered" && !Session.can("mark_delivered")) {
  showToast("Permission denied");
  return;
}
    const previousStatus = c.status;
    c.status = colId;
    c.activity = c.activity || [];
    c.activity.unshift({ time: "just now", text: `Moved to ${col?.name}` });

    let saved = true;
    if (isLiveMode() && c.dbId && isUuid(colId)) {
      try {
        await API.cards.move(c.dbId, { columnId: colId });
      } catch (err) {
        // Server didn't persist the move — roll back so the board (and the
        // client's copy of this same card) don't show a phase that will
        // disappear again on the next refresh, and don't notify the client
        // about a move that didn't actually stick.
        saved = false;
        c.status = previousStatus;
        c.activity.shift();
        showToast("✗ Could not move card: " + err.message);
      }
    }
    if (!saved) { AppState.refresh(); return; }

    // Keep the local persistence snapshots for THIS card current on every
    // move — not just for its linked counterpart. Two concrete bugs this
    // fixes:
    //  1) Client Board: a card approved/resubmitted earlier had its phase
    //     snapshotted into CLIENT_ORDERS_KEY at that moment only. Every
    //     later legitimate move (Sent to Customer → Awaiting Confirmation →
    //     Order Confirmed) updated c.status in memory (and the backend, if
    //     reachable) but never refreshed that snapshot — so
    //     rehydrateClientOrderDecisions() kept reapplying the OLD phase on
    //     every refresh, overwriting whatever the backend actually had.
    //  2) Production Floor: this card is a synthetic hand-off card with no
    //     real backend row of its own — its column ids aren't real UUIDs,
    //     so the API.cards.move() above is silently skipped. Without
    //     refreshing the hand-off snapshot here, every move the HOD makes
    //     (CAD → Wax Model → Casting → ...) is lost on refresh and the card
    //     resets to whatever phase it was handed off in ("Order Confirmed").
    // Both calls are no-ops for cards that don't already have a matching
    // saved record, so this is safe to run unconditionally on every move.
    if (typeof _persistClientOrderDecisionForCard === "function") _persistClientOrderDecisionForCard(c);
    else if (typeof persistClientOrderDecision === "function") persistClientOrderDecision(c.id);
    if (typeof persistProductionCardStatus === "function") persistProductionCardStatus(c);

    if (typeof syncLinkedClientCard === "function" && c.linkedCardId) {
      syncLinkedClientCard(c, getBoard(c.boardId), col, {
        activityText: `Moved to ${col?.name}`,
      });
    }

    // Notify the client by email that their order moved to the next phase.
    if (typeof notifyClientOfCardPhaseChange === "function" && !c.linkedCardId) {
      notifyClientOfCardPhaseChange(c, getBoard(c.boardId), col);
    }
    showToast(`✓ Moved to ${col?.name}`);
    AppState.refresh();
  },

  colDragStart(e, colId) {
    e.dataTransfer.setData("text/colId", colId);
    e.dataTransfer.effectAllowed = "move";
  },
  colDrop(e, targetColId) {
    e.preventDefault();
    e.stopPropagation();
    const sourceColId = e.dataTransfer.getData("text/colId");
    const cardId = e.dataTransfer.getData("text/cardId");
    // If it's a card drop, defer to cardDrop
    if (cardId) { BoardView.cardDrop(e, targetColId); return; }
    if (!sourceColId || sourceColId === targetColId) return;
    const board = getBoard(Kanban.currentBoardId);
    if (!board) return;
    const src = board.columns.findIndex(c => c.id === sourceColId);
    const dst = board.columns.findIndex(c => c.id === targetColId);
    if (src < 0 || dst < 0) return;
    const [col] = board.columns.splice(src, 1);
    board.columns.splice(dst, 0, col);
    BoardView._persistColumnOrder(board);
    showToast(`✓ Moved column "${col.name}"`);
    AppState.refresh();
  },

  // Persist the current column order of a board (best-effort).
  _persistColumnOrder(board) {
    if (!isLiveMode() || !isUuid(board.id)) return;
    const order = board.columns.map((c, i) => ({ id: c.id, sortOrder: i })).filter(o => isUuid(o.id));
    API.boards.columns.reorder(board.id, order).catch(() => {});
  },

  // ---------- COLUMN MENU ----------
  async renameColumn(boardId, colId) {
    const col = getBoardColumn(boardId, colId);
    if (!col) return;
    const newName = prompt("Rename column:", col.name);
    if (newName && newName.trim()) {
      col.name = newName.trim();
      if (isLiveMode() && isUuid(colId)) {
        try { await API.boards.columns.update(boardId, colId, { name: col.name }); } catch (e) {}
      }
      showToast(`✓ Renamed to "${col.name}"`);
      AppState.refresh();
    }
  },
  async recolorColumn(boardId, colId) {
    const col = getBoardColumn(boardId, colId);
    if (!col) return;
    const idx = COLUMN_COLOR_PALETTE.indexOf(col.color);
    col.color = COLUMN_COLOR_PALETTE[(idx + 1) % COLUMN_COLOR_PALETTE.length];
    if (isLiveMode() && isUuid(colId)) {
      try { await API.boards.columns.update(boardId, colId, { color: col.color }); } catch (e) {}
    }
    AppState.refresh();
  },
  async setWipLimit(boardId, colId) {
    const col = getBoardColumn(boardId, colId);
    if (!col) return;
    const v = prompt("WIP limit (max cards in this column, leave blank for none):", col.wipLimit || "");
    if (v === null) return;
    col.wipLimit = v.trim() ? parseInt(v) : null;
    if (isLiveMode() && isUuid(colId)) {
      try { await API.boards.columns.update(boardId, colId, { wipLimit: col.wipLimit }); } catch (e) {}
    }
    AppState.refresh();
  },
  async deleteColumn(boardId, colId) {
    const board = getBoard(boardId);
    const col = getBoardColumn(boardId, colId);
    if (!board || !col) return;
    const cards = cardsInColumn(boardId, colId);
    if (cards.length > 0) {
      if (!confirm(`Column "${col.name}" has ${cards.length} card(s). Delete the column? Cards will be moved to "${board.columns[0].name}".`)) return;
      cards.forEach(c => c.status = board.columns[0].id);
    } else {
      if (!confirm(`Delete column "${col.name}"?`)) return;
    }
    board.columns = board.columns.filter(c => c.id !== colId);
    if (isLiveMode() && isUuid(colId)) {
      try { await API.boards.columns.delete(boardId, colId); } catch (e) { showToast("Deleted locally (" + e.message + ")"); }
    }
    showToast(`✓ Column deleted`);
    AppState.refresh();
  },
  async duplicateColumn(boardId, colId) {
    const board = getBoard(boardId);
    const col = getBoardColumn(boardId, colId);
    if (!board || !col) return;
    const idx = board.columns.findIndex(c => c.id === colId);
    if (isLiveMode() && isUuid(colId)) {
      try {
        const row = await API.boards.columns.duplicate(boardId, colId);
        board.columns.splice(idx + 1, 0, { id: row.id, name: row.name, color: row.color, wipLimit: row.wip_limit });
        showToast(`✓ Column duplicated`);
        AppState.refresh();
        return;
      } catch (e) { showToast("✗ " + e.message); return; }
    }
    const newCol = { ...col, id: col.id + "_copy_" + Date.now(), name: col.name + " (copy)" };
    board.columns.splice(idx + 1, 0, newCol);
    showToast(`✓ Column duplicated`);
    AppState.refresh();
  },
  moveColumn(boardId, colId, dir) {
    const board = getBoard(boardId);
    if (!board) return;
    const idx = board.columns.findIndex(c => c.id === colId);
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= board.columns.length) return;
    [board.columns[idx], board.columns[newIdx]] = [board.columns[newIdx], board.columns[idx]];
    BoardView._persistColumnOrder(board);
    AppState.refresh();
  },

  showColumnMenu(e, boardId, colId) {
    e.stopPropagation();
    const board = getBoard(boardId);
    const col = getBoardColumn(boardId, colId);
    if (!col) return;
    const idx = board.columns.findIndex(c => c.id === colId);
    const html = `
      <div class="modal-header">
        <div>
          <h2 class="modal-title">List actions: ${col.name}</h2>
          <div class="modal-subtitle">${cardsInColumn(boardId, colId).length} cards</div>
        </div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body">
        <div style="display:flex;flex-direction:column;gap:6px;">
          <button class="btn" onclick="BoardView.renameColumn('${boardId}','${colId}');closeModal();">✏️ Rename</button>
          <button class="btn" onclick="BoardView.recolorColumn('${boardId}','${colId}');closeModal();">🎨 Change color</button>
          <button class="btn" onclick="BoardView.setWipLimit('${boardId}','${colId}');closeModal();">⚙️ Set WIP limit ${col.wipLimit ? `(${col.wipLimit})` : ''}</button>
          <button class="btn" onclick="Forms.newCard('${colId}','${boardId}');closeModal();">+ Add a card</button>
          <button class="btn" onclick="BoardView.moveColumn('${boardId}','${colId}',-1);closeModal();" ${idx === 0 ? 'disabled' : ''}>← Move left</button>
          <button class="btn" onclick="BoardView.moveColumn('${boardId}','${colId}',1);closeModal();" ${idx === board.columns.length - 1 ? 'disabled' : ''}>→ Move right</button>
          <button class="btn" onclick="BoardView.duplicateColumn('${boardId}','${colId}');closeModal();">📋 Duplicate list</button>
          <button class="btn" onclick="BoardView.archiveColumnCards('${boardId}','${colId}');closeModal();">📥 Archive all cards</button>
          <button class="btn btn-danger" onclick="BoardView.deleteColumn('${boardId}','${colId}');closeModal();">🗑 Delete list</button>
        </div>
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
    document.getElementById("modalBackdrop").hidden = false;
  },

  archiveColumnCards(boardId, colId) {
    const cards = cardsInColumn(boardId, colId);
    cards.forEach(c => c.archived = true);
    showToast(`✓ ${cards.length} cards archived`);
    AppState.refresh();
  },

  showMembers() {
    Kanban.boardSubView = "members";
    AppState.refresh();
  },

  // Author labels appear in comments / activity — redact for client viewers
  _authorLabel(authorName) {
    if (!isClientView()) return authorName;
    // Strip a trailing "(Role)" suffix before matching, so both the
    // backend's "Name (Role)" comment-author format and a freshly-posted
    // local comment's plain "Name" resolve to the same redaction result.
    const baseName = (authorName || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
    const u = DATA.users.find(x => x.name === baseName);
    if (u) return u.code || "Aurum staff";
    // Otherwise it's a client contact (e.g. the client's own name) — show as-is
    return authorName;
  },

  // Redact employee names in arbitrary activity-log text strings (for client views)
  _redactNames(text) {
    if (!text || !isClientView()) return text;
    let result = text;
    DATA.users.forEach(u => {
      if (u.name && u.code) {
        const re = new RegExp("\\b" + u.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "g");
        result = result.replace(re, u.code);
      }
    });
    return result;
  },

  // Escape comment text, then highlight @Mentions as chips.
  _renderCommentText(text) {
    let safe = escapeHtml(text || "");
    safe = safe.replace(/@([A-Za-z][A-Za-z0-9]*)/g, '<span class="mention-chip">@$1</span>');
    return safe.replace(/\n/g, "<br>");
  },

  showAutomations() {
    const board = getBoard(Kanban.currentBoardId);
    const html = `
      <div class="modal-header">
        <div>
          <h2 class="modal-title">⚡ Automations — ${board.name}</h2>
          <div class="modal-subtitle">Rules that run automatically</div>
        </div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body">
        ${DATA.automations.map(a => `
          <div style="display:flex;gap:12px;padding:10px 0;border-bottom:1px solid var(--color-border);align-items:center;">
            <span style="color:${a.active ? 'var(--color-success)' : '#ccc'};font-size:14px;">●</span>
            <div style="flex:1;">
              <div style="font-weight:600;font-size:13px;">When: ${a.trigger}</div>
              <div style="color:var(--color-text-soft);font-size:12px;">${a.action}</div>
            </div>
            <label style="font-size:11px;"><input type="checkbox" ${a.active ? "checked" : ""}> Active</label>
          </div>
        `).join("")}
        <div style="margin-top:14px;display:flex;gap:8px;">
          <button class="btn btn-primary">+ New rule</button>
          <button class="btn">📋 Browse templates (Butler)</button>
        </div>
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
    document.getElementById("modalBackdrop").hidden = false;
  },

  // ---------- CARD DETAIL ----------
  openCardDetail(cardId, role) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const board = getBoard(c.boardId);
    const col = getBoardColumn(c.boardId, c.status);
    const client = clientById(c.clientId);
    const isOwner = role === "owner";
    const canEdit = BoardView.canEdit();
    const ro = canEdit ? "" : "disabled"; // disable inputs for read-only viewers

    // Owner cost
    let internal = null;
    if (isOwner && c.timelogs) {
      const totalCost = c.timelogs.reduce((s, t) => {
        const u = userById(t.user);
        return s + (u ? u.hourlyCost * t.hours : 0);
      }, 0);
      const materialEst = Math.round((c.budget || 0) * 0.38);
      const overhead = Math.round((c.budget || 0) * 0.08);
      const totalCardCost = totalCost + materialEst + overhead;
      const margin = (c.finalPrice || c.budget || 0) - totalCardCost;
      internal = { salary: totalCost, material: materialEst, overhead, total: totalCardCost, margin };
    }

    const assigneeAvatars = (c.assignees || []).map(uid => {
      const u = userById(uid);
      if (!u) return "";
      return `<div class="kcard-avatar" style="background:${userColorForView(uid)}" title="${userTooltip(uid)}">${userInitialsForView(uid)}</div>`;
    }).join("");
    const watcherAvatars = (c.watchers || []).map(uid => {
      if (typeof uid === "string" && uid.startsWith("client:")) {
        const cl = clientById(uid.slice(7));
        if (!cl) return "";
        const ini = (cl.contact || cl.name || "C").split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
        return `<div class="kcard-avatar" style="background:#c9a86c;width:24px;height:24px;font-size:10px;" title="Client watching: ${cl.name}">${ini}</div>`;
      }
      const u = userById(uid);
      if (!u) return "";
      return `<div class="kcard-avatar" style="background:${userColorForView(uid)};opacity:0.7;width:24px;height:24px;font-size:10px;" title="Watching: ${userTooltip(uid)}">${userInitialsForView(uid)}</div>`;
    }).join("");

    // Status dropdown — all columns on this board
    const statusOpts = board.columns.map(co => `<option value="${co.id}" ${co.id === c.status ? "selected" : ""}>${co.name}</option>`).join("");

    const html = `
      <div class="modal-header">
        <div style="flex:1;">
          <div style="display:flex;align-items:center;gap:10px;font-size:11px;color:var(--color-text-muted);">
            <span>${board.icon} ${board.name}</span>
            <span>›</span>
            <span style="color:${col?.color};font-weight:600;">${col?.name}</span>
            <span>·</span>
            <span>${c.id}</span>
            ${c.archived ? '<span class="status-pill status-hold">ARCHIVED</span>' : ''}
          </div>
          <h2 class="modal-title">${c.title}</h2>
          <div class="modal-subtitle">${clientLabel(c.clientId) || c.clientName || "Internal"} ${client ? `· ${client.tier}` : ""}</div>
        </div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body">
        <div class="modal-body-split">
          <div>
            <div class="detail-cover metal-${c.metal}" style="${c.coverImage ? `background-image:url('${c.coverImage}');background-size:cover;background-position:center;` : ''}position:relative;">
              ${c.coverImage ? '' : `<span>${c.icon}</span>`}
              ${canEdit ? `<div style="position:absolute;bottom:8px;right:8px;display:flex;gap:6px;">
                <button class="btn btn-sm" onclick="BoardView.changeCover('${c.id}')" style="background:rgba(255,255,255,0.9);">📷 ${c.coverImage ? 'Change' : 'Add'} photo</button>
                ${c.coverImage ? `<button class="btn btn-sm" onclick="BoardView.removeCover('${c.id}')" style="background:rgba(255,255,255,0.9);">✕</button>` : ''}
              </div>` : ""}
            </div>

            <div class="detail-section">
              <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
                <h4 style="margin:0;">Status</h4>
              </div>
              <select ${ro} onchange="BoardView.changeCardStatus('${c.id}',this.value)" style="padding:6px 10px;border-radius:6px;border:1px solid var(--color-border);font-weight:600;color:${col?.color};">
                ${statusOpts}
              </select>
            </div>

            <div class="detail-section" id="descSection_${c.id}">
              <h4>Description</h4>
              <div id="descView_${c.id}">
                <p style="margin:0;white-space:pre-wrap;">${c.description ? escapeHtml(c.description) : '<span style="color:var(--color-text-muted);">No description</span>'}</p>
                ${canEdit ? `<button class="btn btn-sm" style="margin-top:6px;" onclick="BoardView.editDescription('${c.id}')">✏️ Edit</button>` : ""}
              </div>
            </div>

            ${c.changeNotes ? `
              <div class="detail-section">
                <h4>Change Notes</h4>
                <div style="background:var(--color-danger-soft);padding:10px 12px;border-radius:8px;color:var(--color-danger);font-size:13px;">${c.changeNotes}</div>
              </div>` : ""}

            ${c.orderDetails ? `
              <div class="detail-section">
                <h4>💎 Order Details</h4>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;background:var(--color-surface-2);padding:14px;border-radius:10px;">
                  ${[
                    ["Sales Person / Affiliate", c.orderDetails.salesPerson],
                    ["Metal Type", c.orderDetails.metalType],
                    ["Metal Tone", c.orderDetails.metalTone],
                    ["Stone Type", c.orderDetails.stoneType],
                    ["Stone Clarity", c.orderDetails.stoneClarity],
                    ["Pendant Type", c.orderDetails.pendantType],
                    ["Pendant Height", c.orderDetails.pendantHeight],
                    ["Length", c.orderDetails.length],
                    ["Width", c.orderDetails.width],
                    ["Ring Size", c.orderDetails.ringSize],
                    ["Grill Type", c.orderDetails.grillType],
                  ].filter(([, v]) => v).map(([label, v]) => `
                    <div>
                      <div style="font-size:10px;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:0.4px;">${label}</div>
                      <div style="font-size:13px;font-weight:600;">${escapeHtml(String(v))}</div>
                    </div>
                  `).join("")}
                </div>
              </div>` : ""}

            ${BoardView.renderChecklists(c)}

            ${BoardView.renderAttachments(c)}

            ${c.timelogs && c.timelogs.length ? `
              <div class="detail-section">
                <h4>Time Log${isOwner ? " (salary cost visible)" : ""}</h4>
                ${c.timelogs.map(t => {
                  const u = userById(t.user);
                  const cost = isOwner && u ? `<span class="timelog-cost owner-only-inline">${inr(Math.round(u.hourlyCost * t.hours))}</span>` : "";
                  return `<div class="timelog-row">
                    <div><strong>${u?.name || ""}</strong> <span style="color:#999">· ${t.note}</span></div>
                    <div style="color:#888">${fmtDate(t.date)}</div>
                    <div>${t.hours}h ${t.billable ? "✓" : ""}</div>
                    <div>${cost}</div>
                  </div>`;
                }).join("")}
                <div style="margin-top:8px;font-size:12px;color:var(--color-text-soft);">
                  Total: <strong>${c.actualHrs || 0}h</strong> / ${c.estimateHrs}h estimated
                </div>
              </div>` : ""}

          </div>

          <div>
            <div class="detail-section">
              <h4>👤 Members</h4>
              <div style="display:flex;flex-wrap:wrap;gap:4px;">${assigneeAvatars || "<span style='color:var(--color-text-muted);font-size:12px;'>Unassigned</span>"}</div>
              ${canEdit ? `<button class="btn btn-sm" style="margin-top:6px;" onclick="BoardView.editMembers('${c.id}')">+ Add member</button>` : ""}
            </div>

            <div class="detail-section">
              <h4>👀 Watchers</h4>
              <div style="display:flex;flex-wrap:wrap;gap:4px;">${watcherAvatars || "<span style='color:var(--color-text-muted);font-size:12px;'>No watchers</span>"}</div>
              <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
                <button class="btn btn-sm" onclick="BoardView.toggleWatch('${c.id}')">${(c.watchers || []).includes((typeof Session !== "undefined" && Session.userId()) || "") ? "Stop watching" : "Watch this card"}</button>
                ${canEdit ? `<button class="btn btn-sm" onclick="BoardView.editWatchers('${c.id}')">+ Manage watchers</button>` : ""}
              </div>
            </div>

            <div class="detail-section">
              <h4>🏷 Labels</h4>
              <div style="display:flex;flex-wrap:wrap;gap:4px;">${(c.labels || []).map(l => `<span class="label-pill ${l.toLowerCase()}">${l}</span>`).join("") || "<span style='color:var(--color-text-muted);font-size:12px;'>No labels</span>"}</div>
              ${canEdit ? `<button class="btn btn-sm" style="margin-top:6px;" onclick="BoardView.editLabels('${c.id}')">+ Edit labels</button>` : ""}
            </div>

            <div class="detail-section">
              <h4>📅 Dates &amp; Priority</h4>
              <div class="detail-row"><span class="label">Created</span><span class="value">${fmtDate(c.createdAt) || "—"}</span></div>
              <div class="detail-row">
                <span class="label">Due date</span>
                <span class="value">
                  ${canEdit
                    ? `<input type="date" value="${c.dueDate || ""}" onchange="BoardView.saveDueDate('${c.id}', this.value)" style="padding:5px 8px;border:1px solid var(--color-border);border-radius:6px;font-size:13px;" />`
                    : (fmtDate(c.dueDate) || "—")}
                </span>
              </div>
              <div class="detail-row">
                <span class="label">Priority</span>
                <span class="value">
                  ${canEdit
                    ? `<select onchange="BoardView.savePriority('${c.id}', this.value)" style="padding:5px 8px;border:1px solid var(--color-border);border-radius:6px;font-size:13px;">
                        ${["low","medium","high","urgent"].map(p => `<option value="${p}" ${c.priority===p?"selected":""}>${p.toUpperCase()}</option>`).join("")}
                       </select>`
                    : `<span class="kcard-cover-prio prio-${c.priority}" style="position:static;">${c.priority.toUpperCase()}</span>`}
                </span>
              </div>
            </div>

            <div class="detail-section">
              <h4>💎 Jewelry Details</h4>
              <div class="detail-row">
                <span class="label">Metal</span>
                <span class="value">${canEdit
                  ? `<select onchange="BoardView.saveMetal('${c.id}', this.value)" style="padding:5px 8px;border:1px solid var(--color-border);border-radius:6px;font-size:13px;">
                      ${["yellow","white","rose","platinum","silver"].map(m => `<option value="${m}" ${c.metal===m?"selected":""}>${m.charAt(0).toUpperCase()+m.slice(1)} gold</option>`).join("")}
                     </select>`
                  : (c.metal || "—")}</span>
              </div>
              <div class="detail-row">
                <span class="label">Diamond</span>
                <span class="value">${canEdit
                  ? `<select onchange="BoardView.saveDiamond('${c.id}', this.value)" style="padding:5px 8px;border:1px solid var(--color-border);border-radius:6px;font-size:13px;">
                      ${["Natural","Lab-grown","Polki","Moissanite","None","—"].map(d => `<option ${c.diamondType===d?"selected":""}>${d}</option>`).join("")}
                     </select>`
                  : (c.diamondType || "—")}</span>
              </div>
              <div class="detail-row">
                <span class="label">Gemstone</span>
                <span class="value">${canEdit
                  ? `<input value="${escapeHtml(c.gemstone || "")}" onchange="BoardView.saveGemstone('${c.id}', this.value)" placeholder="e.g. Emerald" style="padding:5px 8px;border:1px solid var(--color-border);border-radius:6px;font-size:13px;width:130px;" />`
                  : (c.gemstone || "—")}</span>
              </div>
              <div class="detail-row">
                <span class="label">Size</span>
                <span class="value">${canEdit
                  ? `<input value="${escapeHtml(c.size || "")}" onchange="BoardView.saveSize('${c.id}', this.value)" placeholder="e.g. US 6.5" style="padding:5px 8px;border:1px solid var(--color-border);border-radius:6px;font-size:13px;width:130px;" />`
                  : (c.size || "—")}</span>
              </div>
              <div class="detail-row">
                <span class="label">Budget</span>
                <span class="value">${canEdit
                  ? `<input type="number" value="${c.budget || 0}" onchange="BoardView.saveBudget('${c.id}', this.value)" style="padding:5px 8px;border:1px solid var(--color-border);border-radius:6px;font-size:13px;width:130px;" />`
                  : inr(c.budget)}</span>
              </div>
              ${(role === "owner" || role === "sales") ? `
                <div class="detail-row sales-only">
                  <span class="label">Opportunity</span>
                  <span class="value">${canEdit
                    ? `<input type="number" min="0" max="100" value="${c.opportunity || 0}" onchange="BoardView.saveOpportunity('${c.id}', this.value)" style="padding:5px 8px;border:1px solid var(--color-border);border-radius:6px;font-size:13px;width:80px;" />%`
                    : (c.opportunity || 0) + "%"}</span>
                </div>` : ""}
            </div>

          </div>
        </div>

        <div class="detail-section" style="margin-top:14px;">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
            <div style="min-width:0;">
              <h4>💬 Comments (${(c.comments || []).length})</h4>
              <div class="comment-list" style="max-height:260px;overflow-y:auto;padding-right:4px;">
                ${(c.comments || []).map(cm => `
                  <div class="comment">
                    <span class="comment-author">${BoardView._authorLabel(cm.author)}</span>
                    <span class="comment-time">${cm.time}</span>
                    <div style="margin-top:4px;">${BoardView._renderCommentText(cm.text)}</div>
                    ${(cm.attachments || []).length ? `
                      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">
                        ${cm.attachments.map(a => a.type === "image"
                          ? `<img src="${a.dataUrl || a.url}" style="width:56px;height:56px;border-radius:6px;object-fit:cover;cursor:pointer;" onclick="BoardView.previewImage('${a.dataUrl || a.url}','${escapeHtml(a.name)}')" />`
                          : a.type === "voice"
                            ? `<span class="btn btn-sm" style="cursor:default;">🎤 ${escapeHtml(a.name)}</span>`
                            : `<a class="btn btn-sm" href="${a.dataUrl || a.url}" download="${escapeHtml(a.name)}">📎 ${escapeHtml(a.name)}</a>`
                        ).join("")}
                      </div>
                    ` : ""}
                  </div>`).join("")}
              </div>
              <div style="position:relative;">
                <textarea id="newComment_${c.id}" placeholder="Write a comment..."
                  oninput="BoardView.onMentionInput(event,'${c.id}')"
                  onkeydown="BoardView.onMentionKeydown(event,'${c.id}')"
                  style="width:100%;margin-top:8px;padding:6px 8px;border-radius:6px;border:1px solid var(--color-border);min-height:32px;max-height:32px;font-size:12.5px;resize:vertical;"></textarea>
                <div id="mentionMenu_${c.id}" class="mention-menu" style="display:none;"></div>
              </div>
              <div style="display:flex;align-items:center;gap:8px;margin-top:4px;flex-wrap:wrap;">
                <label class="btn btn-sm" style="cursor:pointer;padding:3px 8px;font-size:11.5px;">
                  📎 Attach files
                  <input type="file" multiple style="display:none;" onchange="BoardView.stageCommentFiles('${c.id}', this)" />
                </label>
                <div id="commentFileChips_${c.id}" style="display:flex;gap:6px;flex-wrap:wrap;"></div>
              </div>
              <button class="btn btn-sm btn-primary" style="margin-top:4px;padding:3px 10px;font-size:11.5px;" onclick="BoardView.addComment('${c.id}')">Post comment</button>
            </div>

            <div style="min-width:0;">
              <h4>📜 Activity</h4>
              <div class="timeline" style="max-height:260px;overflow-y:auto;padding-right:4px;">
                ${(c.activity || []).map(a => `
                  <div class="timeline-item">
                    <div class="timeline-dot"></div>
                    <div><div>${BoardView._redactNames(a.text)}</div><div class="timeline-meta">${a.time}</div></div>
                  </div>`).join("")}
              </div>
            </div>
          </div>
        </div>

        <div class="detail-section" style="margin-top:14px;">
          <h4>⚙️ Actions</h4>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${(() => {
              const cardBoard = getBoard(c.boardId);
              const isClientOrder = !!cardBoard?.clientId;
              const canAccept = (role === "owner" || role === "sales");
              if (isClientOrder && !c.accepted && canAccept) {
                return `<button class="btn btn-primary" onclick="BoardView.acceptOrder('${c.id}')">✅ Accept Order → Designer Board</button>`;
              }
              return "";
            })()}
            <button class="btn" onclick="BoardView.addChecklist('${c.id}')">✓ Add checklist</button>
            <button class="btn" onclick="BoardView.addAttachment('${c.id}')">📎 Add attachment</button>
            <button class="btn" onclick="BoardView.moveCard('${c.id}')">→ Move card</button>
            <button class="btn" onclick="BoardView.copyCard('${c.id}')">📋 Copy card</button>
            <button class="btn" onclick="BoardView.shareCard('${c.id}')">🔗 Share link</button>
            <button class="btn" onclick="BoardView.cardPDF('${c.id}')">📤 Export PDF</button>
            <button class="btn" onclick="BoardView.moveCardUp('${c.id}')">⬆ Move Card Up</button>
            <button class="btn" onclick="BoardView.moveCardDown('${c.id}')">⬇ Move Card Down</button>
            ${(() => {
              const cardBoard = getBoard(c.boardId);
              const isClientSubUser = !!(cardBoard?.clientId && typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser());
              if (isClientSubUser && !Session.hasClientPerm("archive")) return "";
              return c.archived
                ? `<button class="btn" onclick="BoardView.unarchive('${c.id}')">↩️ Unarchive</button>`
                : `<button class="btn" onclick="BoardView.archiveCard('${c.id}')">📥 Archive</button>`;
            })()}
          </div>
        </div>
      </div>
    `;

    document.getElementById("modal").innerHTML = html;
    document.getElementById("modalBackdrop").hidden = false;
  },

  renderChecklists(c) {
    if (!c.checklists || c.checklists.length === 0) return "";
    return `
      ${c.checklists.map(ck => {
        const done = ck.items.filter(i => i.done).length;
        const total = ck.items.length;
        const pct = total > 0 ? Math.round(done/total*100) : 0;
        return `
          <div class="detail-section">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <h4>✓ ${ck.name}</h4>
              <span style="font-size:12px;color:var(--color-text-soft);">${done}/${total}</span>
            </div>
            <div class="progress" style="margin-bottom:8px;"><div class="progress-bar ${pct === 100 ? 'success' : ''}" style="width:${pct}%"></div></div>
            ${ck.items.map((it, idx) => `
              <div style="display:flex;gap:8px;padding:4px 0;font-size:13px;">
                <input type="checkbox" ${it.done ? 'checked' : ''} onchange="BoardView.toggleChecklistItem('${c.id}','${ck.id}',${idx})">
                <span style="${it.done ? 'text-decoration:line-through;color:var(--color-text-muted);' : ''}">${it.text}</span>
              </div>
            `).join("")}
            <button class="btn btn-sm" style="margin-top:6px;" onclick="BoardView.addChecklistItem('${c.id}','${ck.id}')">+ Add item</button>
          </div>
        `;
      }).join("")}
    `;
  },

  renderAttachments(c) {
    const attachments = [...(c.attachments || [])];
    const hasInlineVoice = !!c.voiceNote && !attachments.some(a => a.type === "voice");
    if (hasInlineVoice) {
      attachments.unshift({
        name: "Voice instructions",
        type: "voice",
        size: "0:48",
        dataUrl: c.voiceNote,
      });
    }
    const voiceOffset = hasInlineVoice ? 1 : 0;
    return `
      <div class="detail-section">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h4>📎 Attachments (${attachments.length})</h4>
          ${BoardView.canEdit() ? `<button class="btn btn-sm" onclick="BoardView.addAttachment('${c.id}')">+ Add</button>` : ""}
        </div>
        ${attachments.length === 0 ? '<div style="font-size:12px;color:var(--color-text-muted);">No attachments yet.</div>' : attachments.map((a, i) => {
          const url = a.dataUrl || a.url || a.fileUrl || null;
          const isImage = a.type === "image" && url;
          const isCover = isImage && c.coverImage && url === c.coverImage;
          return `
          <div class="att-row">
            <div class="att-row-main">
              ${isImage
                ? `<img src="${url}" style="width:40px;height:40px;border-radius:6px;object-fit:cover;cursor:pointer;flex-shrink:0;" onclick="BoardView.previewImage('${url}','${escapeHtml(a.name)}')" />`
                : `<span style="font-size:18px;flex-shrink:0;">${a.type === "voice" ? "🎤" : a.type === "image" ? "🖼" : a.type === "pdf" ? "📄" : "📎"}</span>`}
              <div style="flex:1;min-width:0;">
                <div style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(a.name)}</div>
                <div style="font-size:11px;color:var(--color-text-muted);">${a.size || ""}</div>
              </div>
            </div>
            <div class="att-row-actions">
              ${a.type === "voice"
                ? `<button class="btn btn-sm" onclick="BoardView.playVoice('${c.id}', ${i})">▶ Play</button>`
                : isImage
                  ? `<button class="btn btn-sm" onclick="BoardView.previewImage('${url}','${escapeHtml(a.name)}')">👁 View</button>`
                  : url
                    ? `<a class="btn btn-sm" href="${url}" download="${escapeHtml(a.name)}">⬇</a>`
                    : `<button class="btn btn-sm" onclick="showToast('${a.type === "voice" ? "Demo voice note — record/upload a real audio file to play it" : "Demo file — no binary attached"}')">${a.type === "voice" ? "▶" : "⬇"}</button>`}
              ${isImage ? `<button class="btn btn-sm" onclick="BoardView.replaceAttachment('${c.id}',${i - voiceOffset})">🔁 Replace</button>` : ""}
              ${url ? `<button class="btn btn-sm" onclick="event.stopPropagation(); BoardView.toggleAttachmentMenu('${c.id}', ${i})" title="More">⋮</button>` : ""}
            </div>
            ${url ? `
              <div id="attMenu_${c.id}_${i}" class="attachment-menu" hidden style="
                position:absolute; top:36px; right:8px; z-index:20;
                background:#fff; border-radius:10px; box-shadow:0 8px 24px rgba(15,23,42,0.18);
                min-width:170px; padding:6px; border:1px solid var(--color-border,#eef2f7);
              ">
                ${isCover ? `<button class="attachment-menu-item" onclick="BoardView.removeCardCoverOnly('${c.id}')">🚫 Remove card cover</button>` : ""}
                <a class="attachment-menu-item" href="${url}" download="${escapeHtml(a.name)}">⬇ Download</a>
                <button class="attachment-menu-item" onclick="BoardView.shareAttachment('${url}','${escapeHtml(a.name)}')">📤 Share file</button>
                <button class="attachment-menu-item" onclick="BoardView.shareAttachmentLink('${url}')">🔗 Share link</button>
                <button class="attachment-menu-item" onclick="BoardView.commentOnAttachment('${c.id}','${escapeHtml(a.name)}')">💬 Add comment</button>
                <button class="attachment-menu-item attachment-menu-item-danger" onclick="BoardView.deleteAttachment('${c.id}', ${i - voiceOffset})">🗑 Delete</button>
              </div>
            ` : ""}
          </div>
        `; }).join("")}
      </div>
    `;
  },

  // ---- Attachment menu + lightbox (reuse existing attachment data, no new upload/storage system) ----

  toggleAttachmentMenu(cardId, idx) {
    document.querySelectorAll(".attachment-menu").forEach(el => {
      if (el.id !== `attMenu_${cardId}_${idx}`) el.hidden = true;
    });
    const menu = document.getElementById(`attMenu_${cardId}_${idx}`);
    if (menu) menu.hidden = !menu.hidden;
  },

  // Simple full-screen lightbox — view without forcing a download, close, reopen freely.
  previewImage(url, name) {
    let overlay = document.getElementById("imgLightbox");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "imgLightbox";
      overlay.className = "img-lightbox";
      overlay.onclick = (e) => { if (e.target === overlay) BoardView.closeImagePreview(); };
      document.body.appendChild(overlay);
    }
    overlay.innerHTML = `
      <button class="img-lightbox-close" onclick="BoardView.closeImagePreview()">✕</button>
      <img src="${url}" alt="${escapeHtml(name || "")}" />
    `;
    overlay.hidden = false;
  },
  closeImagePreview() {
    const overlay = document.getElementById("imgLightbox");
    if (overlay) overlay.hidden = true;
  },

  // "Remove card cover" — detach this image from being the cover WITHOUT
  // deleting the attachment itself, per the exact 6-option menu spec.
  removeCardCoverOnly(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    c.coverImage = null;
    if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
    showToast("✓ Removed as card cover — attachment kept");
    BoardView.openCardDetail(cardId, AppState.role);
  },

  async shareAttachment(url, name) {
    try {
      if (navigator.share) {
        await navigator.share({ title: name, url });
        return;
      }
    } catch (e) { /* user cancelled or unsupported — fall through to link copy */ }
    BoardView.shareAttachmentLink(url);
  },

  async shareAttachmentLink(url) {
    try {
      await navigator.clipboard.writeText(url);
      showToast("🔗 Link copied to clipboard");
    } catch (e) {
      showToast("Could not copy link — " + e.message);
    }
  },

  // Focus the existing comment box (reuses the existing comment system —
  // does not create a second one) with a reference to this attachment.
  commentOnAttachment(cardId, name) {
    document.querySelectorAll(".attachment-menu").forEach(el => el.hidden = true);
    const box = document.getElementById(`newComment_${cardId}`);
    if (!box) return;
    if (!box.value.trim()) box.value = `Regarding ${name}: `;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
    box.scrollIntoView({ behavior: "smooth", block: "center" });
  },

  deleteAttachment(cardId, idx) {
    if (!confirm("Delete this attachment? This cannot be undone.")) return;
    BoardView.removeAttachment(cardId, idx);
  },

  removeAttachment(cardId, idx) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c || !c.attachments) return;
    c.attachments.splice(idx, 1);
    if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
    showToast("✓ Attachment removed");
    BoardView.openCardDetail(cardId, AppState.role);
  },

  // Swap an existing image attachment for a new file, keeping its position.
  replaceAttachment(cardId, idx) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c || !c.attachments || !c.attachments[idx]) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files[0];
      if (!file) return;
      const sizeStr = file.size > 1048576 ? (file.size/1048576).toFixed(1) + " MB" : Math.round(file.size/1024) + " KB";
      const reader = new FileReader();
      reader.onload = () => {
        c.attachments[idx] = { name: file.name, type: "image", size: sizeStr, dataUrl: reader.result };
        if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
        showToast(`✓ Image replaced`);
        BoardView.openCardDetail(cardId, AppState.role);
      };
      reader.readAsDataURL(file);
    };
    input.click();
  },

  // Play an attached audio file (voice note)
  async playVoice(cardId, idx) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) { showToast("No audio file attached"); return; }
    // Must mirror renderAttachments()'s list exactly: it inserts a synthetic
    // "Voice instructions" entry at the front when there's a c.voiceNote but
    // no real type:"voice" attachment yet — the index passed to Play refers
    // to a position in THAT combined list, not raw c.attachments.
    const attachments = [...(c.attachments || [])];
    const hasInlineVoice = !!c.voiceNote && !attachments.some(a => a.type === "voice");
    if (hasInlineVoice) {
      attachments.unshift({ name: "Voice instructions", type: "voice", size: "0:48", dataUrl: c.voiceNote });
    }
    const attachment = attachments[idx];
    const voiceUrl = attachment?.dataUrl || attachment?.url || attachment?.fileUrl || null;
    const name = attachment?.name || "Voice note";
    if (!voiceUrl) { showToast("No audio file attached"); return; }
    if (BoardView._audio) { BoardView._audio.pause(); BoardView._audio = null; showToast("⏹ Stopped"); return; }

    // Relative paths (e.g. "/uploads/xyz.webm") resolve against the frontend's
    // own origin otherwise, not the backend that actually serves the file.
    const isAbsolute = /^(https?:|data:|blob:)/i.test(voiceUrl);
    const resolvedUrl = isAbsolute
      ? voiceUrl
      : (typeof API_BASE !== "undefined" ? API_BASE : "") + (voiceUrl.startsWith("/") ? voiceUrl : "/" + voiceUrl);

    // Try playing the URL directly first (works for local data URLs and for
    // public/pre-signed storage URLs, which often reject an extra
    // Authorization header). Only fall back to an authenticated fetch+blob
    // if direct playback actually fails (i.e. the file is private).
    try {
      BoardView._audio = new Audio(resolvedUrl);
      BoardView._audio.onended = () => { BoardView._audio = null; };
      await BoardView._audio.play();
      showToast("▶ Playing " + name);
      return;
    } catch (directErr) {
      BoardView._audio = null;
      console.warn("[playVoice] direct playback failed, trying authenticated fetch", directErr);
    }

    try {
      let playUrl = resolvedUrl;
      if (/^https?:\/\//i.test(resolvedUrl) && typeof getToken === "function") {
        const token = getToken();
        const res = await fetch(resolvedUrl, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        playUrl = URL.createObjectURL(blob);
      }
      BoardView._audio = new Audio(playUrl);
      BoardView._audio.onended = () => { BoardView._audio = null; };
      await BoardView._audio.play();
      showToast("▶ Playing " + name);
    } catch (e) {
      BoardView._audio = null;
      console.error("[playVoice] could not play audio", e);
      showToast("Could not play audio");
    }
  },
  _audio: null,

  // Printable card summary ("Export PDF")
  cardPDF(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const board = getBoard(c.boardId);
    const col = getBoardColumn(c.boardId, c.status);
    Exporter.print(c.id, `
      <h1>${escapeHtml(c.title)} <span class="pill">${col?.name || ""}</span></h1>
      <div class="muted">${c.id} · ${board?.name || ""} · ${clientLabel(c.clientId) || c.clientName || "Internal"}</div>
      <h2>Details</h2>
      <table>
        <tr><th>Priority</th><td>${c.priority}</td></tr>
        <tr><th>Due date</th><td>${fmtDate(c.dueDate) || "—"}</td></tr>
        <tr><th>Metal</th><td>${c.metal || "—"}</td></tr>
        <tr><th>Diamond</th><td>${c.diamondType || "—"}</td></tr>
        <tr><th>Gemstone</th><td>${c.gemstone || "—"}</td></tr>
        <tr><th>Size</th><td>${c.size || "—"}</td></tr>
        <tr><th>Budget</th><td>${inr(c.budget)}</td></tr>
        <tr><th>Estimate</th><td>${c.estimateHrs || 0}h</td></tr>
      </table>
      ${c.description ? `<h2>Description</h2><div>${escapeHtml(c.description).replace(/\n/g,"<br>")}</div>` : ""}
      ${(c.checklists||[]).length ? `<h2>Checklists</h2>${c.checklists.map(ck =>
        `<strong>${escapeHtml(ck.name)}</strong><table>${ck.items.map(it => `<tr><td>${it.done ? "☑" : "☐"} ${escapeHtml(it.text)}</td></tr>`).join("")}</table>`).join("")}` : ""}
      ${(c.activity||[]).length ? `<h2>Recent activity</h2><table>${c.activity.slice(0,10).map(a => `<tr><td>${escapeHtml(a.text)}</td><td class="right muted">${a.time}</td></tr>`).join("")}</table>` : ""}
    `);
  },

  // ---------- Card actions ----------
  async changeCardStatus(cardId, newStatus) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    c.status = newStatus;
    const col = getBoardColumn(c.boardId, newStatus);
    c.activity = c.activity || [];
    c.activity.unshift({ time: "just now", text: `Status changed to ${col?.name}` });
    if (isLiveMode() && c.dbId && isUuid(newStatus)) {
      try { await API.cards.move(c.dbId, { columnId: newStatus }); }
      catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    if (typeof syncLinkedClientCard === "function" && c.linkedCardId) {
      syncLinkedClientCard(c, getBoard(c.boardId), col, {
        activityText: `Status changed to ${col?.name}`,
      });
    }
    // Notify the client by email that their order moved to the next phase.
    if (typeof notifyClientOfCardPhaseChange === "function" && !c.linkedCardId) {
      notifyClientOfCardPhaseChange(c, getBoard(c.boardId), col);
    }
    showToast(`✓ Moved to ${col?.name}`);
    BoardView.openCardDetail(cardId, AppState.role);
  },
  // ---------- Edit permission + central persist/activity ----------
  canEdit() {
    if (typeof Session === "undefined") return true;     // prototype mode
    return Session.can("edit_cards");
  },

  // Apply a field edit: update locally, log activity, persist to Supabase, re-render.
  async applyEdit(cardId, localPatch, apiPatch, activityText) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    if (!BoardView.canEdit()) { showToast("🔒 You don't have permission to edit"); return; }
    Object.assign(c, localPatch);
    c.activity = c.activity || [];
    c.activity.unshift({ time: "just now", text: activityText });
    if (window.__AURUM_LIVE__ && window.API && c.dbId && apiPatch) {
      try { await API.cards.update(c.dbId, { ...apiPatch, _activity: activityText }); }
      catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    showToast("✓ " + activityText);
    BoardView.openCardDetail(cardId, AppState.role);
  },

  // Field-level savers (called from inline inputs)
  saveDueDate(cardId, val) {
    BoardView.applyEdit(cardId, { dueDate: val || null }, { due_date: val || null }, val ? "Due date set to " + fmtDate(val) : "Due date cleared");
  },
  savePriority(cardId, val) {
    BoardView.applyEdit(cardId, { priority: val }, { priority: val }, "Priority set to " + val.toUpperCase());
  },
  saveMetal(cardId, val) {
    BoardView.applyEdit(cardId, { metal: val }, { metal: val }, "Metal set to " + val);
  },
  saveDiamond(cardId, val) {
    BoardView.applyEdit(cardId, { diamondType: val }, { diamond_type: val }, "Diamond set to " + val);
  },
  saveGemstone(cardId, val) {
    BoardView.applyEdit(cardId, { gemstone: val }, { gemstone: val }, "Gemstone set to " + (val || "None"));
  },
  saveSize(cardId, val) {
    BoardView.applyEdit(cardId, { size: val }, { size: val }, "Size set to " + (val || "—"));
  },
  saveBudget(cardId, val) {
    const n = parseFloat(val) || 0;
    BoardView.applyEdit(cardId, { budget: n }, { budget: n }, "Budget set to " + inr(n));
  },
  saveOpportunity(cardId, val) {
    const n = Math.max(0, Math.min(100, parseInt(val) || 0));
    BoardView.applyEdit(cardId, { opportunity: n }, { opportunity_pct: n }, "Opportunity set to " + n + "%");
  },

  _pendingCommentFiles: {},

  stageCommentFiles(cardId, input) {
    const files = Array.from(input.files || []);
    if (!files.length) return;
    BoardView._pendingCommentFiles[cardId] = BoardView._pendingCommentFiles[cardId] || [];
    let remaining = files.length;
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        BoardView._pendingCommentFiles[cardId].push({
          name: file.name, file, dataUrl: reader.result,
          type: file.type.startsWith("image/") ? "image" : file.type.startsWith("audio/") ? "voice" : "file",
        });
        if (--remaining === 0) BoardView._renderCommentFileChips(cardId);
      };
      reader.readAsDataURL(file);
    });
    input.value = "";
  },

  _renderCommentFileChips(cardId) {
    const box = document.getElementById(`commentFileChips_${cardId}`);
    if (!box) return;
    const files = BoardView._pendingCommentFiles[cardId] || [];
    box.innerHTML = files.map((f, i) => `
      <span class="btn btn-sm" style="display:flex;align-items:center;gap:4px;">
        ${f.type === "image" ? "🖼" : f.type === "voice" ? "🎤" : "📎"} ${escapeHtml(f.name)}
        <span style="cursor:pointer;font-weight:700;" onclick="BoardView.unstageCommentFile('${cardId}', ${i})">✕</span>
      </span>
    `).join("");
  },

  unstageCommentFile(cardId, idx) {
    (BoardView._pendingCommentFiles[cardId] || []).splice(idx, 1);
    BoardView._renderCommentFileChips(cardId);
  },

  async addComment(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    const ta = document.getElementById("newComment_" + cardId);
    const pendingFiles = BoardView._pendingCommentFiles[cardId] || [];
    if (!c || !ta || (!ta.value.trim() && !pendingFiles.length)) return;
    // Match the backend's "Name (Role)" comment-author format so a
    // freshly-posted comment looks identical to how it renders after the
    // next refresh — client-authored comments stay as the literal
    // "Client", matching the backend's own author_kind logic.
    const authorName = AppState.role === "client"
      ? "Client"
      : (() => {
          const disp = (typeof Session !== "undefined" && Session.display) ? Session.display() : null;
          if (disp && disp.name) return disp.roleLabel ? `${disp.name} (${disp.roleLabel})` : disp.name;
          const fallback = DEFAULT_USERS[AppState.role];
          return fallback ? fallback.name : "You";
        })();
    const text = ta.value.trim();
    c.comments = c.comments || [];
    const comment = { author: authorName, time: "just now", text, attachments: [] };

    if (pendingFiles.length) {
      for (const f of pendingFiles) {
        const att = { name: f.name, type: f.type, dataUrl: f.dataUrl };
        comment.attachments.push(att);
        if (window.__AURUM_LIVE__ && window.API?.files?.upload && c.dbId) {
          try {
            const uploaded = await API.files.upload({ file: f.file, ownerType: "comment", ownerId: c.dbId, visibility: "private" });
            // Once the real file is uploaded, prefer its backend URL —
            // this is what actually gets cached to localStorage (see
            // persistClientCardMedia), not the base64 preview, so comment
            // photos don't silently vanish once storage fills up.
            att.url = uploaded.url || null;
            att.fileId = uploaded.id || null;
          } catch (e) { /* keep the local base64 preview for this session even if the upload fails */ }
        }
      }
      BoardView._pendingCommentFiles[cardId] = [];
    }

    c.comments.unshift(comment);
    c.activity = c.activity || [];
    const preview = text.length > 80 ? text.slice(0, 80) + "…" : text;
    c.activity.unshift({ time: "just now", text: preview ? `${authorName} commented: "${preview}"` : `${authorName} commented` });
    // Comment attachments only survive on this browser today (the backend's
    // addComment endpoint doesn't accept attachment metadata) — persist via
    // the same localStorage mechanism already used for card media so it's
    // at least available after a refresh on this device.
    if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
    if (window.__AURUM_LIVE__ && window.API && c.dbId) {
      try { await API.cards.addComment(c.dbId, text); } catch (e) { /* keep local */ }
    }
    showToast("✓ Comment posted");
    BoardView.openCardDetail(cardId, AppState.role);
  },
  async toggleChecklistItem(cardId, ckId, idx) {
    const c = DATA.cards.find(x => x.id === cardId);
    const ck = c?.checklists?.find(k => k.id === ckId);
    if (!ck) return;
    const item = ck.items[idx];
    item.done = !item.done;
    if (isLiveMode() && c.dbId && isUuid(ckId) && isUuid(item.id)) {
      try { await API.cards.checklists.updateItem(c.dbId, ckId, item.id, { done: item.done }); } catch (e) {}
    }
    BoardView.openCardDetail(cardId, AppState.role);
  },
  async addChecklist(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const name = prompt("Checklist name:", "Sub-tasks");
    if (!name) return;
    c.checklists = c.checklists || [];
    if (isLiveMode() && c.dbId) {
      try {
        const row = await API.cards.checklists.add(c.dbId, name);
        c.checklists.push({ id: row.id, name: row.name, items: [] });
        BoardView.openCardDetail(cardId, AppState.role);
        return;
      } catch (e) { showToast("✗ " + e.message); return; }
    }
    c.checklists.push({ id: "ck" + Date.now(), name, items: [] });
    BoardView.openCardDetail(cardId, AppState.role);
  },
  async addChecklistItem(cardId, ckId) {
    const c = DATA.cards.find(x => x.id === cardId);
    const ck = c?.checklists?.find(k => k.id === ckId);
    if (!ck) return;
    const text = prompt("New item:");
    if (!text) return;
    if (isLiveMode() && c.dbId && isUuid(ckId)) {
      try {
        const row = await API.cards.checklists.addItem(c.dbId, ckId, text);
        ck.items.push({ id: row.id, text: row.text, done: false });
        BoardView.openCardDetail(cardId, AppState.role);
        return;
      } catch (e) { showToast("✗ " + e.message); return; }
    }
    ck.items.push({ text, done: false });
    BoardView.openCardDetail(cardId, AppState.role);
  },
  // ---- Description inline editor ----
  editDescription(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const wrap = document.getElementById("descView_" + cardId);
    if (!wrap) return;
    wrap.innerHTML = `
      <textarea id="descEdit_${cardId}" style="width:100%;padding:10px;border-radius:8px;border:1px solid var(--color-border);min-height:90px;">${escapeHtml(c.description || "")}</textarea>
      <div style="display:flex;gap:6px;margin-top:6px;">
        <button class="btn btn-sm btn-primary" onclick="BoardView.saveDescription('${cardId}')">Save</button>
        <button class="btn btn-sm" onclick="BoardView.openCardDetail('${cardId}','${AppState.role}')">Cancel</button>
      </div>`;
    const ta = document.getElementById("descEdit_" + cardId);
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  },
  async saveDescription(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    const ta = document.getElementById("descEdit_" + cardId);
    if (!c || !ta) return;
    c.description = ta.value.trim();
    if (window.__AURUM_LIVE__ && window.API && c.dbId) {
      try { await API.cards.update(c.dbId, { description: c.description }); } catch (e) { showToast("Saved locally (API: " + e.message + ")"); }
    }
    showToast("✓ Description updated");
    BoardView.openCardDetail(cardId, AppState.role);
  },

  // ---- Cover photo ----
  changeCover(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) { showToast("Image too large (max 5 MB)"); return; }

      // Upload to the real backend so this survives a refresh for ALL
      // roles/devices — matching the same working pattern already used by
      // addAttachment() and the client's initial submission (forms.js).
      // Previously this only set a local data URL, which is why a cover
      // photo added/changed here (as opposed to at initial submission)
      // disappeared after refresh.
      if (window.__AURUM_LIVE__ && window.API && c.dbId) {
        try {
          const uploaded = await API.files.upload({ file, ownerType: "card", ownerId: c.dbId, visibility: "private" });
          c.coverImage = uploaded.url;
          if (uploaded?.id) {
            await API.cards.update(c.dbId, { cover_file_id: uploaded.id });
          } else {
            console.warn("[changeCover] cover photo saved but has no file id (metadata insert may have failed) — skipping cover_file_id link so an existing cover isn't wiped", uploaded);
          }
          if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
          showToast("✓ Cover photo set");
          BoardView.openCardDetail(cardId, AppState.role);
          return;
        } catch (e) {
          showToast("Upload failed, kept locally: " + e.message);
          // fall through to local-preview fallback below
        }
      }

      const reader = new FileReader();
      reader.onload = () => {
        c.coverImage = reader.result; // local-only fallback (demo mode / upload failure)
        if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
        showToast("✓ Cover photo set");
        BoardView.openCardDetail(cardId, AppState.role);
      };
      reader.readAsDataURL(file);
    };
    input.click();
  },
  removeCover(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    c.coverImage = null;
    if (window.__AURUM_LIVE__ && window.API && c.dbId) {
      API.cards.update(c.dbId, { cover_file_id: null }).catch(() => {});
    }
    if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
    showToast("✓ Cover photo removed");
    BoardView.openCardDetail(cardId, AppState.role);
  },

  // ---- Attachments (real file picker) ----
  addAttachment(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true; // allow selecting several photos/files at once
    input.onchange = async () => {
      const files = Array.from(input.files || []);
      if (!files.length) return;
      c.attachments = c.attachments || [];

      for (const file of files) {
        const type = file.type.startsWith("image/") ? "image"
                   : file.type === "application/pdf" ? "pdf"
                   : file.type.startsWith("audio/") ? "voice" : "file";
        const sizeStr = file.size > 1048576 ? (file.size/1048576).toFixed(1) + " MB" : Math.round(file.size/1024) + " KB";

        // When connected to the live backend, upload the real file to
        // storage so it survives a refresh from any device/browser, not
        // just this one's localStorage. Falls back to the local data-URL
        // preview (unchanged prior behavior) if not live or on failure.
        let uploaded = null;
        if (window.__AURUM_LIVE__ && window.API && c.dbId) {
          try {
            uploaded = await API.files.upload({ file, ownerType: "card", ownerId: c.dbId, visibility: "private" });
          } catch (e) {
            console.warn("[addAttachment] backend upload failed, falling back to local preview", e);
          }
        }

        if (uploaded) {
          c.attachments.push({ name: file.name, type, size: sizeStr, url: uploaded.url, fileId: uploaded.id });
        } else {
          await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => {
              c.attachments.push({ name: file.name, type, size: sizeStr, dataUrl: reader.result });
              resolve();
            };
            reader.readAsDataURL(file);
          });
        }
      }

      if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
      showToast(files.length > 1 ? `✓ ${files.length} files attached` : `✓ ${files[0].name} attached`);
      BoardView.openCardDetail(cardId, AppState.role);
    };
    input.click();
  },
  async toggleWatch(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const role = AppState.role;
    const uid = (typeof Session !== "undefined" && Session.userId()) || null;
    if (!uid) return;
    c.watchers = c.watchers || [];
    const adding = !c.watchers.includes(uid);
    if (adding) c.watchers.push(uid);
    else c.watchers = c.watchers.filter(w => w !== uid);
    if (window.__AURUM_LIVE__ && window.API && c.dbId) {
      try { adding ? await API.cards.watch(c.dbId) : await API.cards.unwatch(c.dbId); } catch (e) {}
    }
    showToast(adding ? "👀 Watching this card" : "Stopped watching");
    BoardView.openCardDetail(cardId, role);
  },
  // Candidate members for assignment = all active internal users (not clients).
  _assignableUsers() {
    return (DATA.users || []).filter(u => (u.roleId || u.role) !== "client");
  },

  editMembers(cardId, search = "") {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    let users = BoardView._assignableUsers();
    if (search) {
      const q = search.toLowerCase();
      users = users.filter(u => (u.name || "").toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q) || (u.roleId || u.role || "").toLowerCase().includes(q));
    }
    const html = `
      <div class="modal-header">
        <div><h2 class="modal-title">Assign Members</h2><div class="modal-subtitle">${c.title}</div></div>
        <button class="modal-close" onclick="BoardView.openCardDetail('${cardId}','${AppState.role}')">×</button>
      </div>
      <div class="modal-body">
        <input id="memberSearch_${cardId}" placeholder="Search people…" value="${escapeHtml(search)}"
          oninput="BoardView.editMembers('${cardId}', this.value)"
          style="width:100%;padding:9px 11px;border:1px solid var(--color-border);border-radius:8px;margin-bottom:12px;" autofocus />
        ${users.length === 0 ? '<div class="empty">No people match.</div>' : users.map(u => {
          const assigned = (c.assignees || []).includes(u.id);
          return `
            <div style="display:flex;gap:10px;padding:8px 0;align-items:center;border-bottom:1px solid var(--color-border);">
              <div class="kcard-avatar" style="background:${u.color};border:none;">${u.initials || (u.name||'?').slice(0,2).toUpperCase()}</div>
              <div style="flex:1;">${u.name}<div style="font-size:11px;color:var(--color-text-muted);">${roleLabelFor(u.roleId || u.role)}${u.code ? ' · ' + u.code : ''}</div></div>
              <button class="btn btn-sm ${assigned ? 'btn-primary' : ''}" onclick="BoardView.toggleAssignee('${cardId}','${u.id}')">${assigned ? "✓ Assigned" : "Assign"}</button>
            </div>`;
        }).join("")}
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
    // Keep focus + caret in the search box across re-renders
    const inp = document.getElementById("memberSearch_" + cardId);
    if (inp && search) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  },

  // ---------- Watcher picker (staff + the client) ----------
  editWatchers(cardId, search = "") {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    c.watchers = c.watchers || [];
    const cl = c.clientId ? clientById(c.clientId) : null;
    const clientToken = cl ? "client:" + cl.id : null;
    let users = BoardView._assignableUsers();
    if (search) {
      const q = search.toLowerCase();
      users = users.filter(u => (u.name||"").toLowerCase().includes(q) || (u.email||"").toLowerCase().includes(q));
    }
    const clientWatching = clientToken && c.watchers.includes(clientToken);
    const html = `
      <div class="modal-header">
        <div><h2 class="modal-title">Manage Watchers</h2><div class="modal-subtitle">${c.title}</div></div>
        <button class="modal-close" onclick="BoardView.openCardDetail('${cardId}','${AppState.role}')">×</button>
      </div>
      <div class="modal-body">
        ${cl ? `
          <div style="margin-bottom:12px;padding:10px 12px;background:var(--color-accent-soft);border-radius:10px;display:flex;align-items:center;gap:10px;">
            <div class="kcard-avatar" style="background:#c9a86c;border:none;">${(cl.contact||cl.name).split(/\\s+/).map(w=>w[0]).join("").slice(0,2).toUpperCase()}</div>
            <div style="flex:1;">
              <strong>${cl.name}</strong> <span style="font-size:11px;color:var(--color-text-muted);">(client)</span>
              <div style="font-size:11px;color:var(--color-text-muted);">Add so they can trace progress in their portal</div>
            </div>
            <button class="btn btn-sm ${clientWatching ? 'btn-primary' : ''}" onclick="BoardView.toggleClientWatch('${cardId}')">${clientWatching ? "✓ Tracking" : "Add client"}</button>
          </div>` : ""}
        <input id="watcherSearch_${cardId}" placeholder="Search staff…" value="${escapeHtml(search)}"
          oninput="BoardView.editWatchers('${cardId}', this.value)"
          style="width:100%;padding:9px 11px;border:1px solid var(--color-border);border-radius:8px;margin-bottom:12px;" />
        ${users.map(u => {
          const watching = c.watchers.includes(u.id);
          return `
            <div style="display:flex;gap:10px;padding:8px 0;align-items:center;border-bottom:1px solid var(--color-border);">
              <div class="kcard-avatar" style="background:${u.color};border:none;">${u.initials || (u.name||'?').slice(0,2).toUpperCase()}</div>
              <div style="flex:1;">${u.name}<div style="font-size:11px;color:var(--color-text-muted);">${roleLabelFor(u.roleId||u.role)}</div></div>
              <button class="btn btn-sm ${watching ? 'btn-primary' : ''}" onclick="BoardView.toggleWatcher('${cardId}','${u.id}')">${watching ? "✓ Watching" : "Add"}</button>
            </div>`;
        }).join("")}
      </div>`;
    document.getElementById("modal").innerHTML = html;
    const inp = document.getElementById("watcherSearch_" + cardId);
    if (inp && search) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  },

  async toggleWatcher(cardId, uid) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    if (!BoardView.canEdit()) { showToast("🔒 No permission"); return; }
    c.watchers = c.watchers || [];
    const adding = !c.watchers.includes(uid);
    if (adding) c.watchers.push(uid); else c.watchers = c.watchers.filter(w => w !== uid);
    const u = userById(uid);
    c.activity = c.activity || [];
    c.activity.unshift({ time: "just now", text: `${adding ? "Added" : "Removed"} ${u?.name || "watcher"} ${adding ? "as watcher" : "from watchers"}` });
    if (window.__AURUM_LIVE__ && window.API && c.dbId && /^[0-9a-f-]{36}$/i.test(uid)) {
      try { adding ? await API.cards.addWatcher(c.dbId, uid) : await API.cards.removeWatcher(c.dbId, uid); } catch (e) {}
    }
    BoardView.editWatchers(cardId, document.getElementById("watcherSearch_" + cardId)?.value || "");
  },

  async toggleClientWatch(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c || !c.clientId) return;
    if (!BoardView.canEdit()) { showToast("🔒 No permission"); return; }
    const cl = clientById(c.clientId);
    const token = "client:" + c.clientId;
    c.watchers = c.watchers || [];
    const adding = !c.watchers.includes(token);
    if (adding) c.watchers.push(token); else c.watchers = c.watchers.filter(w => w !== token);
    c.activity = c.activity || [];
    c.activity.unshift({ time: "just now", text: `${adding ? "Added" : "Removed"} client ${cl?.name || ""} ${adding ? "as watcher" : "from watchers"}` });
    if (window.__AURUM_LIVE__ && window.API && c.dbId) {
      try { await API.cards.clientWatch(c.dbId, adding); } catch (e) {}
    }
    showToast(adding ? `✓ ${cl?.name} is now tracking this card` : "Client removed from watchers");
    BoardView.editWatchers(cardId);
  },

  // ---------- @mention autocomplete in the comment box ----------
  _mentionState: { cardId: null, start: -1, items: [], active: -1 },

  onMentionInput(e, cardId) {
    const ta = e.target;
    const pos = ta.selectionStart;
    const upto = ta.value.slice(0, pos);
    const m = upto.match(/@([\w]*)$/);   // @ followed by word chars at caret
    const menu = document.getElementById("mentionMenu_" + cardId);
    if (!m) { if (menu) menu.style.display = "none"; BoardView._mentionState.start = -1; return; }
    const q = m[1].toLowerCase();
    const users = BoardView._assignableUsers()
      .filter(u => (u.name || "").toLowerCase().includes(q) || (u.code || "").toLowerCase().includes(q))
      .slice(0, 6);
    BoardView._mentionState = { cardId, start: pos - m[0].length, items: users, active: 0 };
    if (!users.length) { menu.style.display = "none"; return; }
    menu.innerHTML = users.map((u, i) => `
      <div class="mention-item ${i === 0 ? 'active' : ''}" data-i="${i}" onmousedown="event.preventDefault(); BoardView.pickMention('${cardId}', ${i})">
        <div class="kcard-avatar" style="background:${u.color};border:none;width:22px;height:22px;font-size:9px;">${u.initials || (u.name||'?').slice(0,2).toUpperCase()}</div>
        <span>${u.name}</span>
        <span style="color:var(--color-text-muted);font-size:11px;margin-left:auto;">${roleLabelFor(u.roleId || u.role)}</span>
      </div>`).join("");
    menu.style.display = "block";
  },

  onMentionKeydown(e, cardId) {
    const st = BoardView._mentionState;
    const menu = document.getElementById("mentionMenu_" + cardId);
    if (st.start < 0 || !menu || menu.style.display === "none" || !st.items.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); st.active = (st.active + 1) % st.items.length; BoardView._highlightMention(cardId); }
    else if (e.key === "ArrowUp") { e.preventDefault(); st.active = (st.active - 1 + st.items.length) % st.items.length; BoardView._highlightMention(cardId); }
    else if (e.key === "Enter") { e.preventDefault(); BoardView.pickMention(cardId, st.active); }
    else if (e.key === "Escape") { menu.style.display = "none"; st.start = -1; }
  },
  _highlightMention(cardId) {
    const menu = document.getElementById("mentionMenu_" + cardId);
    if (!menu) return;
    [...menu.querySelectorAll(".mention-item")].forEach((el, i) => el.classList.toggle("active", i === BoardView._mentionState.active));
  },
  pickMention(cardId, idx) {
    const st = BoardView._mentionState;
    const u = st.items[idx];
    const ta = document.getElementById("newComment_" + cardId);
    if (!u || !ta) return;
    const pos = ta.selectionStart;
    const before = ta.value.slice(0, st.start);
    const after = ta.value.slice(pos);
    const mentionText = "@" + (u.name || "").replace(/\s+/g, "");
    ta.value = before + mentionText + " " + after;
    const newPos = (before + mentionText + " ").length;
    ta.focus();
    ta.setSelectionRange(newPos, newPos);
    const menu = document.getElementById("mentionMenu_" + cardId);
    if (menu) menu.style.display = "none";
    st.start = -1;
  },
  async toggleAssignee(cardId, uid) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    c.assignees = c.assignees || [];
    const adding = !c.assignees.includes(uid);
    if (adding) c.assignees.push(uid);
    else c.assignees = c.assignees.filter(a => a !== uid);
    // Persist in live mode (best-effort)
    if (window.__AURUM_LIVE__ && window.API && c.dbId && /^[0-9a-f-]{36}$/i.test(uid)) {
      try {
        if (adding) await API.cards.addAssignee(c.dbId, uid);
        else await API.cards.removeAssignee(c.dbId, uid);
      } catch (e) { /* keep local change */ }
    }
    BoardView.editMembers(cardId, document.getElementById("memberSearch_" + cardId)?.value || "");
  },
  editLabels(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const allLabels = ["Bridal", "Ring", "Necklace", "Earring", "Pendant", "Bracelet", "Custom", "Casting", "Polish", "Repair", "Resize", "Exhibition", "Wedding", "Strategy", "Email", "Print", "Reel", "Social", "Photoshoot", "Campaign"];
    const html = `
      <div class="modal-header">
        <div><h2 class="modal-title">Labels</h2><div class="modal-subtitle">${c.title}</div></div>
        <button class="modal-close" onclick="BoardView.openCardDetail('${cardId}','${AppState.role}')">×</button>
      </div>
      <div class="modal-body">
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${allLabels.map(l => `
            <button class="chip ${(c.labels || []).includes(l) ? 'active' : ''}" onclick="BoardView.toggleLabel('${cardId}','${l}')">${l}</button>
          `).join("")}
        </div>
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
  },
  async toggleLabel(cardId, label) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    c.labels = c.labels || [];
    const adding = !c.labels.includes(label);
    if (adding) c.labels.push(label);
    else c.labels = c.labels.filter(l => l !== label);
    if (isLiveMode() && c.dbId) {
      try { adding ? await API.cards.addLabel(c.dbId, label) : await API.cards.removeLabel(c.dbId, label); } catch (e) {}
    }
    BoardView.editLabels(cardId);
  },
  moveCard(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    // Always include the card's OWN current board, even if it has a
    // clientId — otherwise, for any card actually sitting on a client
    // board, no option here ever matches c.boardId, and the <select>
    // silently falls back to whichever board happens to be first in the
    // list (e.g. "Production Floor") instead of the card's real board.
    // That mismatch is what caused "Production Floor" to appear
    // pre-selected and moves to silently corrupt the card's board/column.
    //
    // For the CLIENT role specifically, the board dropdown is locked to
    // ONLY their own board — internal boards (Designer Board, Production
    // Floor, etc.) must never appear as an option here, or a client could
    // move their own card directly onto one, bypassing the approval/sync
    // flow entirely. They still get full freedom to pick ANY phase within
    // their own board via the second dropdown.
    const boardOpts = AppState.role === "client"
      ? `<option value="${c.boardId}" selected>${getBoard(c.boardId)?.icon || ""} ${getBoard(c.boardId)?.name || ""}</option>`
      : DATA.boards
          .filter(b => !b.clientId || b.id === c.boardId)
          .map(b => `<option value="${b.id}" ${b.id === c.boardId ? "selected" : ""}>${b.icon} ${b.name}</option>`).join("");
    const html = `
      <div class="modal-header">
        <div><h2 class="modal-title">Move Card</h2><div class="modal-subtitle">${c.title}</div></div>
        <button class="modal-close" onclick="BoardView.openCardDetail('${cardId}','${AppState.role}')">×</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-field">
            <label>Board</label>
            <select id="mv_board" onchange="BoardView.updateMoveColumns(this.value)">${boardOpts}</select>
          </div>
          <div class="form-field">
            <label>List</label>
            <select id="mv_col">
              ${getBoard(c.boardId).columns.map(co => `<option value="${co.id}" ${co.id === c.status ? "selected" : ""}>${co.name}</option>`).join("")}
            </select>
          </div>
        </div>
        <div style="margin-top:14px;display:flex;gap:8px;justify-content:flex-end;">
          <button class="btn" onclick="BoardView.openCardDetail('${cardId}','${AppState.role}')">Cancel</button>
          <button class="btn btn-primary" onclick="BoardView.doMoveCard('${cardId}')">Move</button>
        </div>
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
  },
  updateMoveColumns(boardId) {
    const b = getBoard(boardId);
    if (!b) return;
    document.getElementById("mv_col").innerHTML = b.columns.map(co => `<option value="${co.id}">${co.name}</option>`).join("");
  },
  async doMoveCard(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    const newBoard = document.getElementById("mv_board").value;
    const newCol = document.getElementById("mv_col").value;
    if (!c) return;

    // Moving a client's design directly onto the Designer Board must go
    // through the same approval flow as Approve/Accept Order — otherwise
    // this generic move creates a second, duplicate card on top of the one
    // that flow already maintains for this design.
    const currentBoard = getBoard(c.boardId);
    const designerBoard = (typeof getDesignerBoard === "function") ? getDesignerBoard() : null;
    if (designerBoard && newBoard === designerBoard.id && currentBoard?.clientId) {
      const approverName = (typeof Session !== "undefined" && Session.display) ? Session.display().name : "Owner/Sales";
      const moved = moveCardToDesignerBoard(c, {
        approverName,
        activityText: `Moved to Designer Board by ${approverName}`,
      });
      if (moved) {
        if (typeof notifyClientOfCardPhaseChange === "function") {
          const targetColObj = getBoardColumn(moved.designerBoard.id, moved.targetColumnId);
          notifyClientOfCardPhaseChange(c, moved.designerBoard, targetColObj);
        }
        showToast(`✓ Moved to Designer Board`);
      } else {
        showToast("✗ Designer Board not found");
      }
      closeModal();
      AppState.refresh();
      return;
    }

    const b = getBoard(newBoard);
    const co = getBoardColumn(newBoard, newCol);

    // Defensive guard: if the selected column doesn't actually belong to
    // the selected board (a mismatch that previously happened silently —
    // see the boardOpts fix in moveCard() above for the root cause), stop
    // here instead of writing an invalid boardId/status onto the card.
    // Without this, the card's status could end up referencing a column id
    // that doesn't exist on its own new board, showing "undefined" in the
    // toast/activity log and making the card vanish from every column.
    if (!b || !co) {
      showToast("✗ Could not move card — invalid board/list selection. Please reopen and try again.");
      return;
    }

    c.boardId = newBoard;
    c.status = newCol;
    c.activity = c.activity || [];
    c.activity.unshift({ time: "just now", text: `Moved to ${b.name} › ${co.name}` });
    // This card may be a Designer Board mirror of a client's real order
    // (ensureDesignerBoardCard creates it by spreading the client card, so
    // it shares the SAME dbId). Moving it via the API would overwrite the
    // shared backend row's board/column — which is what the client's own
    // card also reads — making the order vanish from the client's board
    // after a refresh. Only persist to the backend for a card's own real
    // move; the mirror's position is already persisted via localStorage
    // through syncLinkedClientCard below.
    const isMirrorCard = !!c.sourceCardId;
    if (!isMirrorCard && isLiveMode() && c.dbId && isUuid(newBoard) && isUuid(newCol)) {
      try { await API.cards.move(c.dbId, { boardId: newBoard, columnId: newCol }); }
      catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    // Same root-cause fix as BoardView.cardDrop above: refresh this card's
    // OWN local persistence snapshot on every move (not just when it was
    // first approved/handed off), so a refresh reconstructs it in its
    // latest phase instead of the stale phase captured back at creation.
    if (typeof _persistClientOrderDecisionForCard === "function") _persistClientOrderDecisionForCard(c);
    else if (typeof persistClientOrderDecision === "function") persistClientOrderDecision(c.id);
    if (typeof persistProductionCardStatus === "function") persistProductionCardStatus(c);
    // Sync the linked client card to the matching stage on their own board.
    // (syncLinkedClientCard already sends the client's phase-change
    // notification internally — calling notifyClientOfCardPhaseChange again
    // here would send it twice for the same move.)
    if (typeof syncLinkedClientCard === "function") {
      syncLinkedClientCard(c, b, co, { activityText: `Design moved to ${co.name}` });
    } else if (typeof notifyClientOfCardPhaseChange === "function") {
      notifyClientOfCardPhaseChange(c, b, co);
    }
    showToast(`✓ Moved to ${b.name} › ${co.name}`);
    closeModal();
    AppState.refresh();
  },

  // Accept a client-submitted order: routes it to the Designer Board using
  // the card's own unique id (c.id, e.g. ORD-503) — every order keeps that
  // same id as it moves, so it's traceable end-to-end.
  async acceptOrder(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;

    const moved = moveCardToDesignerBoard(c, {
      approverName: "System",
      activityText: `Order ${c.id} accepted and moved to Designer Board`,
    });
    if (!moved) { showToast("✗ Designer Board not found"); return; }

    const fromBoard = getBoard(c.boardId);
    const targetColObj = (typeof getBoardColumn === "function")
      ? getBoardColumn(moved.designerBoard.id, moved.targetColumnId)
      : null;

    // Notify the client by email that their order has entered the Designer Board.
    if (typeof notifyClientOfCardPhaseChange === "function") {
      notifyClientOfCardPhaseChange(c, moved.designerBoard, targetColObj);
    }

    if (typeof notifyRoles === "function") {
      notifyRoles(["hod", "designer"], {
        type: "order_accepted",
        level: "info",
        cardId: c.id,
        clientId: c.clientId,
        text: `Order ${c.id} ("${c.title}") was accepted${fromBoard ? " from " + fromBoard.name : ""} and is now on the Designer Board`,
      });
    }

    showToast(`✓ Order ${c.id} accepted → Designer Board`);
    closeModal();
    AppState.refresh();
  },

  async copyCard(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    if (isLiveMode() && c.dbId) {
      try {
        const row = await API.cards.duplicate(c.dbId);
        const copy = mapApiCardToLocal(row);
        copy.assignees = [...(c.assignees || [])];
        DATA.cards.push(copy);
        showToast(`✓ Copied as ${copy.id} (saved)`);
        BoardView.openCardDetail(copy.id, AppState.role);
        return;
      } catch (e) { showToast("✗ " + e.message); return; }
    }
    const prefix = c.id.split("-")[0];
    const newCard = { ...c, id: prefix + "-" + (300 + DATA.cards.length), title: c.title + " (copy)", activity: [{ time: "just now", text: "Copied from " + c.id }] };
    DATA.cards.push(newCard);
    showToast(`✓ Copied as ${newCard.id}`);
    BoardView.openCardDetail(newCard.id, AppState.role);
  },
  shareCard(cardId) {
    const url = `${window.location.origin}/?card=${cardId}`;
    navigator.clipboard?.writeText(url);
    showToast("🔗 Card link copied to clipboard");
  },
  async archiveCard(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    c.archived = true;
    if (isLiveMode() && c.dbId) {
      try { await API.cards.archive(c.dbId); } catch (e) { showToast("Archived locally (" + e.message + ")"); }
    }
    showToast("✓ Archived");
    closeModal();
    AppState.refresh();
  },
  async unarchive(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    c.archived = false;
    if (isLiveMode() && c.dbId) {
      try { await API.cards.unarchive(c.dbId); } catch (e) {}
    }
    showToast("✓ Unarchived");
    BoardView.openCardDetail(cardId, AppState.role);
  },
  async deleteCard(cardId) {
    if (!confirm("Delete this card permanently?")) return;
    const idx = DATA.cards.findIndex(x => x.id === cardId);
    const c = idx >= 0 ? DATA.cards[idx] : null;
    if (idx >= 0) DATA.cards.splice(idx, 1);
    if (isLiveMode() && c?.dbId) {
      try { await API.cards.delete(c.dbId); } catch (e) { showToast("Deleted locally (" + e.message + ")"); }
    }
    showToast("🗑 Deleted");
    closeModal();
    AppState.refresh();
  },
};

// Close any open attachment "more" menu when clicking elsewhere.
document.addEventListener("click", (e) => {
  if (!e.target.closest || !e.target.closest(".attachment-menu") && !e.target.closest("[onclick*='toggleAttachmentMenu']")) {
    document.querySelectorAll(".attachment-menu").forEach(el => el.hidden = true);
  }
});
// Close the image lightbox on Escape.
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && typeof BoardView !== "undefined" && BoardView.closeImagePreview) {
    BoardView.closeImagePreview();
  }
});