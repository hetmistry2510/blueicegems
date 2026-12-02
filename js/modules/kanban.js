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

// Lowest position in a column, minus one, so a new card sorts above the rest.
function topPositionForColumn(boardId, colId) {
  let min = 0;
  let any = false;
  for (const c of DATA.cards || []) {
    if (c.boardId !== boardId || c.status !== colId || c.archived) continue;
    any = true;
    const p = c.position ?? 0;
    if (p < min) min = p;
  }
  return any ? min - 1 : 0;
}

// Escape user-entered text before injecting into HTML (prevents broken markup / XSS).
function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
var esc = (typeof esc === "function") ? esc : escapeHtml;

// A bare `cards` row has no photos, comments, or checklists. Those live in
// files / card_comments / card_checklists. Only a payload that actually
// joined them should replace what the board already has in memory.
function apiRowHasCardDetail(row) {
  if (!row) return false;
  return Array.isArray(row.comments)
    || Array.isArray(row.checklists)
    || Array.isArray(row.files)
    || Array.isArray(row.card_files);
}

function fileKind(contentType) {
  const t = contentType || "";
  if (t.startsWith("image/")) return "image";
  if (t === "application/pdf") return "pdf";
  if (t.startsWith("audio/")) return "voice";
  return "file";
}

function fileSizeLabel(bytes) {
  const n = Number(bytes) || 0;
  if (n > 1048576) return (n / 1048576).toFixed(1) + " MB";
  return Math.round(n / 1024) + " KB";
}

// A card can hold several voice messages. Audio uploads, and the file the
// voice_note_file_id column points at, all count. Other attachments stay
// attachments.
function isVoiceContent(contentType, filename) {
  const t = String(contentType || "").toLowerCase();
  if (t.startsWith("audio/")) return true;
  const name = String(filename || "").toLowerCase();
  if (name.startsWith("voice-note")) return true;
  return /\.(m4a|mp3|wav|ogg|aac)$/.test(name);
}

function collectVoiceNotes(files, voiceFileId) {
  const rows = (files || []).filter(f => {
    if (!f) return false;
    if (voiceFileId && (f.id === voiceFileId || f.fileId === voiceFileId)) return true;
    if (f.type === "voice") return true;
    return isVoiceContent(f.content_type || f.contentType, f.filename || f.name);
  });
  rows.sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
  return rows.map((f, i) => ({
    name: f.filename || f.name || ("Voice " + (i + 1)),
    url: f.url || f.dataUrl || f.fileUrl || null,
    fileId: f.id || f.fileId || null,
    size: f.size || fileSizeLabel(f.size_bytes),
  }));
}

function cardVoiceList(card) {
  if (!card) return [];
  const notes = Array.isArray(card.voiceNotes)
    ? card.voiceNotes.filter(v => v && (v.url || v.fileId))
    : [];
  const seen = new Set(notes.map(v => v.fileId).filter(Boolean));
  const seenUrl = new Set(notes.map(v => v.url).filter(Boolean));
  if (card.voiceNote && !seenUrl.has(card.voiceNote) && !(card.voiceFileId && seen.has(card.voiceFileId))) {
    notes.unshift({ name: "Voice instructions", url: card.voiceNote, fileId: card.voiceFileId || null });
    if (card.voiceFileId) seen.add(card.voiceFileId);
    if (card.voiceNote) seenUrl.add(card.voiceNote);
  }
  (card.attachments || []).forEach(a => {
    if (!a || a.type !== "voice") return;
    const id = a.fileId || a.id || null;
    const url = a.dataUrl || a.url || a.fileUrl || null;
    if ((id && seen.has(id)) || (url && seenUrl.has(url))) return;
    notes.push({ name: a.name || "Voice message", url, fileId: id, size: a.size || "" });
    if (id) seen.add(id);
    if (url) seenUrl.add(url);
  });
  return notes;
}

function syncCardVoiceFields(card) {
  const notes = (card.voiceNotes || []).filter(v => v && (v.url || v.fileId));
  card.voiceNotes = notes;
  card.voiceNote = notes[0]?.url || null;
  const ids = notes.map(n => n.fileId).filter(Boolean);
  if (!card.voiceFileId || !ids.includes(card.voiceFileId)) {
    card.voiceFileId = ids[0] || null;
  }
}

function commentWhen(iso) {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return String(iso).slice(0, 16);
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return m + "m ago";
  const h = Math.round(m / 60);
  if (h < 24) return h + "h ago";
  const d = Math.round(h / 24);
  if (d < 14) return d + "d ago";
  return String(iso).slice(0, 10);
}

function commentAuthorLabel(cm) {
  if (cm.author) return cm.author;
  if (cm.author_kind === "client") return "Client";
  const profile = (DATA.users || []).find(u => u.id === cm.author_id);
  if (profile?.name) {
    const role = (typeof roleLabelFor === "function") ? roleLabelFor(profile.roleId || profile.role) : "";
    return role ? `${profile.name} (${role})` : profile.name;
  }
  return "Blueice Gems staff";
}

function commentWasEdited(cm) {
  if (!cm) return false;
  if (cm.edited) return true;
  if (!cm.updatedAt || !cm.createdAt) return false;
  const created = new Date(cm.createdAt).getTime();
  const updated = new Date(cm.updatedAt).getTime();
  if (Number.isNaN(created) || Number.isNaN(updated)) return false;
  return updated - created > 1000;
}

function commentDraftText(cm) {
  const voice = (cm.attachments || []).some(a => a && a.type === "voice");
  if (voice && cm.text === "Voice message") return "";
  return cm.text || "";
}

function mapApiComments(rows) {
  return (rows || []).map(cm => {
    if (cm && typeof cm.text === "string" && cm.body == null) {
      return {
        id: cm.id || null,
        authorId: cm.authorId || cm.author_id || null,
        author: cm.author || "Blueice Gems staff",
        time: cm.time || "",
        createdAt: cm.createdAt || cm.created_at || null,
        updatedAt: cm.updatedAt || cm.updated_at || null,
        edited: !!cm.edited,
        text: cm.text,
        attachments: cm.attachments || [],
      };
    }
    return {
      id: cm.id || null,
      authorId: cm.author_id || null,
      author: commentAuthorLabel(cm),
      time: cm.time || commentWhen(cm.created_at),
      createdAt: cm.created_at || null,
      updatedAt: cm.updated_at || null,
      text: cm.body || "",
      attachments: cm.attachments || [],
    };
  });
}

function mapApiChecklists(rows) {
  return (rows || []).map(ck => ({
    id: ck.id,
    name: ck.name,
    items: (ck.items || []).map(i => ({ id: i.id, text: i.text, done: !!i.done })),
  }));
}

// Photos are files on the card. The cover and voice note stay on their own
// fields so they are not listed twice, matching bootstrap mapCards().
function mapApiFiles(row) {
  const files = Array.isArray(row.files) ? row.files : (Array.isArray(row.card_files) ? row.card_files : null);
  if (!files) return null;
  const coverId = row.cover_file_id || null;
  const voiceId = row.voice_note_file_id || null;
  const cover = coverId ? files.find(f => f.id === coverId) : null;
  const voiceNotes = collectVoiceNotes(files, voiceId);
  const voiceIds = new Set(voiceNotes.map(v => v.fileId).filter(Boolean));
  const attachments = files
    .filter(f => f && f.id !== coverId && !voiceIds.has(f.id))
    .map(f => ({
      name: f.filename || f.name || "File",
      type: f.type || fileKind(f.content_type),
      size: f.size || fileSizeLabel(f.size_bytes),
      url: f.url || f.dataUrl || null,
      fileId: f.fileId || f.id || null,
    }));
  return {
    attachments,
    coverImage: cover?.url || row.coverImage || row.cover_image || null,
    coverFileId: coverId,
    voiceNotes,
    voiceNote: voiceNotes[0]?.url || null,
    voiceFileId: voiceId || voiceNotes[0]?.fileId || null,
  };
}

// Map an API card row (snake_case) → the local DATA.cards shape (camelCase the UI expects).
// Collection fields are filled from the payload when it includes them.
// A create/accept row that did not join those tables leaves them empty here;
// upsertMappedCard() will not write those empties over a card already on the board.
function mapApiCardToLocal(row) {
  const cl = (DATA.clients || []).find(c => c.id === row.client_id);
  const detail = apiRowHasCardDetail(row);
  const files = detail ? mapApiFiles(row) : null;
  const assignees = Array.isArray(row.assignees)
    ? row.assignees.map(a => (a && a.user_id) || a).filter(Boolean)
    : [];
  const watchers = Array.isArray(row.watchers)
    ? row.watchers.map(w => (w && w.user_id) || w).filter(Boolean)
    : [];
  const local = {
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
    assignees,
    watchers,
    opportunity: row.opportunity_pct || 0,
    budget: Number(row.budget) || 0,
    finalPrice: row.final_price != null ? Number(row.final_price) : undefined,
    dueDate: row.due_date || null,
    createdAt: (row.created_at || "").slice(0, 10) || "2026-06-10",
    description: row.description || "",
    diamondType: row.diamond_type || "-",
    gemstone: row.gemstone || "-",
    size: row.size || "-",
    length: row.length || "",
    width: row.width || "",
    height: row.height || "",
    weight: row.weight || "",
    estimateHrs: Number(row.estimate_hours) || 0,
    actualHrs: Number(row.actual_hours) || 0,
    archived: !!row.archived,
    position: row.position ?? 0,
    approvalStatus: row.approval_status ?? null,
    rejectionReason: row.rejection_reason ?? null,
    attachments: files ? files.attachments : (detail && Array.isArray(row.attachments) ? row.attachments : []),
    checklists: detail ? mapApiChecklists(row.checklists) : [],
    comments: detail ? mapApiComments(row.comments) : [],
    activity: [{ time: "just now", text: "Card created" }],
    timelogs: [],
  };
  if (detail) local._listsFromApi = true;
  if (files?.coverImage) {
    local.coverImage = files.coverImage;
    local.coverFileId = files.coverFileId || null;
  } else if (row.cover_file_id) {
    local.coverFileId = row.cover_file_id;
  }
  if (files) {
    local.voiceNotes = files.voiceNotes || [];
    local.voiceNote = files.voiceNote || null;
    local.voiceFileId = files.voiceFileId || null;
  } else if (row.voice_note_file_id) {
    local.voiceFileId = row.voice_note_file_id;
  }
  return local;
}

// Keep photos, comments, and checklists already on the board when the mapped
// row did not bring any. An empty list from a bare card row is not "this
// order has none" — it means the payload never loaded them.
function chooseCardList(prior, incoming, fromApi) {
  const prev = Array.isArray(prior) ? prior : [];
  const next = Array.isArray(incoming) ? incoming : [];
  if (prev.length) return prev;
  if (fromApi) return next;
  return prev;
}

function applyMappedCard(existing, local) {
  const fromApi = !!local._listsFromApi;
  const next = { ...existing, ...local };
  next.attachments = chooseCardList(existing.attachments, local.attachments, fromApi);
  next.comments = chooseCardList(existing.comments, local.comments, fromApi);
  next.checklists = chooseCardList(existing.checklists, local.checklists, fromApi);
  if (Array.isArray(existing.assignees) && existing.assignees.length && !local.assignees?.length) next.assignees = existing.assignees;
  if (Array.isArray(existing.watchers) && existing.watchers.length && !local.watchers?.length) next.watchers = existing.watchers;
  if (Array.isArray(existing.timelogs) && existing.timelogs.length && !local.timelogs?.length) next.timelogs = existing.timelogs;
  const placeholder = Array.isArray(local.activity) && local.activity.length === 1 && local.activity[0]?.text === "Card created";
  if (placeholder && Array.isArray(existing.activity) && existing.activity.length) next.activity = existing.activity;
  if (!local.coverImage && existing.coverImage) next.coverImage = existing.coverImage;
  if (!local.coverFileId && existing.coverFileId) next.coverFileId = existing.coverFileId;
  if (Array.isArray(local.voiceNotes)) {
    next.voiceNotes = local.voiceNotes;
    next.voiceNote = local.voiceNote || null;
    next.voiceFileId = local.voiceFileId || null;
  } else {
    if (!local.voiceNote && existing.voiceNote) next.voiceNote = existing.voiceNote;
    if (!local.voiceFileId && existing.voiceFileId) next.voiceFileId = existing.voiceFileId;
    if (Array.isArray(existing.voiceNotes) && existing.voiceNotes.length) next.voiceNotes = existing.voiceNotes;
  }
  if (!Number(local.actualHrs) && Number(existing.actualHrs)) next.actualHrs = existing.actualHrs;
  if (local.approvalStatus == null && existing.approvalStatus) next.approvalStatus = existing.approvalStatus;
  if (local.rejectionReason == null && existing.rejectionReason) next.rejectionReason = existing.rejectionReason;
  delete next._listsFromApi;
  return next;
}

// Insert a mapped card, or fold it into the order already on the board.
// Mirrors that share a dbId (Designer Board / Production copies) are not
// the order Make/Edit should open.
function upsertMappedCard(local) {
  const cards = DATA.cards || (DATA.cards = []);
  let idx = local.id ? cards.findIndex(c => c.id === local.id) : -1;
  if (idx < 0 && local.dbId) idx = cards.findIndex(c => c.dbId === local.dbId && !c.sourceCardId);
  if (idx < 0) {
    const created = {
      attachments: [],
      comments: [],
      checklists: [],
      assignees: [],
      watchers: [],
      timelogs: [],
      ...local,
    };
    delete created._listsFromApi;
    cards.push(created);
    return created;
  }
  const merged = applyMappedCard(cards[idx], local);
  cards[idx] = merged;
  return merged;
}

// Design Studio (Head of Design) and Designer share one board. Necklace,
// ring, bridal, and every other design live on it as cards. Production,
// marketing, events, and repairs stay on their own boards.
function isDesignStudioRole(role) {
  const r = (role || (typeof AppState !== "undefined" && AppState.role) || "").toLowerCase();
  return r === "designer" || r === "hod";
}

function designStudioExcludedBoard(board) {
  if (!board) return true;
  const name = String(board.name || "").trim().toLowerCase();
  return name === "production floor" || name === "marketing campaigns" || name === "trade shows & events" || name === "repairs & after-sales";
}

// Every design card, placed in the matching column of the one design board.
// Display copies keep the real card untouched. A Designer Board mirror is
// hidden when the original order is already in the list.
function _designStudioColumnAliases(normName) {
  const n = String(normName || "");
  const map = {
    "new design request": ["designer request", "in designer"],
    "new design": ["designer request", "in designer"],
    "new": ["designer request", "in designer"],
    "designer request": ["new design request", "in designer", "new design", "new"],
    "in designer": ["designer request", "new design request"],
    "in progress": ["design in progress"],
    "design in progress": ["in progress"],
    "changes requested": ["design revision"],
    "design revision": ["changes requested"],
    "design done": ["design completed"],
    "design completed": ["design done"],
    "awaiting confirmation": ["awaiting for confirmation"],
    "confirmed order": ["order confirmed"],
    "order confirmed": ["confirmed order"],
  };
  return map[n] || [];
}

function cardsForDesignStudio(studioBoard) {
  if (!studioBoard) return [];
  const boardIds = new Set(
    (DATA.boards || [])
      .filter(b => b && !b.archived && !designStudioExcludedBoard(b))
      .map(b => b.id)
  );
  // Always include the studio itself even if filters above miss it.
  if (studioBoard.id) boardIds.add(studioBoard.id);

  const viewerIsDesigner = ((typeof AppState !== "undefined" && AppState.role) || "").toLowerCase() === "designer";
  const raw = (DATA.cards || []).filter(c => {
    if (!c || c.archived || c.hiddenFromDesigner) return false;
    // Cards already on the Designer Board always show (that is their home).
    if (c.boardId === studioBoard.id) {
      if (typeof cardWaitsForApproval === "function" && cardWaitsForApproval(c)) return false;
      return true;
    }
    if (!boardIds.has(c.boardId)) return false;
    if (typeof cardWaitsForApproval === "function" && cardWaitsForApproval(c)) return false;
    // Order Confirmed is the end of design. The designer must not keep
    // seeing the job after it has been handed to production.
    if (viewerIsDesigner && typeof getBoardColumn === "function" && typeof columnIsAfterOrderConfirm === "function") {
      const col = getBoardColumn(c.boardId, c.status);
      const home = typeof getBoard === "function" ? getBoard(c.boardId) : null;
      if (col && columnIsAfterOrderConfirm(home?.columns, col)) return false;
    }
    return true;
  });
  const rawIds = new Set(raw.map(c => c.id));
  const unique = raw.filter(c => {
    if (c.sourceCardId && rawIds.has(c.sourceCardId)) return false;
    if (String(c.id).endsWith("-DES")) {
      const src = c.sourceCardId || String(c.id).slice(0, -4);
      if (rawIds.has(src)) return false;
    }
    return true;
  });
  return unique.map(c => {
    if (c.boardId === studioBoard.id) return c;
    const realCol = typeof getBoardColumn === "function" ? getBoardColumn(c.boardId, c.status) : null;
    const norm = typeof normalizeBoardColumnName === "function" ? normalizeBoardColumnName(realCol?.name || "") : "";
    let match = (studioBoard.columns || []).find(col =>
      (typeof normalizeBoardColumnName === "function" ? normalizeBoardColumnName(col.name) : col.name) === norm
    );
    if (!match && norm) {
      const aliases = _designStudioColumnAliases(norm);
      match = (studioBoard.columns || []).find(col => {
        const cn = normalizeBoardColumnName(col.name);
        return aliases.includes(cn);
      });
    }
    if (!match && norm && typeof PRODUCTION_TO_CLIENT_PHASE_NAME !== "undefined") {
      const phase = PRODUCTION_TO_CLIENT_PHASE_NAME[norm];
      if (phase) {
        match = (studioBoard.columns || []).find(col =>
          normalizeBoardColumnName(col.name) === normalizeBoardColumnName(phase)
        );
      }
    }
    const col = match || findNewDesignRequestColumn(studioBoard) || studioBoard.columns?.[0];
    if (!col) return c;
    return {
      ...c,
      boardId: studioBoard.id,
      status: col.id,
      _realBoardId: c.boardId,
      _realStatus: c.status,
    };
  });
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
    const r = (role || "").toLowerCase();
    const designerBoard = (typeof getDesignerBoard === "function") ? getDesignerBoard() : null;
    const prodBoard = (typeof getProductionFloorBoard === "function") ? getProductionFloorBoard() : (DATA.boards || []).find(b => b.name === "Production Floor");

    if (r === "designer" || r === "hod") {
      // Design Studio never sees the all-boards gallery. Necklace, ring,
      // and every other design open together on the one Designer Board.
      if (designerBoard) {
        Kanban.view = "board";
        Kanban.currentBoardId = designerBoard.id;
      }
    } else if (r === "production") {
      // Production role must land on the Production Floor board, NEVER Designer Board!
      if (prodBoard && (Kanban.view !== "board" || Kanban.currentBoardId !== prodBoard.id)) {
        Kanban.view = "board";
        Kanban.currentBoardId = prodBoard.id;
      }
    } else {
      // The owner works from one board that holds every order. Back still
      // opens the full board list.
      if (r === "owner" && typeof getOwnerOrdersBoard === "function") {
        const main = getOwnerOrdersBoard();
        if (main && Kanban.view !== "board" && !Kanban._ownerGallery) {
          Kanban.view = "board";
          Kanban.currentBoardId = main.id;
          Kanban.boardSubView = "kanban";
        }
      }
      // Sales, Owner, and the other departments still use the board list.
      // If currentBoardId was left pointing at the Designer Board, clear it.
      if (designerBoard && Kanban.currentBoardId === designerBoard.id && r !== "hod" && r !== "owner") {
        Kanban.view = "projects";
        Kanban.currentBoardId = null;
      }
    }

    if (Kanban.view === "board" && Kanban.currentBoardId) {
      const b = getBoard(Kanban.currentBoardId);
      if (b) {
        // Defensive check: if role cannot view this board, reset to projects.
        // The Designer Board is the designer's only board, so it always opens.
        const designerHome = (r === "designer" || r === "hod") && designerBoard && b.id === designerBoard.id;
        if (!designerHome && r !== "owner" && b.visibleToRoles && !b.visibleToRoles.includes(r)) {
          Kanban.view = "projects";
          Kanban.currentBoardId = null;
          return ProjectsView.render(role);
        }
        return BoardView.render(role, Kanban.currentBoardId);
      }
    }
    return ProjectsView.render(role);
  },

  openBoard(boardId) {
    // Design Studio only ever opens the one design board.
    if (typeof AppState !== "undefined" && isDesignStudioRole(AppState.role)) {
      const designerBoard = (typeof getDesignerBoard === "function") ? getDesignerBoard() : null;
      if (designerBoard) boardId = designerBoard.id;
    }
    Kanban.view = "board"; 
    Kanban.currentBoardId = boardId;
    Kanban.boardSubView = "kanban";
    Kanban.filter = { search: "", priority: "", member: "", label: "" };
    AppState.refresh();
  },

  backToProjects() {
    if (typeof AppState !== "undefined" && isDesignStudioRole(AppState.role)) {
      const designerBoard = (typeof getDesignerBoard === "function") ? getDesignerBoard() : null;
      if (designerBoard) {
        Kanban.view = "board";
        Kanban.currentBoardId = designerBoard.id;
        Kanban.boardSubView = "kanban";
        AppState.refresh();
        return;
      }
    }
    Kanban.view = "projects";
    Kanban.currentBoardId = null;
    if (typeof AppState !== "undefined" && (AppState.role || "").toLowerCase() === "owner") {
      Kanban._ownerGallery = true;
    }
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
    // Design Studio is locked to the single Designer Board.
    if (isDesignStudioRole(role)) {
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
    // Boards don't store a department directly - derive it from the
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
    // Client-created order boards are hidden from most internal roles - staff
    // other than owner/sales manage client orders through the Clients section.
    // Owner and Sales need visibility into new order boards clients create.
    const r = (role || "").toLowerCase();
    if (r === "owner" && typeof getOwnerOrdersBoard === "function") getOwnerOrdersBoard();

    // Design Studio has no board gallery. Boards opens the one design board,
    // with necklace, ring, and every other design on it.
    if (r === "designer" || r === "hod") {
      const designerBoard = (typeof getDesignerBoard === "function") ? getDesignerBoard() : null;
      if (designerBoard) {
        Kanban.view = "board";
        Kanban.currentBoardId = designerBoard.id;
        return BoardView.render(role, designerBoard.id);
      }
    }

    let boards = DATA.boards.filter(b =>
      !b.archived &&
      (!b.clientId || r === "sales" || r === "owner") &&
      (!b.visibleToRoles || r === "owner" || b.visibleToRoles.includes(r))
    );

    // Designers always see the fixed "Designer Board" plus any boards they've
    // created themselves - new boards created from the designer's "My Boards"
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
    boards.sort((a, b) => {
      const ao = typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(a) ? 0 : 1;
      const bo = typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(b) ? 0 : 1;
      return ao - bo;
    });

    const deptOpts = (DATA.departments || []).map(d => `<option value="${d.id}" ${ProjectsView.deptFilter === d.id ? "selected" : ""}>${d.icon} ${d.name}</option>`).join("");
    const primaryBoard = (DATA.boards || []).find(b => b.name === "Production Floor") || [...(DATA.boards || [])].sort((a,b) => cardsOnBoard(b.id).length - cardsOnBoard(a.id).length)[0] || DATA.boards?.[0];
    const primaryCount = primaryBoard ? cardsOnBoard(primaryBoard.id).length : 0;

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Boards</h1>
          <div class="page-sub">${boards.length} active boards · Trello-style project management</div>
        </div>
        <div class="page-actions">
          <button class="btn" onclick="ProjectsView.toggleFilter()">${ProjectsView.filter === "starred" ? "★ Starred only" : "Show all"}</button>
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
    const main = typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(b);
    const total = main && typeof cardsForOwnerOrders === "function" ? cardsForOwnerOrders(b).length : cardsOnBoard(b.id).length;
    const memberAvatars = (b.members || []).slice(0, 4).map(uid => {
      const u = userById(uid);
      return u ? `<div class="kcard-avatar" style="background:${u.color};width:20px;height:20px;font-size:9px;" title="${u.name}">${u.initials}</div>` : "";
    }).join("");
    const extra = (b.members || []).length > 4 ? `<div class="kcard-avatar" style="background:#aaa;width:20px;height:20px;font-size:9px;">+${(b.members || []).length - 4}</div>` : "";

    return `
      <div class="board-card" style="background:${BOARD_BACKGROUNDS[b.background] || BOARD_BACKGROUNDS.slate};" onclick="Kanban.openBoard('${b.id}')">
        <button class="board-star ${b.starred ? 'starred' : ''}" onclick="event.stopPropagation();ProjectsView.toggleStar('${b.id}')" title="Star">★</button>
        <div class="board-card-inner">
          <div style="font-size:28px;">${b.icon}</div>
          <div class="board-card-name">${b.name}</div>
          <div class="board-card-meta">${total} cards · ${(b.columns || []).length} lists</div>
          ${main ? `<div style="font-size:10px;margin-top:4px;padding:2px 8px;border-radius:10px;background:rgba(255,255,255,0.28);display:inline-block;">Main · all clients, all steps</div>` : ""}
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
    const next = !b.starred;
    b.starred = next;
    AppState.refresh();
    if (isLiveMode() && isUuid(boardId)) {
      try {
        next ? await API.boards.star(boardId) : await API.boards.unstar(boardId);
      } catch (e) {
        b.starred = !next;
        AppState.refresh();
        showToast(e.message || "Could not save the star");
        return;
      }
    }
    showToast(next ? "★ Starred" : "Unstarred");
  },
};

/* ============================================================
   BOARD VIEW (single board's Kanban)
   ============================================================ */
  const BoardView = {
  // Phone zoom. Columns always stay vertical. Zoom out fits more of them
  // on the screen; zoom in makes the one in front larger. 3 is the furthest
  // out (three pipelines), 1 is the close-up.
  _PIPELINE_KEY: "aurum_board_pipelines_v1",

  pipelineCount() {
    try {
      const saved = localStorage.getItem(BoardView._PIPELINE_KEY);
      if (saved === "1" || saved === "2" || saved === "3") return Number(saved);
    } catch (e) {}
    return 3;
  },

  setPipelineCount(n) {
    const next = n <= 1 ? 1 : n >= 3 ? 3 : 2;
    if (next === BoardView.pipelineCount()) return;
    try { localStorage.setItem(BoardView._PIPELINE_KEY, String(next)); } catch (e) {}
    AppState.refresh();
  },

  zoomIn() { BoardView.setPipelineCount(BoardView.pipelineCount() - 1); },
  zoomOut() { BoardView.setPipelineCount(BoardView.pipelineCount() + 1); },

  // A card drawn on the one design board may still live on its own order
  // board. Dropping it here moves that real card into the same-named stage.
  _designStudioHomeColumn(card, studioColId) {
    if (!card || !isDesignStudioRole()) return null;
    const studio = typeof getDesignerBoard === "function" ? getDesignerBoard() : null;
    if (!studio || Kanban.currentBoardId !== studio.id) return null;
    const target = getBoardColumn(studio.id, studioColId);
    const home = getBoard(card.boardId);
    if (!target || !home) return null;
    return BoardView._columnIdByName(home, target.name);
  },
  // "Order Confirmed" and "Confirmed Order" are the same step. Awaiting
  // Confirmation is the step before it and must not count as a match.
  _columnIdByName(board, name) {
    if (!board || !name || typeof normalizeBoardColumnName !== "function") return null;
    const want = normalizeBoardColumnName(name);
    const names = [want];
    if (want === "order confirmed") names.push("confirmed order");
    if (want === "confirmed order") names.push("order confirmed");
    if (typeof OWNER_PHASE_ALIASES !== "undefined") {
      Object.entries(OWNER_PHASE_ALIASES).forEach(([from, to]) => {
        if (to === want) names.push(from);
        if (from === want) names.push(to);
      });
    }
    for (const key of names) {
      const hit = (board.columns || []).find(col => normalizeBoardColumnName(col.name) === key);
      if (hit) return hit.id;
    }
    return null;
  },
  // Live boards use UUID column ids. Local/demo cards often still carry old
  // ids like "new" or a UUID from another board — those used to all fall into
  // column 0 ("New Design Request"), so every card looked like one pile.
  _resolveCardColumnId(board, card) {
    if (!board || !card) return null;
    const cols = board.columns || [];
    if (cols.some(co => co.id === card.status)) return card.status;

    let statusName = null;
    for (const b of (DATA.boards || [])) {
      const hit = (b.columns || []).find(co => co.id === card.status);
      if (hit) { statusName = hit.name; break; }
    }
    if (!statusName && typeof card.status === "string" && !BoardView._isCardUuid(card.status)) {
      const demo = {
        new: "Designer Request",
        new_design_request: "Designer Request",
        designer_request: "Designer Request",
        in_designer: "In Designer",
        sales: "Sales Approval",
        progress: "Design in Progress",
        design_in_progress: "Design in Progress",
        design_revision: "Design Revision",
        design_completed: "Design Completed",
        sent_to_customer: "Sent to Customer",
        awaiting_confirmation: "Awaiting Confirmation",
        done: "Design Completed",
        change: "Design Revision",
        confirmed: "Order Confirmed",
        order_confirmed: "Order Confirmed",
        on_hold: "On Hold",
        cancelled: "Cancelled",
        queue: "Queue",
        cad: "CAD",
        wax: "Wax Model",
        casting: "Casting",
        setting: "Stone Setting",
        polishing: "Polishing",
        qc: "Quality Check",
        ready: "Ready to Ship",
        ideas: "Ideas",
        planning: "Planning",
        production: "In Production",
        review: "Review",
        live: "Live",
      };
      statusName = demo[card.status] || null;
    }
    if (statusName) {
      const mapped = BoardView._columnIdByName(board, statusName);
      if (mapped) return mapped;
    }
    return null;
  },
  _healCardColumns(board, cards) {
    (cards || []).forEach(c => {
      // Prefer the last column the user left this card in.
      if (typeof readCardPlacement === "function") {
        const saved = readCardPlacement(c);
        if (saved?.columnName && typeof BoardView._columnIdByName === "function") {
          const byName = BoardView._columnIdByName(board, saved.columnName);
          if (byName && byName !== c.status) {
            c.status = byName;
            if (typeof persistProductionCardStatus === "function" && c.hiddenFromDesigner) {
              persistProductionCardStatus(c);
            }
            return;
          }
        }
        if (saved?.columnId && (board.columns || []).some(co => co.id === saved.columnId)) {
          if (saved.columnId !== c.status) c.status = saved.columnId;
          return;
        }
      }
      // Only remap when the current status is NOT already a column on this
      // board. Never invent a "first column" fallback here — that is what
      // shoved every card back to row 1 after refresh.
      if ((board.columns || []).some(co => co.id === c.status)) return;
      const resolved = BoardView._resolveCardColumnId(board, c);
      if (resolved && resolved !== c.status) {
        c.status = resolved;
        if (typeof persistProductionCardStatus === "function" && c.hiddenFromDesigner) {
          persistProductionCardStatus(c);
        }
        if (typeof persistCardPlacement === "function") persistCardPlacement(c);
      }
    });
  },
  async _ensureNamedColumn(board, name, color) {
    if (!board || !name) return null;
    const existing = BoardView._columnIdByName(board, name);
    if (existing && (!isLiveMode() || !isUuid(board.id) || isUuid(existing))) return existing;
    board.columns = board.columns || [];
    const paint = color || "#16a34a";
    let createdId = null;
    let createdName = name;
    let createdColor = paint;
    if (isLiveMode() && isUuid(board.id)) {
      try {
        const row = await API.boards.columns.add(board.id, { name, color: paint });
        createdId = row.id;
        createdName = row.name || name;
        createdColor = row.color || paint;
      } catch (e) {
        showToast("Could not add that step on this order");
        return existing || null;
      }
    } else {
      createdId = "step-" + Date.now().toString(36);
    }
    const fake = existing ? (board.columns || []).find(col => col.id === existing) : null;
    if (fake) {
      const previous = fake.id;
      fake.id = createdId;
      fake.name = createdName;
      fake.color = createdColor;
      (DATA.cards || []).forEach(card => {
        if (card && card.boardId === board.id && card.status === previous) card.status = createdId;
      });
      return createdId;
    }
    board.columns.push({ id: createdId, name: createdName, color: createdColor, wipLimit: null });
    return createdId;
  },

  moveCardUp(cardId) { BoardView._nudgeCard(cardId, -1); },
  moveCardDown(cardId) { BoardView._nudgeCard(cardId, 1); },
  // Move within the column that is on screen, then close the detail so the
  // new spot is visible without a page refresh.
  _nudgeCard(cardId, delta) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    const card = DATA.cards.find(c => c.id === cardId);
    if (!card) return;
    const viewBoard = getBoard(Kanban.currentBoardId) || getBoard(card.boardId);
    const display = BoardView._displayCards(viewBoard);
    const shown = display.find(c => c.id === card.id);
    const screenColId = shown ? shown.status : card.status;
    const ordered = BoardView.columnOrder(viewBoard, display.filter(c => c.status === screenColId));
    const index = ordered.findIndex(c => c.id === cardId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= ordered.length) return;
    if (typeof closeModal === "function") closeModal();
    BoardView._applyColumnOrder(card, card.status, target, { screenColumnId: screenColId, reveal: true });
    showToast(delta < 0 ? "Moved up" : "Moved down");
  },
  render(role) {
    const board = getBoard(Kanban.currentBoardId);
    if (!board) {
      Kanban.view = "projects";
      Kanban.currentBoardId = null;
      return ProjectsView.render(role);
    }

    // Defensive backstop for ProjectsView's list filter above - blocks
    // direct navigation (a stale link, a role switch mid-session, etc.)
    // to a board this role was never meant to see, e.g. Production Floor
    // is Owner/Sales/HOD only; Designer and Accountant are redirected.
    const r = (role || "").toLowerCase();
    const designerBoard = (r === "designer" || r === "hod") && typeof getDesignerBoard === "function" ? getDesignerBoard() : null;
    const designerHome = !!(designerBoard && board.id === designerBoard.id);
    if (!designerHome && r !== "owner" && board.visibleToRoles && !board.visibleToRoles.includes(r)) {
      showToast("🔒 You don't have access to this board");
      Kanban.view = "projects";
      Kanban.currentBoardId = null;
      return ProjectsView.render(role);
    }

    const ownerHome = typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(board);
    const productionHome = typeof getProductionFloorBoard === "function" && getProductionFloorBoard()?.id === board.id;
    if (productionHome && typeof ensureConfirmedOrdersOnProduction === "function") ensureConfirmedOrdersOnProduction();
    let cards = designerHome
      ? cardsForDesignStudio(board)
      : ownerHome && typeof cardsForOwnerOrders === "function"
        ? cardsForOwnerOrders(board)
        : cardsOnBoard(board.id);

    // Production Floor copies are flagged so they never appear in the
    // designer's list. Every other card on the Designer Board stays visible.
    if (r === "designer" && !designerHome) {
      cards = cards.filter(c => !c.hiddenFromDesigner);
    }
    if (typeof cardsReadyForBoard === "function") cards = cardsReadyForBoard(cards, board, r);

    // Client board, Designer Board, and the owner's All Orders board:
    // arrange designs by card number, descending
    if (board.clientId || board.name === "Designer Board" || ownerHome) {
      cards = [...cards].sort((a, b) => {
        const numA = parseInt((String(a.id).match(/\d+/) || ["0"])[0], 10);
        const numB = parseInt((String(b.id).match(/\d+/) || ["0"])[0], 10);
        return numB - numA;
      });
    }

    // Apply filters
    const f = Kanban.filter;
    if (f.search) {
      const q = f.search.toLowerCase();
      cards = cards.filter(c => {
        const cl = c.clientId && typeof clientById === "function" ? clientById(c.clientId) : null;
        const people = (c.assignees || []).map(id => (typeof userById === "function" ? userById(id)?.name : "") || "").join(" ");
        const blob = [c.title, c.description, c.id, c.clientName, cl?.name, cl?.code, cl?.contact, cl?.email, cl?.phone, cl?.city, people].join(" ");
        return blob.toLowerCase().includes(q);
      });
    }
    if (f.priority) cards = cards.filter(c => c.priority === f.priority);
    if (f.member) cards = cards.filter(c => (c.assignees || []).includes(f.member));
    if (f.label) cards = cards.filter(c => (c.labels || []).includes(f.label));

    const labelSource = (designerHome || ownerHome) ? cards : DATA.cards.filter(c => c.boardId === board.id);
    const allLabels = [...new Set(labelSource.flatMap(c => c.labels || []))];
    const roleId = (role || "").toLowerCase();
    const isClient = roleId === "client";
    Kanban.boardSubView = "kanban";

    const html = `
      <div class="board-header" style="background:${BOARD_BACKGROUNDS[board.background] || BOARD_BACKGROUNDS.navy};">
        <div class="board-header-main">
          ${(r === "designer" || r === "hod") ? "" : `<button class="btn-ghost board-back" style="color:white;" onclick="Kanban.backToProjects()"><span aria-hidden="true">←</span><span class="board-back-label">Boards</span></button>`}
          <h1 class="board-header-title">${board.icon} ${board.name}</h1>
          <div class="board-header-tools">
            ${isClient ? "" : `<button class="board-star ${board.starred ? "starred" : ""}" onclick="ProjectsView.toggleStar('${board.id}')" aria-label="Star board">★</button>`}
            <button type="button" class="board-settings" ${(ownerHome || (isClient && typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser() && !Session.hasClientPerm("editor"))) ? "hidden" : ""} onclick="Forms.editBoard('${board.id}')" aria-label="Board settings" title="Board settings">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="3"></circle>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div class="board-subnav">
        <div class="board-toolbar">
          <input id="board_search" placeholder="Filter cards..." oninput="BoardView.applyFilter('search', this.value)" value="${f.search}" />
          <select onchange="BoardView.applyFilter('priority', this.value)">
            <option value="">All priorities</option>
            ${["urgent","high","medium","low"].map(p => `<option value="${p}" ${f.priority === p ? "selected" : ""}>${p}</option>`).join("")}
          </select>
          <select onchange="BoardView.applyFilter('member', this.value)">
            <option value="">All members</option>
            ${(board.members || []).map(uid => { const u = userById(uid); return u ? `<option value="${uid}" ${f.member === uid ? "selected" : ""}>${u.name}</option>` : ""; }).join("")}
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
    const kept = BoardView._captureBoardScroll();
    document.getElementById("content").innerHTML = html;
    BoardView._restoreBoardScroll(kept);
    BoardView._watchOwnerMoves();
  },

  // While a board is open, pick up column and order changes made by someone
  // else (the owner dragging a card) and redraw. No page refresh.
  _watchOwnerMoves() {
    if (BoardView._liveTimer) return;
    if (typeof isLiveMode !== "function" || !isLiveMode()) return;
    if (!window.API || !API.cards || !API.cards.placement) return;
    BoardView._liveTimer = setInterval(() => { BoardView._pullOwnerMoves(); }, 1500);
  },
  async _pullOwnerMoves() {
    if (typeof isLiveMode !== "function" || !isLiveMode() || !window.API?.cards?.placement) return;
    if (document.hidden) return;
    if (BoardView._dragCardId || BoardView._touch?.dragging) return;
    if (BoardView._holdLiveUntil && Date.now() < BoardView._holdLiveUntil) return;
    const view = (typeof AppState !== "undefined" && AppState.view) || "";
    if (view !== "kanban" && view !== "boards") return;
    let res;
    try { res = await API.cards.placement(); }
    catch (e) { return; }
    if (BoardView._dragCardId || BoardView._touch?.dragging) return;
    if (BoardView._holdLiveUntil && Date.now() < BoardView._holdLiveUntil) return;
    const rows = (res && res.cards) || [];
    let changed = false;
    for (const row of rows) {
      if (!row || !row.id) continue;
      // Designer and production copies share the real order's database id.
      // Writing this row onto every copy moved the twin onto the same
      // column, so deleting the order left that twin sitting at the top.
      let matches = (DATA.cards || []).filter(c => c && c.dbId === row.id);
      const primary = matches.filter(c => !c.sourceCardId && !(c.labels || []).some(l => String(l).startsWith("handoff:")));
      if (primary.length) matches = primary;
      for (const local of matches) {
        const nextPos = Number(row.position ?? 0);
        const pos = Number.isFinite(nextPos) ? nextPos : 0;
        if (local.status !== row.column_id || local.boardId !== row.board_id || Number(local.position ?? 0) !== pos) {
          local.status = row.column_id;
          local.boardId = row.board_id;
          local.position = pos;
          if (BoardView._orderRank) BoardView._orderRank.delete(local.id);
          changed = true;
        }
      }
    }
    if (changed) AppState.refresh();
  },

  // Rebuilding the board puts the phone scroller back at the first column.
  // Remember where the user was looking and put that view back after the draw.
  _captureBoardScroll() {
    const board = document.querySelector(".kanban");
    if (!board) return null;
    const columns = {};
    document.querySelectorAll(".kanban-col[data-col-id]").forEach(col => {
      const body = col.querySelector(".kanban-col-body");
      if (body) columns[col.dataset.colId] = { top: body.scrollTop, left: body.scrollLeft };
    });
    return {
      left: board.scrollLeft || 0,
      top: board.scrollTop || 0,
      windowY: window.scrollY || document.documentElement.scrollTop || 0,
      columns,
    };
  },

  _restoreBoardScroll(saved) {
    if (!saved) return;
    const apply = () => {
      const board = document.querySelector(".kanban");
      if (!board) return;
      board.style.scrollSnapType = "none";
      board.scrollLeft = saved.left || 0;
      board.scrollTop = saved.top || 0;
      document.querySelectorAll(".kanban-col[data-col-id]").forEach(col => {
        const pos = saved.columns[col.dataset.colId];
        const body = col.querySelector(".kanban-col-body");
        if (!body || !pos) return;
        const top = typeof pos === "number" ? pos : pos.top;
        const left = typeof pos === "number" ? 0 : pos.left;
        if (top) body.scrollTop = top;
        if (left) body.scrollLeft = left;
      });
      if (saved.windowY) window.scrollTo(0, saved.windowY);
      BoardView._scrollCardIntoColumn(BoardView._revealCardId);
    };
    apply();
    requestAnimationFrame(apply);
    clearTimeout(BoardView._scrollRestoreTimer);
    BoardView._scrollRestoreTimer = setTimeout(() => {
      const board = document.querySelector(".kanban");
      if (!board) return;
      board.style.scrollSnapType = "";
      board.scrollLeft = saved.left || 0;
      board.scrollTop = saved.top || 0;
      requestAnimationFrame(() => {
        board.scrollLeft = saved.left || 0;
        board.scrollTop = saved.top || 0;
      });
    }, 60);
  },

  // ---------- PHASE VISIBILITY RULES ----------
  // Matched by normalized column NAME (not ID) since every board generates
  // its own copy of these columns with different UUIDs - confirmed against
  // live data (e.g. "Sent to Customer" has a different column_id on every
  // client's board).
  //
  // This is a pure DISPLAY rule only: a card's real status/column_id,
  // board_id, activity history, comments, attachments, and dbId are never
  // touched here - only which columns render for the current viewer.
  // Recomputed fresh from persistent column/card data on every render, so
  // it's automatically correct after refresh, logout/login, or role switch
  // without any localStorage/session caching.
  ROLE_HIDDEN_PHASE_NAMES: {
    // Designer work ends at Order Confirmed. Production, shipping, and
    // delivery belong to the teams that take the order after she confirms.
  },

  _normalizePhaseName(name) {
    return (name || "").replace(/[^\p{L}\p{N}\s]/gu, "").trim().toLowerCase();
  },

  // Column titles are stored with a leading emoji (🆕 New Design Request).
  // On the board they read as a numbered step: "1 New Design Request".
  _plainColumnName(name) {
    return String(name || "")
      .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu, "")
      .replace(/\s+/g, " ")
      .trim();
  },

  _columnStepLabel(name, index) {
    const plain = BoardView._plainColumnName(name);
    const step = Number(index) + 1;
    return plain ? `${step} ${plain}` : String(step);
  },

  isColumnHiddenForRole(col, role, columns) {
    // Once Queue, CAD, Wax, and the other product steps exist, the old
    // single Production column is only a leftover. Hide it when it is empty
    // so the client sees each product step on its own.
    if (col && BoardView._normalizePhaseName(col.name) === "production" && (columns || []).some(c => BoardView._normalizePhaseName(c.name) === "cad")) {
      const board = (DATA.boards || []).find(b => (b.columns || []).some(c => c.id === col.id));
      const occupied = (DATA.cards || []).some(card => card.boardId === board?.id && card.status === col.id && !card.archived);
      if (!occupied) return true;
    }
    if ((role || "").toLowerCase() === "designer" && typeof columnIsAfterOrderConfirm === "function" && columnIsAfterOrderConfirm(columns, col)) {
      return true;
    }
    const hidden = BoardView.ROLE_HIDDEN_PHASE_NAMES[role];
    if (!hidden) return false;
    return hidden.includes(BoardView._normalizePhaseName(col.name));
  },

  renderSubView(board, cards, role) {
    // Applied once here (not per-view) so Kanban/List/Calendar all stay
    // consistent - a card in a role-hidden phase shouldn't reappear just
    // by switching view mode.
    const hiddenColIds = new Set(
      board.columns.filter(col => BoardView.isColumnHiddenForRole(col, role, board.columns)).map(col => col.id)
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
    // shouldn't see this phase at all - a card sitting in a hidden column
    // simply won't render anywhere, satisfying "disappears until it
    // reaches a visible phase again" without needing per-card reassignment.
    const isClient = (role || "").toLowerCase() === "client";
    let visibleColumns = (board.columns || []).filter(col => !BoardView.isColumnHiddenForRole(col, role, board.columns));
    // Order Confirmed is the designer's last step. On Hold and Cancelled
    // stay available, and the confirm column is placed at the end.
    if ((role || "").toLowerCase() === "designer" && typeof isOrderConfirmedPhase === "function") {
      const earlier = [];
      const confirm = [];
      visibleColumns.forEach(col => (isOrderConfirmedPhase(col.name) ? confirm : earlier).push(col));
      visibleColumns = earlier.concat(confirm);
    }
    const zoom = BoardView.pipelineCount();
    BoardView._healCardColumns(board, cards);
    return `
      <div class="kanban kanban-cols-${zoom}" id="kanban_${board.id}">
        ${visibleColumns.map((col, idx) => {
          const colCards = cards.filter(c => c.status === col.id);
          colCards.sort((a, b) => BoardView._columnCompare(board, a, b));
          return BoardView.renderColumn(board, col, idx, colCards, role);
        }).join("")}
        ${(isClient && typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser() && !Session.hasClientPerm("editor")) ? "" : `
        <div class="kanban-col-new" onclick="Forms.newColumn('${board.id}')">
          <div style="font-size:22px;color:var(--color-text-muted);">+</div>
          <div style="font-size:12px;color:var(--color-text-muted);margin-top:4px;">Add list</div>
        </div>`}
      </div>
      <div class="kanban-zoom" role="group" aria-label="Zoom board">
        <button type="button" onclick="BoardView.zoomOut()" ${zoom >= 3 ? "disabled" : ""} aria-label="Zoom out" title="Zoom out">−</button>
        <button type="button" onclick="BoardView.zoomIn()" ${zoom <= 1 ? "disabled" : ""} aria-label="Zoom in" title="Zoom in">+</button>
      </div>
    `;
  },

  async removeBoardMember(boardId, userId) {
    const board = getBoard(boardId);
    if (!board) return;
    if ((AppState.role || "").toLowerCase() !== "owner") {
      showToast("Only the owner can remove a board member");
      return;
    }
    const u = typeof userById === "function" ? userById(userId) : null;
    if (!confirm(`Remove ${u?.name || "this member"} from this board?`)) return;
    const previous = board.members || [];
    board.members = previous.filter(id => id !== userId);
    if (isLiveMode() && isUuid(boardId) && isUuid(userId)) {
      try {
        await API.boards.removeMember(boardId, userId);
      } catch (e) {
        board.members = previous;
        showToast("Could not remove that member. Please try again.");
        AppState.refresh();
        return;
      }
    }
    showToast(`✓ ${u?.name || "Member"} removed`);
    AppState.refresh();
  },

  renderColumn(board, col, idx, cards, role) {
    const isOwner = (role === "owner" || (typeof AppState !== "undefined" && (AppState.role === "owner" || AppState.role === "admin")));
    const hideBusiness = (role || "").toLowerCase() === "designer";
    const wipBreached = col.wipLimit && cards.length > col.wipLimit;
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    const isClientSubUser = !!(board.clientId && typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser());
    const viewOnlyMember = isClientSubUser && !Session.hasClientPerm("editor");
    const lockedSteps = typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(board);
    const canAddCard = !viewOnlyMember;
    const stepLabel = escapeHtml(BoardView._columnStepLabel(col.name, idx));
    return `
      <div class="kanban-col" draggable="${coarse || lockedSteps || viewOnlyMember ? "false" : "true"}" data-col-id="${col.id}"
           ${viewOnlyMember ? "" : `ondragstart="BoardView.colDragStart(event,'${col.id}')"`}
           ondragover="event.preventDefault();this.classList.add('dragover');"
           ondragleave="this.classList.remove('dragover')"
           ondrop="BoardView.colDrop(event,'${col.id}')">
        <div class="kanban-col-header">
          <div class="kanban-col-name"${lockedSteps || viewOnlyMember ? "" : ` ondblclick="BoardView.renameColumn('${board.id}','${col.id}')"`}>${stepLabel}</div>
          <div class="kanban-col-count ${wipBreached ? 'wip-breached' : ''}" title="${col.wipLimit ? cards.length + '/' + col.wipLimit + ' (WIP limit)' : cards.length + ' cards'}">${cards.length}${col.wipLimit ? '/' + col.wipLimit : ''}</div>
          ${lockedSteps || viewOnlyMember ? "" : `<button class="kanban-col-menu" onclick="BoardView.showColumnMenu(event,'${board.id}','${col.id}')">⋯</button>`}
        </div>
        <div class="kanban-col-top"
             ondragover="BoardView.cardDragOverTop(event)"
             ondrop="BoardView.cardDrop(event,'${col.id}',0)">
        ${Kanban.composerColId === col.id ? `
          <div class="kanban-col-composer" style="background:#f8fafc;padding:12px;border-radius:10px;border:1px solid #cbd5e1;box-shadow:0 4px 12px rgba(15,23,42,0.08);margin-bottom:10px;">
            <div style="font-size:11px;font-weight:700;color:#475569;margin-bottom:5px;text-transform:uppercase;letter-spacing:0.5px;">✨ New Card / Order</div>
            <input id="composer_${col.id}"
                   placeholder="Card Title * (e.g. Solitaire Diamond Ring)"
                   style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:13px;font-weight:600;margin-bottom:6px;box-sizing:border-box;"
                   onkeydown="BoardView.composerKey(event,'${col.id}')" />
            
            ${hideBusiness ? "" : `<select id="composer_client_${col.id}" style="width:100%;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;margin-bottom:6px;background:#fff;color:#0f172a;box-sizing:border-box;">
              <option value="">${lockedSteps ? "Choose a client *" : "🏢 Client: Internal / Workshop"}</option>
              ${(DATA.clients || []).map(cl => `<option value="${cl.id}">👤 ${escapeHtml(cl.name)} (${escapeHtml(cl.code)})</option>`).join("")}
            </select>`}

            <textarea id="composer_desc_${col.id}"
                      rows="2"
                      placeholder="Description / requirements / notes for craftsmen..."
                      style="width:100%;padding:6px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;resize:vertical;margin-bottom:8px;box-sizing:border-box;"
                      onkeydown="if(event.key==='Enter' && event.ctrlKey){event.preventDefault();BoardView.submitComposer('${col.id}');}"></textarea>

            <div class="composer-meta">
              ${isOwner ? `
              <div class="composer-budget">
                <span class="composer-budget-icon" aria-hidden="true">💰</span>
                <input id="composer_budget_${col.id}"
                       type="number"
                       placeholder="Price / Budget ($)"
                       onkeydown="if(event.key==='Enter'){event.preventDefault();BoardView.submitComposer('${col.id}');}" />
              </div>
              ` : ""}
              <input id="composer_due_${col.id}"
                     class="composer-due"
                     type="date"
                     min="${todayISODate()}"
                     title="Due date, today or later" />
            </div>

            ${voiceCaptureBoxHTML()}
            ${cardAttachBoxHTML()}

            <div class="composer-actions">
              <button class="btn btn-sm btn-primary" onclick="BoardView.submitComposer('${col.id}')">Add Card</button>
              <button type="button" class="btn btn-sm composer-close" onclick="BoardView.closeComposer()">Cancel</button>
              <button type="button" class="btn btn-sm composer-full" onclick="BoardView.closeComposer({keepFiles:true});${lockedSteps ? `Forms.newClientOrderCard('${col.id}','${board.id}',{ownerOrder:true})` : `Forms.newCard('${col.id}','${board.id}',{keepFiles:true})`}" title="Open the full form">Full form</button>
            </div>
          </div>
        ` : (canAddCard ? `
          <button class="kanban-col-add" onclick="${board.clientId ? `Forms.newClientOrderCard('${col.id}','${board.id}')` : `BoardView.openComposer('${col.id}')`}">+ Add a card</button>
        ` : "")}
        </div>
        <div class="kanban-col-body"
             ondragover="BoardView.cardDragOver(event,'${col.id}')"
             ondragleave="BoardView.cardDragLeave(event)"
             ondrop="BoardView.cardDrop(event,'${col.id}')">
          ${cards.map(c => BoardView.renderCard(c, role)).join("")}
          ${cards.length === 0 ? `<div style="color:#bbb;font-size:11px;text-align:center;padding:10px;">${(role || "").toLowerCase() === "designer" && typeof isOrderConfirmedPhase === "function" && isOrderConfirmedPhase(col.name) ? "Drop a design here to confirm the order. Your work ends at this step." : "Drop cards here"}</div>` : ""}
        </div>
      </div>
    `;
  },

  // All Orders is a view. A new card is saved on that client's own board,
  // in the step the owner picked, so it shows up here on the next draw.
  _clientOrderBoard(clientId) {
    return (DATA.boards || []).find(b =>
      b && !b.archived && b.clientId === clientId
      && !(typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(b))
    ) || null;
  },
  async _createClientOrderBoard(clientId) {
    const cl = typeof clientById === "function" ? clientById(clientId) : null;
    const name = `${cl?.name || "Client"} Board`;
    const description = `Every order for ${cl?.name || "this client"}`;
    const phases = (typeof CLIENT_ORDER_PHASES !== "undefined" ? CLIENT_ORDER_PHASES : (typeof OWNER_ORDER_PHASES !== "undefined" ? OWNER_ORDER_PHASES : []))
      .map(p => ({ name: p.name, color: p.color }));
    if (isLiveMode()) {
      try {
        const row = await API.boards.create({
          name, description,
          icon: "📦", background: "navy", color: "#2563eb",
          visibility: "public", clientId,
          columns: phases,
        });
        const full = await API.boards.get(row.id);
        const board = {
          id: full.id, name: full.name, description: full.description, icon: full.icon,
          background: full.background, color: full.color, starred: false, archived: false,
          visibility: full.visibility, createdAt: (full.created_at || "").slice(0, 10),
          members: (full.members || []).map(m => m.user_id),
          clientId: full.client_id || clientId,
          columns: (full.columns || []).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
            .map(c => ({ id: c.id, name: c.name, color: c.color, wipLimit: c.wip_limit })),
        };
        DATA.boards.push(board);
        if (typeof persistClientBoardLink === "function") persistClientBoardLink(board.id, clientId);
        return board;
      } catch (e) {
        showToast("Could not create an order board for that client");
        return null;
      }
    }
    const uid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const board = {
      id: "board_" + uid,
      name, clientId, description,
      icon: "📦", background: "navy", color: "#2563eb",
      starred: false, archived: false, visibility: "public",
      createdAt: new Date().toISOString().slice(0, 10),
      members: [],
      columns: phases.map((p, i) => ({ id: `phase_${i}_${uid}`, name: p.name, color: p.color, wipLimit: null })),
    };
    DATA.boards.push(board);
    if (typeof persistClientBoardLink === "function") persistClientBoardLink(board.id, clientId);
    return board;
  },
  // Put the All Orders step onto the client's board when that board does
  // not have it yet, so a move or a new card can land there.
  async _addOwnerStep(board, ownerColId) {
    if (!board) return null;
    const already = typeof ownerOrdersHomeColumn === "function"
      ? ownerOrdersHomeColumn({ boardId: board.id }, ownerColId)
      : null;
    if (already) return already;
    const main = typeof getOwnerOrdersBoard === "function" ? getOwnerOrdersBoard() : null;
    const step = (main?.columns || []).find(col => col.id === ownerColId);
    if (!step) return (board.columns || [])[0]?.id || null;
    board.columns = board.columns || [];
    const ownerIndex = (main.columns || []).findIndex(col => col.id === ownerColId);
    let insertAt = board.columns.length;
    if (ownerIndex >= 0 && typeof normalizeBoardColumnName === "function") {
      const later = (main.columns || []).slice(ownerIndex + 1).map(col => normalizeBoardColumnName(col.name));
      const idx = board.columns.findIndex(col => later.includes(normalizeBoardColumnName(col.name)));
      if (idx >= 0) insertAt = idx;
    }
    if (isLiveMode() && isUuid(board.id)) {
      try {
        const row = await API.boards.columns.add(board.id, { name: step.name, color: step.color || "#6b7280" });
        const created = { id: row.id, name: row.name || step.name, color: row.color || step.color, wipLimit: null };
        board.columns.splice(insertAt, 0, created);
        if (insertAt < board.columns.length - 1) BoardView._persistColumnOrder(board);
        return created.id;
      } catch (e) {
        showToast("Could not add that step on the client's board");
        return null;
      }
    }
    const id = "oo-step-" + Date.now().toString(36);
    board.columns.splice(insertAt, 0, { id, name: step.name, color: step.color || "#6b7280", wipLimit: null });
    return id;
  },
  async _ownerOrderTarget(clientId, ownerColId) {
    let board = BoardView._clientOrderBoard(clientId);
    if (!board) board = await BoardView._createClientOrderBoard(clientId);
    if (!board) return null;
    let columnId = typeof ownerOrdersHomeColumn === "function"
      ? ownerOrdersHomeColumn({ boardId: board.id }, ownerColId)
      : null;
    if (!columnId) columnId = await BoardView._addOwnerStep(board, ownerColId);
    if (!columnId) return null;
    return { board, columnId };
  },
  async _homeColumnForOwnerMove(card, ownerColId) {
    let columnId = typeof ownerOrdersHomeColumn === "function" ? ownerOrdersHomeColumn(card, ownerColId) : null;
    if (columnId) return columnId;
    return BoardView._addOwnerStep(getBoard(card.boardId), ownerColId);
  },
  _paintOwnerBoard() {
    const view = typeof getBoard === "function" ? getBoard(Kanban.currentBoardId) : null;
    if (typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(view) && typeof AppState !== "undefined") {
      AppState.refresh();
    }
  },

  // ---------- Inline quick-add composer ----------
  openComposer(colId) {
    if (typeof Forms !== "undefined") {
      if (Forms.clearPendingVoices) Forms.clearPendingVoices();
      if (Forms.clearPendingFiles) Forms.clearPendingFiles();
    }
    Kanban.composerColId = colId;
    AppState.refresh();
    setTimeout(() => {
      const ta = document.getElementById('composer_' + colId);
      if (ta) ta.focus();
    }, 0);
  },

  closeComposer(opts) {
    const keepFiles = !!(opts && opts.keepFiles);
    Kanban.composerColId = null;
    if (!keepFiles && typeof Forms !== "undefined") {
      if (Forms.clearPendingVoices) Forms.clearPendingVoices();
      if (Forms.clearPendingFiles) Forms.clearPendingFiles();
    }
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
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    const titleEl = document.getElementById('composer_' + colId);
    if (!titleEl || !titleEl.value.trim()) {
      showToast("Card title is required");
      titleEl?.focus();
      return;
    }
    const board = getBoard(Kanban.currentBoardId);
    const title = titleEl.value.trim();
    const clientEl = document.getElementById('composer_client_' + colId);
    const descEl = document.getElementById('composer_desc_' + colId);
    const budgetEl = document.getElementById('composer_budget_' + colId);
    const dueEl = document.getElementById('composer_due_' + colId);
    const clientId = clientEl ? clientEl.value.trim() || null : null;
    const description = descEl ? descEl.value.trim() : "";
    const budget = budgetEl && budgetEl.value ? parseFloat(budgetEl.value) || 0 : 0;
    const dueDate = dueEl && dueEl.value ? dueEl.value : null;
    if (dueDateIsPast(dueDate)) {
      showToast("Due date cannot be before today");
      dueEl?.focus();
      return;
    }
    const clientObj = clientId ? (typeof clientById === "function" ? clientById(clientId) : null) : null;
    const clientName = clientObj?.name || "Internal";
    const onOwner = typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(board);
    let targetBoard = board;
    let targetCol = colId;
    if (onOwner) {
      if (!clientId) {
        showToast("Choose the client for this order");
        clientEl?.focus();
        return;
      }
      const target = await BoardView._ownerOrderTarget(clientId, colId);
      if (!target) {
        showToast("Could not place this order on the client's board");
        return;
      }
      targetBoard = target.board;
      targetCol = target.columnId;
    }

    // LIVE MODE - persist to Supabase, then add the real row locally
    if (isLiveMode()) {
      if (!isUuid(targetBoard.id) || !isUuid(targetCol)) {
        showToast("Could not save this card on that board");
        return;
      }
      try {
        const row = await API.cards.create({
          boardId: targetBoard.id,
          columnId: targetCol,
          title,
          description,
          clientId,
          priority: "medium",
          metal: "14k",
          budget,
          dueDate,
          icon: targetBoard.icon || "💎",
        });
        const local = mapApiCardToLocal(row);
        const clientSubmitted = String((typeof Session !== "undefined" && Session.role && Session.role()) || "").toLowerCase() === "client";
        const destCol = (targetBoard.columns || []).find(c => c.id === targetCol);
        const needsApproval = clientSubmitted || (typeof columnIsNewDesignRequest === "function" && columnIsNewDesignRequest(destCol?.name));
        if (needsApproval) {
          local.approvalStatus = "pending";
          if (window.API?.cards?.update && row.id) {
            try {
              await API.cards.update(row.id, { approval_status: "pending", _activity: "card_submitted" });
            } catch (e) {
              console.warn("[Board] Could not persist initial approval_status", e);
            }
          }
        }
        local.description = description;
        local.clientId = clientId;
        local.clientName = clientName;
        local.budget = budget;
        local.dueDate = dueDate;
        if (local.position == null) local.position = topPositionForColumn(targetBoard.id, targetCol);
        const voiceBlobs = (typeof Forms !== "undefined" && Forms.takeVoiceBlobs) ? Forms.takeVoiceBlobs() : [];
        let voiceNote = "";
        if (voiceBlobs.length && typeof Forms !== "undefined" && Forms._applyVoices) {
          try {
            const failedVoices = await Forms._applyVoices(local, voiceBlobs);
            if (failedVoices) voiceNote = " Some voice messages could not be saved.";
          } catch (voiceErr) {
            voiceNote = " Voice note could not be saved.";
          }
        }
        const pendingFiles = (typeof Forms !== "undefined" && Forms._pendingAttachments) || [];
        let fileNote = "";
        if (pendingFiles.length && typeof Forms !== "undefined" && Forms._applyAttachments) {
          const failedFiles = await Forms._applyAttachments(local, pendingFiles);
          fileNote = failedFiles
            ? " Some files could not be saved."
            : ` ${pendingFiles.length} file${pendingFiles.length === 1 ? "" : "s"} attached.`;
          Forms.clearPendingFiles();
        }
        DATA.cards.push(local);
        showToast(`✓ ${row.code || "Card"} saved${voiceNote}${fileNote}`);
        Kanban.composerColId = null;
        AppState.refresh();
        return;
      } catch (e) {
        showToast("✗ Could not save card: " + e.message);
        if (e.status === 401 && window.Auth?.recoverOrLogin) Auth.recoverOrLogin();
        return;
      }
    }

    // PROTOTYPE MODE - in-memory only
    const voiceBlobs = (typeof Forms !== "undefined" && Forms.takeVoiceBlobs) ? Forms.takeVoiceBlobs() : [];
    const voiceNotes = voiceBlobs.map((blob, i) => ({
      name: "Voice " + (i + 1),
      url: URL.createObjectURL(blob),
      fileId: null,
    }));
    const pendingFiles = (typeof Forms !== "undefined" && Forms._pendingAttachments) ? Forms._pendingAttachments.slice() : [];
    const prefix = (targetBoard.name || "CARD").split(/[\s-]/)[0].slice(0, 3).toUpperCase();
    const card = {
      id: prefix + "-" + (500 + DATA.cards.length),
      boardId: targetBoard.id, title, clientId, clientName,
      status: targetCol, priority: "medium", metal: "14k", icon: targetBoard.icon || "📋",
      labels: [], assignees: [], opportunity: 0, budget, dueDate,
      createdAt: new Date().toISOString().slice(0, 10), description, diamondType: "-", gemstone: "-", size: "-",
      estimateHrs: 0, comments: [], attachments: [], checklists: [], watchers: [], archived: false,
      activity: [{ time: "just now", text: "Card created" }],
      position: topPositionForColumn(targetBoard.id, targetCol),
      voiceNotes,
      voiceNote: voiceNotes[0]?.url || null,
      approvalStatus: String((typeof Session !== "undefined" && Session.role && Session.role()) || "").toLowerCase() === "client" ? "pending" : null,
    };
    if (typeof Forms !== "undefined" && Forms._applyAttachments) {
      await Forms._applyAttachments(card, pendingFiles);
      Forms.clearPendingFiles();
    }
    DATA.cards.push(card);
    showToast(pendingFiles.length ? `✓ ${card.id} added. ${pendingFiles.length} file${pendingFiles.length === 1 ? "" : "s"} attached.` : `✓ ${card.id} added`);
    Kanban.composerColId = null;
    AppState.refresh();
  },

  renderCard(c, role, opts = {}) {
    const priority = (c.priority || (c.labels && c.labels[0]) || "MEDIUM").toUpperCase();

    const priorityClass =
      priority === "URGENT" ? "urgent" :
      priority === "HIGH" ? "high" :
      priority === "LOW" ? "low" : "medium";

    const category =
      c.category ||
      (c.labels && c.labels[1]) ||
      (c.labels && c.labels[0] !== priority ? c.labels[0] : null);

    const checklistDone = c.checklist?.done ?? (c.checklists ? c.checklists.flatMap(x => x.items||[]).filter(i => i.done).length : 0);
    const checklistTotal = c.checklist?.total ?? (c.checklists ? c.checklists.flatMap(x => x.items||[]).length : 0);
    const commentsCount = c.comments?.length ?? 0;
    const voiceCount = cardVoiceList(c).length;
    const hasVoiceNote = voiceCount > 0;

    const jewelleryIcon = c.icon || "💍";

    const hideBusiness = (role || "").toLowerCase() === "designer";
    const clientObj = c.clientId ? (typeof clientById === "function" ? clientById(c.clientId) : null) : null;
    const clientDisplayName = hideBusiness
      ? ""
      : (clientObj?.name || (c.clientName && c.clientName !== "Internal" ? c.clientName : (c.clientId ? (typeof clientLabel === "function" ? clientLabel(c.clientId) : "Client") : "Internal")));
    const clientNo = hideBusiness
      ? ""
      : (clientObj?.code || c.clientCode || (/^\d+$/.test(String(clientDisplayName || "").trim()) ? String(clientDisplayName).trim() : ""));
    const isInternal = !clientObj && (!c.clientId || c.clientName === "Internal");

    const specs = [];
    if (c.metal) specs.push(`🟡 ${metalLabel(c.metal)}`);
    if (c.diamondType && c.diamondType !== "-" && c.diamondType !== "None") specs.push(`💎 ${c.diamondType}`);
    if (c.gemstone && c.gemstone !== "-" && c.gemstone !== "None") specs.push(`✨ ${c.gemstone}`);
    if (c.size && c.size !== "-" && c.size !== "Standard") specs.push(`📏 ${c.size}`);
    if (category && !specs.includes(category)) specs.push(category);

    // Multi-photo support
    const cardPhotos = (() => {
      const fromAttachments = (c.attachments || [])
        .filter(a => a.type === "image" && (a.dataUrl || a.url || a.fileUrl))
        .map(a => a.dataUrl || a.url || a.fileUrl);
      const list = c.coverImage ? [c.coverImage, ...fromAttachments] : fromAttachments;
      return [...new Set(list)];
    })();
    const totalAttachments = (c.attachments || []).length + (c.coverImage ? 1 : 0);
    const isOwner = (role === "owner" || (typeof AppState !== "undefined" && (AppState.role === "owner" || AppState.role === "admin")) || (typeof Session !== "undefined" && Session.roleId && (Session.roleId() === "owner" || Session.roleId() === "admin")));
    const priceVal = cardPriceAmount(c);

    const isOverdue = c.dueDate && isBeforeToday(c.dueDate);
    const dueShort = (() => {
      if (!c.dueDate) return "";
      const dt = parseAppDate(c.dueDate);
      if (!dt) return fmtDate(c.dueDate);
      return dt.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    })();
    const hasDesc = !!(c.description && c.description.trim());
    const ownerFacts = c._ownerView ? BoardView.ownerCardFacts(c) : "";
    const peopleHtml = (c.assignees || []).slice(0, 2).map(uid => {
      const u = typeof userById === "function" ? userById(uid) : null;
      if (!u) return "";
      const initials = (typeof userInitialsForView === "function" ? userInitialsForView(uid) : null) || u.initials || String(u.name || "?").slice(0, 2).toUpperCase();
      const color = (typeof userColorForView === "function" ? userColorForView(uid) : null) || u.color || "#0ea5e9";
      return `<span class="kcard-avatar" title="${esc(u.name || "")}" style="background:${color}">${esc(initials)}</span>`;
    }).filter(Boolean).join("");
    const viewOnlyMember = typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser() && !Session.hasClientPerm("editor");
    const coarsePointer = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    const lockDrag = !!opts.static || c._mirrored || viewOnlyMember;
    const showPrice = priceVal > 0 && (isOwner || !!opts.showPrice);
    const canResubmit = c.approvalStatus === "rejected"
      && (role === "client" || (typeof AppState !== "undefined" && AppState.role === "client"))
      && !viewOnlyMember;

    return `
      <div class="kcard" draggable="${lockDrag || coarsePointer ? "false" : "true"}" data-card-id="${c.id}"
           ${lockDrag ? "" : `ondragstart="BoardView.cardDragStart(event,'${c.id}')"`}
           ${lockDrag ? "" : `ontouchstart="BoardView.touchDragStart(event,'${c.id}')"`}
           ondragend="BoardView.cardDragEnd(event)"
           onclick="${canResubmit ? `Forms.editAndResubmitOrder('${c.id}')` : `BoardView.openCardDetail('${c.id}','${role}')`}"
           style="
             background:#fff;
             border-radius:12px;
             flex-shrink:0;
             height:auto;
             box-shadow:0 1px 3px rgba(15,23,42,0.08), 0 1px 2px rgba(15,23,42,0.04);
             border:${c.approvalStatus === 'rejected' ? '2px solid var(--color-danger)' : '1px solid #e2e8f0'};
             ${c._mirrored ? "opacity:0.85;" : ""}
             overflow:hidden;
             transition:box-shadow 0.2s ease, transform 0.15s ease;
             display:flex;
             flex-direction:column;
           "
           onmouseover="this.style.boxShadow='0 6px 18px rgba(15,23,42,0.12)';this.style.transform='translateY(-2px)'"
           onmouseout="this.style.boxShadow='0 1px 3px rgba(15,23,42,0.08), 0 1px 2px rgba(15,23,42,0.04)';this.style.transform='none'">

        ${c._mirrored ? `<div style="font-size:10.5px;font-weight:700;text-align:center;padding:4px 8px;background:var(--color-surface-2);color:var(--color-text-muted);">👁 View only - managed on ${esc((typeof getBoard === "function" && getBoard(c._realBoardId)?.name) || "another board")}</div>` : ""}
        ${c.approvalStatus === 'rejected' ? `<div style="font-size:11px;font-weight:700;text-align:center;padding:5px 8px;background:var(--color-danger-soft, #fdecea);color:var(--color-danger);">❌ Not approved${c.rejectionReason ? ' - ' + esc(c.rejectionReason) : ''}${canResubmit ? ' · tap to edit &amp; resubmit' : ''}</div>` : ""}

        <!-- COVER IMAGE (Clean, edge-to-edge at top) -->
        ${cardPhotos[0] ? `
          <div class="kcard-cover" style="
            width:100%;
            height:145px;
            background:#f1f5f9;
            overflow:hidden;
            position:relative;
          ">
            <img src="${cardPhotos[0]}" alt="${esc(c.title || c.id)}" draggable="false" style="width:100%;height:145px;object-fit:cover;display:block;pointer-events:none;-webkit-user-drag:none;" onerror="this.parentElement.style.display='none'" />
          </div>
        ` : ""}

        <!-- CARD CONTENT AREA -->
        <div class="kcard-body" style="padding:10px 12px 10px;display:flex;flex-direction:column;gap:6px;flex:1;">
          <!-- Title / Description -->
          <div class="kcard-main">
            <div class="kcard-copy">
              <div class="kcard-numbers">
                <span class="kcard-number" title="Card number">${esc(c.id)}</span>
                ${clientNo ? `<span class="kcard-client-no" title="Client number">${esc(clientNo)}</span>` : ""}
              </div>
              <div class="kcard-title">${esc(c.title || "Untitled Card")}</div>
              ${c._realBoardId ? `<div class="kcard-board-name">${esc((typeof getBoard === "function" && getBoard(c._realBoardId)?.name) || "")}</div>` : ""}
              ${c.description && c.description.trim() !== (c.title || '').trim() ? `
                <div class="kcard-desc">${esc(c.description)}</div>
              ` : ""}
            </div>
          </div>

          <!-- Subtle meta line: ID · Client · Metal -->
          <div class="kcard-specs">
            ${clientDisplayName && clientDisplayName !== "Internal" && clientDisplayName !== clientNo ? `<span>👤 ${esc(clientDisplayName)}</span>` : ""}
            ${c.metal ? `${clientDisplayName && clientDisplayName !== "Internal" && clientDisplayName !== clientNo ? `<span class="kcard-spec-dot">·</span>` : ""}<span>🟡 ${esc(metalLabel(c.metal))}</span>` : ""}
          </div>
          ${ownerFacts ? `<div class="kcard-owner-facts">${ownerFacts}</div>` : ""}

          <!-- Bottom / Footer Row (Like Image 1: ☰, 💬 1, 📎 2) -->
          <div class="kcard-foot">
            <!-- Left icons: ☰, 💬, 📎 -->
            <div class="kcard-foot-icons">
              ${hasDesc ? `
                <span title="Has description" style="display:inline-flex;align-items:center;color:#64748b;">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <line x1="3" y1="6" x2="21" y2="6"></line>
                    <line x1="3" y1="12" x2="21" y2="12"></line>
                    <line x1="3" y1="18" x2="16" y2="18"></line>
                  </svg>
                </span>
              ` : ""}

              ${commentsCount > 0 ? `
                <span title="${commentsCount} comments" style="display:inline-flex;align-items:center;gap:3px;font-weight:600;color:#64748b;">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                  </svg>
                  <span>${commentsCount}</span>
                </span>
              ` : ""}

              ${totalAttachments > 0 ? `
                <span title="${totalAttachments} attachments" style="display:inline-flex;align-items:center;gap:3px;font-weight:600;color:#64748b;">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path>
                  </svg>
                  <span>${totalAttachments}</span>
                </span>
              ` : ""}

              ${checklistTotal > 0 ? `
                <span title="${checklistDone}/${checklistTotal} items completed" style="display:inline-flex;align-items:center;gap:2px;font-weight:600;color:${checklistDone === checklistTotal ? '#10b981' : '#64748b'};">
                  <span>☑</span><span>${checklistDone}/${checklistTotal}</span>
                </span>
              ` : ""}

              ${hasVoiceNote ? `
                <span onclick="event.stopPropagation(); BoardView.playCardVoice('${c.id}', 0)" title="${voiceCount === 1 ? "Play voice message" : voiceCount + " voice messages"}" style="cursor:pointer;color:var(--color-primary);font-weight:700;">▶ 🎤${voiceCount > 1 ? " " + voiceCount : ""}</span>
              ` : ""}
            </div>

            <!-- Right icons: Due date & Owner Price -->
            <div class="kcard-foot-side">
              ${c.dueDate ? `
                <span class="kcard-due ${isOverdue ? "is-overdue" : ""}">
                  <svg class="kcard-due-ico" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v5l3 2"/></svg>
                  <span class="kcard-due-full">📅 ${fmtDate(c.dueDate)}</span>
                  <span class="kcard-due-short">${esc(dueShort)}</span>
                </span>
              ` : ""}

              ${showPrice ? `
                <span class="kcard-price${isOwner ? " owner-only-inline" : ""}" title="${isOwner ? "Order Budget / Price (Click to edit)" : "Order price"}" ${isOwner ? `onclick="event.stopPropagation(); BoardView.quickSetBudget('${c.id}')"` : ""}>
                  💰 ${inr(priceVal)}
                </span>
              ` : ""}
              ${peopleHtml ? `<span class="kcard-people">${peopleHtml}</span>` : ""}
            </div>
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
            const prio = priorityToken(c.priority);
            const labelHtml = (c.labels || []).map(l => {
              const cls = String(l || "").toLowerCase().replace(/[^a-z0-9_-]/g, "");
              return `<span class="label-pill ${cls}">${esc(l)}</span>`;
            }).join("");
            const clientBit = (role || "").toLowerCase() === "designer" ? "" : ` · ${esc(c.clientName || "")}`;
            return `<tr onclick="BoardView.openCardDetail('${esc(c.id)}','${esc(role)}')" style="cursor:pointer;">
              <td>
                <div style="display:flex;align-items:center;gap:10px;">
                  <div style="font-size:22px;">${esc(c.icon || "")}</div>
                  <div>
                    <strong>${esc(c.title || "Untitled")}</strong>
                    <div style="font-size:11px;color:var(--color-text-muted);">${esc(c.id)}${clientBit}</div>
                  </div>
                </div>
              </td>
              <td><span class="status-pill" style="background:${col?.color || "#6b7280"}22;color:${col?.color || "#6b7280"};">${esc(col?.name || c.status || "")}</span></td>
              <td><span class="kcard-cover-prio prio-${prio}" style="position:static;">${esc(prio.toUpperCase())}</span></td>
              <td><div class="kcard-assignees">${(c.assignees || []).map(uid => { const u = userById(uid); return u ? `<div class="kcard-avatar" style="background:${u.color}">${esc(u.initials)}</div>` : ""; }).join("")}</div></td>
              <td><div class="kcard-labels">${labelHtml}</div></td>
              <td>${fmtDate(c.dueDate)}</td>
              <td><button class="btn btn-sm" onclick="event.stopPropagation();BoardView.openCardDetail('${esc(c.id)}','${esc(role)}')">Open</button></td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    `;
  },

  // ---------- CALENDAR VIEW ----------
  renderCalendarView(board, cards, role) {
    const validCards = (cards || []).filter(c => c.dueDate && !c._mirrored && !c.id.endsWith("-DES"));
    if (typeof Calendar !== "undefined") {
      const today = Calendar._localToday ? Calendar._localToday() : { year: new Date().getFullYear(), month: new Date().getMonth() };
      const year = (Calendar.currentYear != null) ? Calendar.currentYear : today.year;
      const month = (Calendar.currentMonth != null) ? Calendar.currentMonth : today.month;
      const monthName = new Date(year, month, 1).toLocaleString('en-US', { month: 'long' });

      return `
        <div style="background:var(--color-surface);border:1px solid var(--color-border);border-radius:12px;overflow:hidden;box-shadow:var(--shadow-sm);margin-top:6px;">
          <div style="padding:14px 18px;border-bottom:1px solid var(--color-border);background:var(--color-surface-2);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <button class="btn btn-sm btn-ghost" onclick="Calendar.prevMonth();AppState.refresh();" style="padding:4px 8px;">◀</button>
              <span style="font-weight:800;font-size:15px;color:var(--color-text);min-width:130px;text-align:center;">${monthName} ${year}</span>
              <button class="btn btn-sm btn-ghost" onclick="Calendar.nextMonth();AppState.refresh();" style="padding:4px 8px;">▶</button>
            </div>
            <div style="display:flex;gap:8px;">
              <button class="btn btn-sm ${Calendar.viewMode === 'grid' ? 'btn-primary' : 'btn-ghost'}" onclick="Calendar.setViewMode('grid');AppState.refresh();">📅 Grid</button>
              <button class="btn btn-sm ${Calendar.viewMode === 'list' ? 'btn-primary' : 'btn-ghost'}" onclick="Calendar.setViewMode('list');AppState.refresh();">📋 List</button>
            </div>
          </div>
          ${Calendar.viewMode === 'grid' 
            ? Calendar.renderGrid(year, month, validCards) 
            : Calendar.renderList(validCards, year, month)}
        </div>
      `;
    }

    const byDate = {};
    validCards.forEach(c => {
      (byDate[c.dueDate] = byDate[c.dueDate] || []).push(c);
    });
    const dates = Object.keys(byDate).sort();
    return `
      <div class="card">
        <div class="card-title">Cards by Due Date (${validCards.length})</div>
        ${dates.map(d => `
          <div style="padding:14px 0;border-bottom:1px solid var(--color-border);">
            <div style="font-weight:600;color:var(--color-primary);margin-bottom:8px;">${fmtDate(d)} · ${daysFromNow(d) === 0 ? "Today" : daysFromNow(d) < 0 ? Math.abs(daysFromNow(d)) + " days overdue" : "in " + daysFromNow(d) + " days"}</div>
            ${byDate[d].map(c => `
              <div style="display:flex;gap:10px;padding:6px 0;cursor:pointer;" onclick="BoardView.openCardDetail('${escapeHtml(c.id)}','${role}')">
                <span style="font-size:18px;">${c.icon || "💍"}</span>
                <span style="flex:1;"><strong>${escapeHtml(c.id)}</strong> · ${escapeHtml(c.title)}</span>
                ${(role || "").toLowerCase() === "designer" ? "" : `<span style="font-size:11px;color:var(--color-text-muted);">${escapeHtml(c.clientName || 'Internal')}</span>`}
                ${((role === "owner" || (typeof AppState !== "undefined" && AppState.role === "owner")) && (c.budget > 0 || c.finalPrice > 0)) ? `<span style="font-weight:800;color:#0f172a;font-size:12px;">💰 ${inr(c.budget || c.finalPrice)}</span>` : ''}
              </div>
            `).join("")}
          </div>
        `).join("")}
        ${dates.length === 0 ? '<div class="empty">No cards with due dates on this board</div>' : ""}
      </div>
    `;
  },

  // ---------- MEMBERS VIEW ----------
  renderMembersView(board, role) {
    const members = board.members || [];
    const canRemove = (role || "").toLowerCase() === "owner";
    return `
      <div class="card">
        <div class="card-title">Board Members (${members.length})</div>
        ${members.map(uid => {
          const u = userById(uid);
          if (!u) return "";
          const assignedCards = cardsOnBoard(board.id).filter(c => (c.assignees || []).includes(uid));
          return `
            <div style="display:flex;gap:14px;padding:14px 0;border-bottom:1px solid var(--color-border);align-items:center;">
              <div class="kcard-avatar" style="width:42px;height:42px;font-size:13px;background:${u.color};border:none;">${u.initials}</div>
              <div style="flex:1;">
                <strong>${esc(u.name)}</strong>
                <div style="font-size:12px;color:var(--color-text-muted);">${esc(u.email || "")}${u.role ? " · " + esc(u.role) : ""}</div>
              </div>
              <div style="text-align:right;font-size:12px;">
                <div><strong>${assignedCards.length}</strong> cards</div>
                <div style="color:var(--color-text-muted);">on this board</div>
              </div>
              ${canRemove ? `<button class="btn btn-sm" style="color:var(--color-danger);" onclick="BoardView.removeBoardMember('${board.id}','${uid}')">Remove</button>` : ""}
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
  // Column order: a drop writes an explicit rank first, then the saved
  // position. Card number is only a tie-break, so it cannot put a card
  // back where it was after the user moved it.
  _columnCompare(board, a, b) {
    const ranks = BoardView._orderRank;
    if (ranks && a && b) {
      const ra = ranks.get(a.id);
      const rb = ranks.get(b.id);
      if (ra != null && rb != null && ra !== rb) return ra - rb;
    }
    const pa = Number(a && a.position);
    const pb = Number(b && b.position);
    const na = Number.isFinite(pa) ? pa : 0;
    const nb = Number.isFinite(pb) ? pb : 0;
    if (na !== nb) return na - nb;
    if (board && (board.clientId || board.name === "Designer Board" || (typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(board)))) {
      const numA = parseInt((String(a.id).match(/\d+/) || ["0"])[0], 10);
      const numB = parseInt((String(b.id).match(/\d+/) || ["0"])[0], 10);
      if (numA !== numB) return numB - numA;
    }
    return (DATA.cards || []).indexOf(a) - (DATA.cards || []).indexOf(b);
  },
  columnOrder(board, list) {
    return [...list].sort((a, b) => BoardView._columnCompare(board, a, b));
  },
  _columnBody(colId) {
    let body = null;
    document.querySelectorAll(".kanban-col").forEach(col => {
      if (col.dataset.colId === colId) body = col.querySelector(".kanban-col-body");
    });
    return body;
  },
  // Move the card element now, before the board is rebuilt, so the new
  // slot is visible even while the save is still in flight.
  _placeCardElement(cardId, colId, index) {
    const body = BoardView._columnBody(colId);
    if (!body || !cardId) return;
    let el = null;
    document.querySelectorAll(".kcard[data-card-id]").forEach(node => {
      if (node.dataset.cardId === cardId) el = node;
    });
    if (!el) return;
    const siblings = [...body.querySelectorAll(".kcard[data-card-id]")].filter(node => node !== el);
    const before = siblings[index] || null;
    if (before) body.insertBefore(el, before);
    else body.appendChild(el);
  },
  // Index in the column as if the dragged card were not already in it.
  _dropIndex(colId, clientY, ignoreId) {
    const body = BoardView._columnBody(colId);
    if (!body) return 0;
    const cards = [...body.querySelectorAll(".kcard[data-card-id]")].filter(el => el.dataset.cardId !== ignoreId);
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) return i;
    }
    return cards.length;
  },
  _clearDropMarks() {
    document.querySelectorAll(".kcard.drop-before, .kanban-col.dragover").forEach(el => {
      el.classList.remove("drop-before");
      el.classList.remove("dragover");
    });
  },
  _rememberDropColumn(colId) {
    if (colId) BoardView._hoverColId = colId;
  },
  // Which column the pointer is actually over. On a phone the board scrolls
  // sideways, and the drop event often lands on the first column even when
  // the finger is over a later one. The column rectangles are in screen
  // coordinates, so they stay correct while the board is scrolled.
  _columnIdAt(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (x === 0 && y === 0) return null;
    const cols = [...document.querySelectorAll(".kanban-col[data-col-id]")];
    const hit = cols.find(col => {
      const r = col.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
    if (hit) return hit.dataset.colId;
    const board = document.querySelector(".kanban");
    if (!board) return null;
    const br = board.getBoundingClientRect();
    if (y < br.top - 20 || y > br.bottom + 80) return null;
    const byX = cols.find(col => {
      const r = col.getBoundingClientRect();
      return x >= r.left && x <= r.right;
    });
    return byX ? byX.dataset.colId : null;
  },
  _markDropColumn(x, y, ignoreId) {
    const colId = BoardView._columnIdAt(x, y);
    document.querySelectorAll(".kanban-col.dragover").forEach(el => el.classList.remove("dragover"));
    document.querySelectorAll(".kcard.drop-before").forEach(el => el.classList.remove("drop-before"));
    if (!colId) return null;
    const col = document.querySelector(`.kanban-col[data-col-id="${colId}"]`);
    if (col) col.classList.add("dragover");
    if (!ignoreId) return colId;
    const body = BoardView._columnBody(colId);
    if (!body) return colId;
    const index = BoardView._dropIndex(colId, y, ignoreId);
    const cards = [...body.querySelectorAll(".kcard[data-card-id]")].filter(el => el.dataset.cardId !== ignoreId);
    if (cards[index]) cards[index].classList.add("drop-before");
    BoardView._rememberDropColumn(colId);
    return colId;
  },
  cardDragOver(e, colId) {
    e.preventDefault();
    const pointed = BoardView._columnIdAt(e.clientX, e.clientY);
    if (pointed) colId = pointed;
    const col = document.querySelector(`.kanban-col[data-col-id="${colId}"]`);
    document.querySelectorAll(".kanban-col.dragover").forEach(el => {
      if (el !== col) el.classList.remove("dragover");
    });
    if (col) col.classList.add("dragover");
    const ignoreId = BoardView._dragCardId;
    if (!ignoreId) return;
    document.querySelectorAll(".kcard.drop-before").forEach(el => el.classList.remove("drop-before"));
    const body = BoardView._columnBody(colId);
    if (!body) return;
    const index = BoardView._dropIndex(colId, e.clientY, ignoreId);
    const cards = [...body.querySelectorAll(".kcard[data-card-id]")].filter(el => el.dataset.cardId !== ignoreId);
    if (cards[index]) cards[index].classList.add("drop-before");
    BoardView._rememberDropColumn(colId);
  },
  cardDragLeave(e) {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    e.currentTarget.parentElement?.classList.remove("dragover");
    e.currentTarget.querySelectorAll(".kcard.drop-before").forEach(el => el.classList.remove("drop-before"));
  },
  cardDragOverTop(e) {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.parentElement?.classList.add("dragover");
    const col = e.currentTarget.closest ? e.currentTarget.closest(".kanban-col") : null;
    if (col?.dataset.colId) BoardView._rememberDropColumn(col.dataset.colId);
  },
  // Cards currently drawn on this board. Design Studio and the owner's
  // All Orders board show copies whose column ids belong to that board.
  _displayCards(board) {
    if (!board) return [];
    const role = ((typeof AppState !== "undefined" && AppState.role) || "").toLowerCase();
    const designerBoard = (role === "designer" || role === "hod") && typeof getDesignerBoard === "function" ? getDesignerBoard() : null;
    const designerHome = !!(designerBoard && board.id === designerBoard.id);
    const ownerHome = typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(board);
    let cards = designerHome && typeof cardsForDesignStudio === "function"
      ? cardsForDesignStudio(board)
      : ownerHome && typeof cardsForOwnerOrders === "function"
        ? cardsForOwnerOrders(board)
        : (typeof cardsOnBoard === "function" ? cardsOnBoard(board.id) : []);
    if (role === "designer" && !designerHome) cards = cards.filter(c => !c.hiddenFromDesigner);
    cards = (cards || []).filter(c => c && !c.archived);
    return typeof cardsReadyForBoard === "function" ? cardsReadyForBoard(cards, board, role) : cards;
  },
  _realCard(card) {
    if (!card) return null;
    return (DATA.cards || []).find(c => c.id === card.id) || card;
  },
  // The column id that is actually on screen for this status. A design shown
  // on the studio board keeps its real column id, which is not the id drawn
  // on that board.
  _matchingScreenColumn(card, statusId) {
    const viewBoard = typeof getBoard === "function" ? getBoard(Kanban.currentBoardId) : null;
    if (!viewBoard || !card || card.boardId === viewBoard.id) return statusId;
    if (typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(viewBoard) && typeof ownerOrderPhaseKey === "function") {
      const key = ownerOrderPhaseKey({ ...card, status: statusId });
      const norm = typeof normalizeBoardColumnName === "function"
        ? normalizeBoardColumnName
        : (name) => String(name || "").trim().toLowerCase();
      const ownerMatch = (viewBoard.columns || []).find(col => norm(col.name) === key);
      if (ownerMatch) return ownerMatch.id;
    }
    const homeCol = typeof getBoardColumn === "function" ? getBoardColumn(card.boardId, statusId) : null;
    if (!homeCol) return statusId;
    const norm = typeof normalizeBoardColumnName === "function"
      ? normalizeBoardColumnName
      : (name) => String(name || "").trim().toLowerCase();
    const match = (viewBoard.columns || []).find(col => norm(col.name) === norm(homeCol.name));
    return match ? match.id : statusId;
  },
  // index is a slot in the on-screen column with `card` removed.
  // The board is redrawn before anything is sent to the server.
  async _applyColumnOrder(card, colId, index, opts = {}) {
    const real = BoardView._realCard(card);
    if (!real) return;
    const viewBoard = getBoard(Kanban.currentBoardId) || getBoard(real.boardId);
    const screenColId = opts.screenColumnId || colId;
    const display = BoardView._displayCards(viewBoard);
    const everyone = display.filter(c => c.status === screenColId);
    const others = BoardView.columnOrder(viewBoard, everyone.filter(c => c.id !== real.id));
    const beforeIds = BoardView.columnOrder(viewBoard, everyone).map(c => c.id);
    const at = Math.max(0, Math.min(index, others.length));
    const next = others.slice();
    next.splice(at, 0, real);
    const sameOrder = beforeIds.join("\0") === next.map(c => c.id).join("\0");
    const previous = new Map(next.map(x => {
      const row = BoardView._realCard(x);
      return [row.id, row.position ?? 0];
    }));
    if (!BoardView._orderRank) BoardView._orderRank = new Map();
    if (!sameOrder) {
      BoardView._holdLiveUntil = Date.now() + 4000;
      next.forEach((x, i) => {
        const row = BoardView._realCard(x);
        const id = row && row.id;
        if (!id) return;
        BoardView._orderRank.set(id, i);
        (DATA.cards || []).forEach(c => { if (c && c.id === id) c.position = i; });
      });
    }
    BoardView._placeCardElement(real.id, screenColId, at);
    BoardView._clearDropMarks();
    BoardView._revealCardId = real.id;
    AppState.refresh();
    if (opts.reveal) setTimeout(() => BoardView._revealColumn(screenColId), 90);
    if (sameOrder || !isLiveMode()) return;
    const updates = next
      .map(x => BoardView._realCard(x))
      .filter(x => x && x.dbId && isUuid(x.dbId) && (previous.get(x.id) ?? 0) !== x.position);
    try {
      await Promise.all(updates.map(x => API.cards.update(x.dbId, { position: x.position })));
    } catch (err) {
      next.forEach(x => {
        const row = BoardView._realCard(x);
        if (!row || !previous.has(row.id)) return;
        row.position = previous.get(row.id);
        if (BoardView._orderRank) BoardView._orderRank.delete(row.id);
      });
      AppState.refresh();
      showToast("Could not save the new card order");
    }
  },
  cardDragStart(e, cardId) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) {
      e.preventDefault();
      return;
    }
    BoardView._dragCardId = cardId;
    BoardView._hoverColId = null;
    e.dataTransfer.setData("text/cardId", cardId);
    e.dataTransfer.effectAllowed = "move";
    e.stopPropagation();
    const cardEl = e.target.closest ? e.target.closest(".kcard") : e.target;
    if (cardEl) {
      cardEl.classList.add("dragging");
      if (e.dataTransfer.setDragImage) {
        const rect = cardEl.getBoundingClientRect();
        const x = Math.max(12, Math.min(rect.width - 12, (e.clientX || 0) - rect.left));
        const y = Math.max(12, Math.min(rect.height - 12, (e.clientY || 0) - rect.top));
        e.dataTransfer.setDragImage(cardEl, x, y);
      }
    }
  },
  cardDragEnd(e) {
    const cardEl = e.target.closest ? e.target.closest(".kcard") : e.target;
    if (cardEl) cardEl.classList.remove("dragging");
    BoardView._suppressClick = true;
    // Drop fires before dragend in the spec, but some browsers reverse that.
    // Keep the card id and the highlighted column until after drop can read them.
    setTimeout(() => {
      BoardView._suppressClick = false;
      BoardView._dragCardId = null;
      BoardView._hoverColId = null;
      BoardView._clearDropMarks();
    }, 80);
  },

  // Phone drag. The browser's own drag lands on the first column because the
  // board is a sideways scroller, so a finger move is handled here instead.
  _bindTouchDrag() {
    if (BoardView._touchBound) return;
    BoardView._touchBound = true;
    document.addEventListener("touchmove", BoardView._onTouchMove, { passive: false });
    document.addEventListener("touchend", BoardView._onTouchEnd);
    document.addEventListener("touchcancel", BoardView._onTouchEnd);
  },
  _releaseTouchCard(el) {
    if (!el) return;
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (!coarse) el.draggable = true;
  },
  touchDragStart(e, cardId) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    if (e.touches.length !== 1) return;
    if (e.currentTarget) e.currentTarget.draggable = false;
    const t = e.touches[0];
    BoardView._bindTouchDrag();
    clearTimeout(BoardView._touch?.timer);
    BoardView._touch = {
      cardId,
      startX: t.clientX,
      startY: t.clientY,
      x: t.clientX,
      y: t.clientY,
      dragging: false,
      cardEl: e.currentTarget,
      timer: setTimeout(() => BoardView._beginTouchDrag(), 160),
    };
  },
  _beginTouchDrag() {
    const s = BoardView._touch;
    if (!s || s.dragging) return;
    const card = DATA.cards.find(c => c.id === s.cardId);
    if (!card) return;
    s.dragging = true;
    BoardView._dragCardId = s.cardId;
    BoardView._suppressClick = true;
    s.cardEl?.classList.add("dragging");
    const ghost = document.createElement("div");
    ghost.className = "kanban-touch-ghost";
    ghost.textContent = card.title || "Card";
    ghost.style.left = (s.x - 70) + "px";
    ghost.style.top = (s.y - 22) + "px";
    document.body.appendChild(ghost);
    s.ghost = ghost;
    BoardView._markDropColumn(s.x, s.y, s.cardId);
  },
  _onTouchMove(e) {
    const s = BoardView._touch;
    if (!s) return;
    const t = e.touches[0];
    if (!t) return;
    if (!s.dragging) {
      if (Math.hypot(t.clientX - s.startX, t.clientY - s.startY) > 12) {
        clearTimeout(s.timer);
        BoardView._releaseTouchCard(s.cardEl);
        BoardView._touch = null;
      }
      return;
    }
    e.preventDefault();
    s.x = t.clientX;
    s.y = t.clientY;
    if (s.ghost) {
      s.ghost.style.left = (s.x - 70) + "px";
      s.ghost.style.top = (s.y - 22) + "px";
    }
    BoardView._markDropColumn(s.x, s.y, s.cardId);
    BoardView._touchAutoScroll(s.x);
  },
  _touchAutoScroll(x) {
    const scroller = document.querySelector(".kanban");
    if (!scroller) return;
    const r = scroller.getBoundingClientRect();
    const edge = 56;
    let dir = 0;
    if (x < r.left + edge) dir = -1;
    else if (x > r.right - edge) dir = 1;
    if (BoardView._touchScrollDir === dir) return;
    BoardView._touchScrollDir = dir;
    clearInterval(BoardView._touchScrollTimer);
    BoardView._touchScrollTimer = null;
    if (!dir) return;
    BoardView._touchScrollTimer = setInterval(() => {
      const s = BoardView._touch;
      if (!s?.dragging) return;
      scroller.scrollLeft += dir * 18;
      BoardView._markDropColumn(s.x, s.y, s.cardId);
    }, 16);
  },
  _onTouchEnd() {
    const s = BoardView._touch;
    if (!s) return;
    clearTimeout(s.timer);
    clearInterval(BoardView._touchScrollTimer);
    BoardView._touchScrollTimer = null;
    BoardView._touchScrollDir = 0;
    BoardView._touch = null;
    s.ghost?.remove();
    s.cardEl?.classList.remove("dragging");
    BoardView._clearDropMarks();
    if (!s.dragging) {
      BoardView._releaseTouchCard(s.cardEl);
      return;
    }
    setTimeout(() => { BoardView._suppressClick = false; BoardView._dragCardId = null; BoardView._hoverColId = null; }, 400);
    const colId = BoardView._columnIdAt(s.x, s.y) || BoardView._hoverColId;
    const el = s.cardEl;
    if (!colId) {
      BoardView._releaseTouchCard(el);
      return;
    }
    Promise.resolve(BoardView.cardDrop({
      preventDefault() {},
      stopPropagation() {},
      clientX: s.x,
      clientY: s.y,
      dataTransfer: { getData: () => s.cardId },
    }, colId)).finally(() => BoardView._releaseTouchCard(el));
  },
  _stageBlocked(col) {
    if (typeof Session === "undefined" || !Session.can) return false;
    if (col?.name === "Design" && !Session.can("move_to_design")) return true;
    if (col?.name === "Production" && !Session.can("move_to_production")) return true;
    if (col?.name === "Delivered" && !Session.can("mark_delivered")) return true;
    return false;
  },
  _revealColumn(colId) {
    if (!colId) return;
    const col = document.querySelector(`.kanban-col[data-col-id="${colId}"]`);
    if (col && col.scrollIntoView) col.scrollIntoView({ inline: "nearest", block: "nearest" });
  },
  // The column count includes every card. Scroll the one that just moved
  // into the list so it is not sitting below the fold.
  _scrollCardIntoColumn(cardId) {
    if (!cardId) return;
    const safe = window.CSS && CSS.escape ? CSS.escape(String(cardId)) : String(cardId).replace(/"/g, "");
    const el = document.querySelector(`.kcard[data-card-id="${safe}"]`);
    const body = el && el.closest ? el.closest(".kanban-col-body") : null;
    if (!el || !body) return;
    const top = el.offsetTop;
    const bottom = top + el.offsetHeight;
    if (top < body.scrollTop + 4) body.scrollTop = Math.max(0, top - 8);
    else if (bottom > body.scrollTop + body.clientHeight - 4) body.scrollTop = bottom - body.clientHeight + 8;
  },
  // One move for drag and for the status menu. Both must leave the card in
  // the chosen column, save that column, and keep the saved snapshot in
  // step so a later refresh does not put the card back.
  async _moveCardToColumn(c, colId, dropIndex, opts = {}) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) {
      BoardView._clearDropMarks();
      return false;
    }
    const col = getBoardColumn(c.boardId, colId);
    const viewerRole = (typeof AppState !== "undefined" && AppState.role || "").toLowerCase();
    if (!col) {
      showToast("That stage is not on this board");
      BoardView._clearDropMarks();
      AppState.refresh();
      return false;
    }
    if (viewerRole === "designer" && typeof columnIsAfterOrderConfirm === "function" && columnIsAfterOrderConfirm(getBoard(c.boardId)?.columns, col)) {
      showToast("Your work ends when the order is confirmed");
      BoardView._clearDropMarks();
      AppState.refresh();
      return false;
    }
    if (BoardView._stageBlocked(col)) {
      showToast("Permission denied");
      BoardView._clearDropMarks();
      return false;
    }
    const previousStatus = c.status;
    const previousBoardId = c.boardId;
    const screenColumnId = opts.screenColumnId || BoardView._matchingScreenColumn(c, colId);
    if (previousStatus === colId) {
      await BoardView._applyColumnOrder(c, colId, dropIndex, { screenColumnId, reveal: opts.reveal });
      return true;
    }
    BoardView._holdLiveUntil = Date.now() + 4000;
    c.status = colId;
    c.activity = c.activity || [];
    c.activity.unshift({ time: "just now", text: `Moved to ${col.name}` });

    try {
      if (typeof _persistClientOrderDecisionForCard === "function") _persistClientOrderDecisionForCard(c);
      else if (typeof persistClientOrderDecision === "function") persistClientOrderDecision(c.id);
      if (typeof persistCardPlacement === "function") persistCardPlacement(c);
      if (typeof persistProductionCardStatus === "function") persistProductionCardStatus(c);

      if (typeof syncLinkedClientCard === "function" && c.linkedCardId) {
        syncLinkedClientCard(c, getBoard(c.boardId), col, {
          activityText: `Moved to ${col.name}`,
        });
      }
      if (typeof maybeHandOffConfirmedOrder === "function") {
        maybeHandOffConfirmedOrder(c, col);
      }
      if (typeof notifyClientOfCardPhaseChange === "function" && !c.linkedCardId) {
        notifyClientOfCardPhaseChange(c, getBoard(c.boardId), col);
      }
    } catch (err) {
      console.warn("[move] side effect failed", err);
    }
    if (opts.closeDetail && typeof closeModal === "function") closeModal();
    const designerConfirmed = viewerRole === "designer" && typeof isOrderConfirmedPhase === "function" && isOrderConfirmedPhase(col.name);
    showToast(designerConfirmed ? "Order confirmed. Your design work is complete." : `✓ Moved to ${BoardView._plainColumnName(col.name) || col.name}`);
    // Draw the new column before the save, so the card moves while the request is still going out.
    await BoardView._applyColumnOrder(c, colId, dropIndex, { screenColumnId, reveal: opts.reveal, fromColumn: previousStatus });

    if (isLiveMode() && c.dbId && isUuid(colId)) {
      try {
        await API.cards.move(c.dbId, { columnId: colId, position: c.position ?? 0 });
      } catch (err) {
        c.status = previousStatus;
        c.activity.shift();
        showToast("✗ Could not move card: " + err.message);
        AppState.refresh();
        return false;
      }
    }
    // After the board has redrawn. Showing it earlier let the redraw freeze
    // the notice while it was still invisible.
    if (typeof announceCardMoved === "function") {
      announceCardMoved(c, previousBoardId, previousStatus, c.boardId, colId);
    }
    return true;
  },
  async cardDrop(e, colId, forcedIndex) {
    e.preventDefault();
    e.stopPropagation();
    const pointed = BoardView._columnIdAt(e.clientX, e.clientY);
    const hovered = BoardView._hoverColId;
    const resolved = pointed || hovered;
    if (resolved && resolved !== colId) {
      colId = resolved;
      forcedIndex = null;
    } else if (resolved) {
      colId = resolved;
    }
    let carriedId = "";
    try {
      carriedId = e.dataTransfer && e.dataTransfer.getData ? (e.dataTransfer.getData("text/cardId") || "") : "";
    } catch (err) {
      carriedId = "";
    }
    const cardId = carriedId || BoardView._dragCardId;
    if (!cardId) return;
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const domColumnId = colId;
    let screenColumnId = colId;
    const viewBoard = typeof getBoard === "function" ? getBoard(Kanban.currentBoardId) : null;
    if (c.boardId !== Kanban.currentBoardId) {
      const onOwnerBoard = typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(viewBoard);
      const studio = typeof getDesignerBoard === "function" ? getDesignerBoard() : null;
      const onStudio = typeof isDesignStudioRole === "function" && isDesignStudioRole() && studio && viewBoard && viewBoard.id === studio.id;
      let homeColId = BoardView._designStudioHomeColumn(c, colId)
        || (onOwnerBoard && typeof ownerOrdersHomeColumn === "function" ? ownerOrdersHomeColumn(c, colId) : null);
      if (!homeColId && (onOwnerBoard || onStudio)) {
        const screenCol = (viewBoard.columns || []).find(col => col.id === colId);
        homeColId = onOwnerBoard
          ? await BoardView._homeColumnForOwnerMove(c, colId)
          : await BoardView._ensureNamedColumn(getBoard(c.boardId), screenCol?.name, screenCol?.color);
      }
      if (!homeColId) {
        showToast(onOwnerBoard
          ? "That step could not be saved on this order."
          : "This order is managed on its working board - open it from there to change its stage.");
        AppState.refresh();
        return;
      }
      colId = homeColId;
    } else if (isLiveMode() && c.dbId && !isUuid(colId)) {
      const screenCol = (viewBoard?.columns || []).find(col => col.id === colId);
      const realColId = await BoardView._ensureNamedColumn(getBoard(c.boardId), screenCol?.name, screenCol?.color);
      if (realColId) {
        colId = realColId;
        screenColumnId = realColId;
      }
    }
    const dropIndex = forcedIndex == null ? BoardView._dropIndex(domColumnId, e.clientY, cardId) : forcedIndex;
    await BoardView._moveCardToColumn(c, colId, dropIndex, { screenColumnId });
  },

  colDragStart(e, colId) {
    if (e.target && e.target.closest && e.target.closest(".kcard")) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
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
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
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

  async archiveColumnCards(boardId, colId) {
    const cards = cardsInColumn(boardId, colId).filter(c => !c.archived && !c._mirrored);
    if (!cards.length) { showToast("No cards to archive"); return; }
    cards.forEach(c => { c.archived = true; });
    const failed = [];
    if (isLiveMode()) {
      const seen = new Set();
      await Promise.all(cards.map(async (c) => {
        if (!c.dbId) {
          c.archived = false;
          failed.push(c.id);
          return;
        }
        if (seen.has(c.dbId)) return;
        seen.add(c.dbId);
        try { await API.cards.archive(c.dbId); }
        catch (e) {
          cards.filter(x => x.dbId === c.dbId).forEach(x => { x.archived = false; });
          failed.push(c.id);
        }
      }));
    }
    if (failed.length) showToast("Could not archive " + failed.join(", "));
    else showToast(`✓ ${cards.length} cards archived`);
    AppState.refresh();
  },

  showMembers() {
    Kanban.boardSubView = "members";
    AppState.refresh();
  },

  // Author labels appear in comments / activity - redact for client viewers
  _authorLabel(authorName) {
    if (!isClientView()) return authorName;
    // Strip a trailing "(Role)" suffix before matching, so both the
    // backend's "Name (Role)" comment-author format and a freshly-posted
    // local comment's plain "Name" resolve to the same redaction result.
    const baseName = (authorName || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
    const u = DATA.users.find(x => x.name === baseName);
    if (u) return u.code || "Blueice Gems staff";
    // Otherwise it's a client contact (e.g. the client's own name) - show as-is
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

  // Escape comment text, then show bold, italic, lists, links, and @mentions.
  _formatCommentInline(safe) {
    let s = safe;
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/~~([^~]+)~~/g, "<s>$1</s>");
    s = s.replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    s = s.replace(/@([A-Za-z][A-Za-z0-9]*)/g, '<span class="mention-chip">@$1</span>');
    return s;
  },
  _renderCommentText(text) {
    const lines = String(text || "").split("\n");
    const html = [];
    let list = null;
    const close = () => { if (list) { html.push(`</${list}>`); list = null; } };
    lines.forEach(line => {
      const bullet = line.match(/^\s*[-*]\s+(.*)$/);
      const num = line.match(/^\s*\d+\.\s+(.*)$/);
      const heading = line.match(/^#\s+(.*)$/);
      if (bullet) {
        if (list !== "ul") { close(); html.push('<ul class="comment-list-items">'); list = "ul"; }
        html.push(`<li>${BoardView._formatCommentInline(escapeHtml(bullet[1]))}</li>`);
      } else if (num) {
        if (list !== "ol") { close(); html.push('<ol class="comment-list-items">'); list = "ol"; }
        html.push(`<li>${BoardView._formatCommentInline(escapeHtml(num[1]))}</li>`);
      } else if (heading) {
        close();
        html.push(`<div class="comment-heading">${BoardView._formatCommentInline(escapeHtml(heading[1]))}</div>`);
      } else if (!line.trim()) {
        close();
      } else {
        close();
        html.push(`<div>${BoardView._formatCommentInline(escapeHtml(line))}</div>`);
      }
    });
    close();
    return html.join("") || "";
  },

  // ────────────────────────────────────────────────────────────
  // Butler Automation Templates Reference
  // ────────────────────────────────────────────────────────────
  _persistAutomations() {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("aurum_automations", JSON.stringify(DATA.automations || []));
      }
    } catch (_) {}
  },

  _loadAutomations() {
    try {
      if (typeof localStorage !== "undefined") {
        const raw = localStorage.getItem("aurum_automations");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length) {
            DATA.automations = parsed;
          }
        }
      }
    } catch (_) {}
  },

  _butlerCategories: [
    {
      id: "orders",
      name: "Orders & Design Workflow",
      icon: "💎",
      desc: "Automate design reviews, client approvals, and handoffs",
      templates: [
        {
          id: "ord_1",
          trigger: "Sales approves design request",
          action: "Move to 'New Design Request' → Notify Head of Design & assign lead",
          desc: "Instantly routes newly approved client orders to the design team without waiting"
        },
        {
          id: "ord_2",
          trigger: "Designer marks design 'Done'",
          action: "Move to 'Design Done' → Send 3D render preview link to Client & Sales",
          desc: "Pushes completed CAD renderings straight to client review for quick sign-off"
        },
        {
          id: "ord_3",
          trigger: "Client requests design changes",
          action: "Move to 'Design Changes' → Flag priority Urgent & notify Designer",
          desc: "Fast-tracks customer revision notes to keep order turnaround under 48 hours"
        },
        {
          id: "ord_4",
          trigger: "Client confirms order & approves deposit",
          action: "Move to 'Confirmed Order' → Auto-generate Pro-forma Invoice in Finance",
          desc: "Eliminates double entry between the workshop floor and accounting ledger"
        }
      ]
    },
    {
      id: "production",
      name: "Workshop & Manufacturing Floor",
      icon: "🏭",
      desc: "Automate task transitions from CAD, casting, and polishing to shipping",
      templates: [
        {
          id: "prod_1",
          trigger: "Order Confirmed on Production Floor",
          action: "Create wax model task → Reserve raw gold & gemstone batch",
          desc: "Allocates inventory metal weight and stones right as manufacturing starts"
        },
        {
          id: "prod_2",
          trigger: "Card moved to 'Stone Setting'",
          action: "Log estimated setting hours → Assign certified master setter",
          desc: "Ensures valuable diamonds and gems are routed only to qualified artisans"
        },
        {
          id: "prod_3",
          trigger: "Card moved to 'Quality Check'",
          action: "Attach 12-point hallmark & prong checklist → Assign QC Inspector",
          desc: "Mandates strict zero-defect quality inspection before pieces get packaged"
        },
        {
          id: "prod_4",
          trigger: "QC Inspector approves card",
          action: "Move to 'Ready to Ship' → Print luxury box tag & authenticity certificate",
          desc: "Prepares all authenticity paperwork and insurance labels for dispatch"
        }
      ]
    },
    {
      id: "alerts",
      name: "Deadlines, Alerts & Butler Watchers",
      icon: "⏱️",
      desc: "SLA tracking, proactive escalation, and client communications",
      templates: [
        {
          id: "alert_1",
          trigger: "Due date is within 24 hours",
          action: "Send high-priority notification to assigned team member + HOD",
          desc: "Prevents milestone delays on promised customer delivery dates"
        },
        {
          id: "alert_2",
          trigger: "Card in column > 3 days without update",
          action: "Highlight card amber → Send bottleneck alert to Owner & Manager",
          desc: "Flags idle jewelry orders stuck in queue or waiting on artisan bench"
        },
        {
          id: "alert_3",
          trigger: "Tracking number added to order",
          action: "Notify client via SMS, WhatsApp & Email with live courier tracker",
          desc: "Keeps clients delighted and eliminates 'where is my package' support queries"
        },
        {
          id: "alert_4",
          trigger: "Checklist is 100% completed",
          action: "Move card to next manufacturing column automatically",
          desc: "Keeps pipeline flowing automatically as workshop tasks finish"
        }
      ]
    },
    {
      id: "finance",
      name: "Credit Limits & Risk Management",
      icon: "🔐",
      desc: "Enforce payment milestones, credit ceilings, and release locks",
      templates: [
        {
          id: "fin_1",
          trigger: "Customer reaches 80% of approved credit limit",
          action: "Flag account amber → Notify Owner & Sales Director",
          desc: "Early warning indicator before account is cut off from placing custom orders"
        },
        {
          id: "fin_2",
          trigger: "Customer exceeds credit limit ceiling",
          action: "Block new order intake → Set 'Credit Hold' → Notify Owner",
          desc: "Strictly guards company cash flow and avoids unpaid manufacturing runs"
        },
        {
          id: "fin_3",
          trigger: "Overdue invoice > 7 days",
          action: "Send automated statement of account & reminder letter to client",
          desc: "Automates accounts receivable follow-up at 7, 14, and 30 day intervals"
        },
        {
          id: "fin_4",
          trigger: "Payment received in full",
          action: "Update outstanding balance → Auto-release held orders for shipping",
          desc: "Instantly authorizes parcel dispatch as soon as bank funds are verified"
        }
      ]
    }
  ],

  // Automations are an owner tool. Other roles never see the button,
  // and these entry points refuse a direct call as well.
  _canManageAutomations() {
    const role = ((typeof AppState !== "undefined" && AppState.role) || "").toLowerCase();
    return role === "owner";
  },

  // ────────────────────────────────────────────────────────────
  // 1. Show Automations List
  // ────────────────────────────────────────────────────────────
  showAutomations() {
    if (!BoardView._canManageAutomations()) return;
    BoardView._loadAutomations();
    const board = getBoard(Kanban.currentBoardId) || { name: "Current Board", columns: [] };
    const automations = DATA.automations || [];
    const activeCount = automations.filter(a => a.active).length;

    const html = `
      <div class="modal-header">
        <div>
          <h2 class="modal-title">⚡ Automations & Butler - ${escapeHtml(board.name)}</h2>
          <div class="modal-subtitle">${activeCount} active rules running · Automate handoffs, alerts & client updates</div>
        </div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body" style="max-height: calc(85vh - 120px); overflow-y: auto;">
        ${automations.length === 0 ? `
          <div style="text-align:center;padding:36px 16px;color:var(--color-text-muted);">
            <div style="font-size:38px;margin-bottom:8px;">⚡</div>
            <div style="font-weight:700;font-size:16px;color:var(--color-text);">No automation rules yet</div>
            <div style="font-size:13px;margin-top:4px;margin-bottom:20px;max-width:440px;margin-left:auto;margin-right:auto;">
              Automate repetitive card handoffs, client SMS notifications, quality check checklists, and overdue invoice escalations.
            </div>
            <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
              <button class="btn btn-primary" onclick="BoardView.showNewRuleForm()">+ Create First Rule</button>
              <button class="btn" onclick="BoardView.showButlerTemplates()">📋 Browse Butler Templates</button>
            </div>
          </div>
        ` : `
          <div style="display:flex;flex-direction:column;gap:10px;">
            ${automations.map(a => `
              <div style="display:flex;gap:12px;padding:12px 14px;border:1px solid var(--color-border);border-radius:8px;background:${a.active ? 'var(--color-surface)' : 'rgba(0,0,0,0.02)'};align-items:center;transition:background 0.2s;">
                <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${a.active ? 'var(--color-success, #16a34a)' : '#9ca3af'};flex-shrink:0;" title="${a.active ? 'Active' : 'Paused'}"></span>
                <div style="flex:1;min-width:0;">
                  <div style="font-weight:600;font-size:13px;color:var(--color-text);line-height:1.35;">
                    <span style="color:var(--color-text-muted);font-weight:500;">When:</span> ${escapeHtml(a.trigger)}
                  </div>
                  <div style="color:var(--color-text-soft);font-size:12px;margin-top:3px;line-height:1.35;">
                    <span style="color:var(--color-text-muted);font-weight:500;">Do:</span> ${escapeHtml(a.action)}
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:10px;flex-shrink:0;">
                  <label style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:${a.active ? 'var(--color-primary)' : 'var(--color-text-muted)'};cursor:pointer;user-select:none;">
                    <input type="checkbox" ${a.active ? "checked" : ""} onchange="BoardView.toggleAutomation('${escapeHtml(a.id)}', this.checked)">
                    <span>${a.active ? "Active" : "Paused"}</span>
                  </label>
                  <button class="btn btn-sm btn-ghost" style="color:var(--color-danger, #ef4444);padding:4px 8px;font-size:14px;" title="Delete rule" onclick="BoardView.deleteAutomation('${escapeHtml(a.id)}')">🗑️</button>
                </div>
              </div>
            `).join("")}
          </div>
          <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--color-border);display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between;">
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <button class="btn btn-primary" onclick="BoardView.showNewRuleForm()">+ New rule</button>
              <button class="btn" onclick="BoardView.showButlerTemplates()">📋 Browse templates (Butler)</button>
            </div>
            <span style="font-size:12px;color:var(--color-text-muted);">${automations.length} total rules configured</span>
          </div>
        `}
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
    document.getElementById("modalBackdrop").hidden = false;
  },

  async toggleAutomation(id, active) {
    if (!BoardView._canManageAutomations()) return;
    const a = (DATA.automations || []).find(x => x.id === id);
    if (!a) return;
    a.active = active;
    BoardView._persistAutomations();
    if (window.__AURUM_LIVE__ && window.API && isUuid(a.id)) {
      try {
        await API.automations.update(a.id, { is_active: active });
      } catch (err) {
        console.warn("Live automation update failed:", err);
      }
    }
    showToast(active ? "✓ Automation rule activated" : "⏸ Automation rule paused");
    BoardView.showAutomations();
  },

  async deleteAutomation(id) {
    if (!BoardView._canManageAutomations()) return;
    if (!confirm("Are you sure you want to delete this automation rule?")) return;
    DATA.automations = (DATA.automations || []).filter(x => x.id !== id);
    BoardView._persistAutomations();
    if (window.__AURUM_LIVE__ && window.API && isUuid(id)) {
      try {
        await API.automations.delete(id);
      } catch (err) {
        console.warn("Live automation delete failed:", err);
      }
    }
    showToast("🗑️ Automation rule deleted");
    BoardView.showAutomations();
  },

  // ────────────────────────────────────────────────────────────
  // 2. New Rule Form Builder
  // ────────────────────────────────────────────────────────────
  showNewRuleForm(prefillTrigger = "", prefillAction = "") {
    if (!BoardView._canManageAutomations()) return;
    const board = getBoard(Kanban.currentBoardId) || { name: "Current Board", columns: [] };
    const cols = board.columns || [];

    const triggerPresets = [
      "Sales approves design request",
      "Designer marks design Completed",
      "Client confirms order & approves deposit",
      "Due date is within 24 hours",
      "Checklist is 100% completed",
      "Customer exceeds 80% credit limit",
      "Shipping tracking number is added",
      "Payment received in full"
    ];

    const actionPresets = [
      "Assign lead artisan or designer",
      "Send SMS & WhatsApp tracking alert to client",
      "Notify Owner + Sales via urgent alert",
      "Auto-generate pro-forma invoice in Finance",
      "Attach 12-point hallmark inspection checklist",
      "Update outstanding balance and release credit hold",
      "Archive completed card"
    ];

    const html = `
      <div class="modal-header">
        <div style="display:flex;align-items:center;gap:12px;">
          <button class="btn btn-sm btn-ghost" onclick="BoardView.showAutomations()" style="font-size:13px;padding:4px 8px;">← Back</button>
          <div>
            <h2 class="modal-title">⚡ Create New Automation Rule</h2>
            <div class="modal-subtitle">${escapeHtml(board.name)} · Butler Automation Engine</div>
          </div>
        </div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body" style="max-height: calc(85vh - 120px); overflow-y: auto;">
        
        <!-- Step 1: Trigger -->
        <div style="background:var(--color-bg, #f8fafc);border:1px solid var(--color-border);border-radius:10px;padding:16px;margin-bottom:16px;">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">
            <span style="background:var(--color-primary);color:#fff;font-size:11px;font-weight:700;padding:2px 8px;border-radius:12px;text-transform:uppercase;">Step 1</span>
            <span style="font-weight:700;font-size:14px;color:var(--color-text);">TRIGGER - When this event occurs:</span>
          </div>

          <div style="margin-bottom:12px;">
            <label style="display:block;font-size:12px;font-weight:600;margin-bottom:5px;color:var(--color-text-muted);">Quick Presets:</label>
            <select id="ruleTriggerPresetSelect" onchange="BoardView.onTriggerPresetSelect(this.value)" style="width:100%;padding:9px 12px;border:1px solid var(--color-border);border-radius:6px;font-size:13px;background:var(--color-surface);color:var(--color-text);">
              <option value="">-- Choose a standard trigger or type custom below --</option>
              ${cols.map(c => `<option value="Card moved to '${escapeHtml(c.name)}'">Card moved to '${escapeHtml(c.name)}'</option>`).join("")}
              ${triggerPresets.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("")}
            </select>
          </div>

          <div>
            <label style="display:block;font-size:12px;font-weight:600;margin-bottom:5px;color:var(--color-text-muted);">Trigger expression (editable):</label>
            <input id="newRuleTriggerInput" type="text" value="${escapeHtml(prefillTrigger)}" placeholder="e.g. Card moved to 'Quality Check' or Sales approves design" style="width:100%;padding:10px 12px;border:1px solid var(--color-border);border-radius:6px;font-size:13.5px;background:var(--color-surface);color:var(--color-text);" />
          </div>
        </div>

        <!-- Step 2: Action -->
        <div style="background:var(--color-bg, #f8fafc);border:1px solid var(--color-border);border-radius:10px;padding:16px;margin-bottom:16px;">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">
            <span style="background:#16a34a;color:#fff;font-size:11px;font-weight:700;padding:2px 8px;border-radius:12px;text-transform:uppercase;">Step 2</span>
            <span style="font-weight:700;font-size:14px;color:var(--color-text);">ACTION - Perform this action automatically:</span>
          </div>

          <div style="margin-bottom:12px;">
            <label style="display:block;font-size:12px;font-weight:600;margin-bottom:5px;color:var(--color-text-muted);">Quick Presets:</label>
            <select id="ruleActionPresetSelect" onchange="BoardView.onActionPresetSelect(this.value)" style="width:100%;padding:9px 12px;border:1px solid var(--color-border);border-radius:6px;font-size:13px;background:var(--color-surface);color:var(--color-text);">
              <option value="">-- Choose a standard action or type custom below --</option>
              ${cols.map(c => `<option value="Move to '${escapeHtml(c.name)}' → Notify assignees">Move to '${escapeHtml(c.name)}' → Notify assignees</option>`).join("")}
              ${actionPresets.map(a => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join("")}
            </select>
          </div>

          <div>
            <label style="display:block;font-size:12px;font-weight:600;margin-bottom:5px;color:var(--color-text-muted);">Action expression (editable):</label>
            <input id="newRuleActionInput" type="text" value="${escapeHtml(prefillAction)}" placeholder="e.g. Move to 'Ready to Ship' → Notify client via SMS & Email" style="width:100%;padding:10px 12px;border:1px solid var(--color-border);border-radius:6px;font-size:13.5px;background:var(--color-surface);color:var(--color-text);" />
          </div>
        </div>

        <div style="margin-bottom:20px;">
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;cursor:pointer;user-select:none;color:var(--color-text);">
            <input id="newRuleActiveCheck" type="checkbox" checked />
            <span>Enable this automation rule immediately upon saving</span>
          </label>
        </div>

        <div style="display:flex;gap:10px;justify-content:flex-end;">
          <button class="btn btn-ghost" onclick="BoardView.showAutomations()">Cancel</button>
          <button class="btn btn-primary" onclick="BoardView.saveNewRule()">Save & Activate Rule</button>
        </div>
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
  },

  onTriggerPresetSelect(val) {
    if (!val) return;
    const inp = document.getElementById("newRuleTriggerInput");
    if (inp) {
      inp.value = val;
      inp.focus();
    }
  },

  onActionPresetSelect(val) {
    if (!val) return;
    const inp = document.getElementById("newRuleActionInput");
    if (inp) {
      inp.value = val;
      inp.focus();
    }
  },

  async saveNewRule() {
    if (!BoardView._canManageAutomations()) return;
    const triggerInp = document.getElementById("newRuleTriggerInput");
    const actionInp = document.getElementById("newRuleActionInput");
    const activeCheck = document.getElementById("newRuleActiveCheck");

    const trigger = triggerInp ? triggerInp.value.trim() : "";
    const action = actionInp ? actionInp.value.trim() : "";
    const active = activeCheck ? activeCheck.checked : true;

    if (!trigger) {
      showToast("⚠️ Please specify a trigger condition");
      triggerInp?.focus();
      return;
    }
    if (!action) {
      showToast("⚠️ Please specify an action to perform");
      actionInp?.focus();
      return;
    }

    const newRule = {
      id: "a" + Date.now(),
      trigger,
      action,
      active
    };

    DATA.automations = DATA.automations || [];
    DATA.automations.push(newRule);
    BoardView._persistAutomations();

    if (window.__AURUM_LIVE__ && window.API && window.API.automations) {
      try {
        const created = await API.automations.create({ trigger, action, is_active: active });
        if (created && created.id) {
          newRule.id = created.id;
          BoardView._persistAutomations();
        }
      } catch (err) {
        console.warn("Live automation create failed:", err);
      }
    }

    showToast("⚡ Automation rule created successfully");
    BoardView.showAutomations();
  },

  // ────────────────────────────────────────────────────────────
  // 3. Butler Template Browser
  // ────────────────────────────────────────────────────────────
  showButlerTemplates(search = "") {
    if (!BoardView._canManageAutomations()) return;
    BoardView._loadAutomations();
    const currentAutomations = DATA.automations || [];
    const q = (search || "").toLowerCase().trim();

    // Filter templates if search query exists
    const filteredCategories = BoardView._butlerCategories.map(cat => {
      const filtered = cat.templates.filter(t => 
        !q || 
        t.trigger.toLowerCase().includes(q) || 
        t.action.toLowerCase().includes(q) || 
        t.desc.toLowerCase().includes(q) ||
        cat.name.toLowerCase().includes(q)
      );
      return { ...cat, templates: filtered };
    }).filter(cat => cat.templates.length > 0);

    const isRuleAlreadyAdded = (t) => {
      return currentAutomations.some(a => 
        (a.trigger || "").trim().toLowerCase() === t.trigger.trim().toLowerCase() && 
        (a.action || "").trim().toLowerCase() === t.action.trim().toLowerCase()
      );
    };

    const html = `
      <div class="modal-header">
        <div style="display:flex;align-items:center;gap:12px;">
          <button class="btn btn-sm btn-ghost" onclick="BoardView.showAutomations()" style="font-size:13px;padding:4px 8px;">← Back to rules</button>
          <div>
            <h2 class="modal-title">📋 Butler Automation Templates</h2>
            <div class="modal-subtitle">Pre-configured automation recipes for jewelry manufacturing, sales & finance</div>
          </div>
        </div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body" style="max-height: calc(85vh - 120px); overflow-y: auto;">
        
        <div style="margin-bottom:16px;">
          <input id="butlerTemplateSearch" type="search" placeholder="🔍 Search templates (e.g. quality, invoice, due date, credit, shipping)..." 
                 value="${escapeHtml(search)}" 
                 oninput="BoardView.showButlerTemplates(this.value)" 
                 style="width:100%;padding:10px 14px;border:1px solid var(--color-border);border-radius:8px;font-size:13.5px;background:var(--color-surface);color:var(--color-text);" />
        </div>

        ${filteredCategories.length === 0 ? `
          <div style="text-align:center;padding:36px;color:var(--color-text-muted);">
            No templates match "${escapeHtml(search)}". Try searching for "quality", "due date", "invoice", or "credit".
          </div>
        ` : filteredCategories.map(cat => `
          <div style="margin-bottom:24px;">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
              <span style="font-size:18px;">${cat.icon}</span>
              <h3 style="margin:0;font-size:15px;font-weight:700;color:var(--color-text);">${cat.name}</h3>
            </div>
            <div style="font-size:12px;color:var(--color-text-muted);margin-bottom:12px;">${cat.desc}</div>
            
            <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(320px, 1fr));gap:12px;">
              ${cat.templates.map(t => {
                const added = isRuleAlreadyAdded(t);
                return `
                  <div style="border:1px solid var(--color-border);border-radius:8px;padding:14px;background:var(--color-surface);display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 1px 3px rgba(0,0,0,0.03);">
                    <div>
                      <div style="font-size:12.5px;font-weight:700;color:var(--color-text);line-height:1.4;">
                        <span style="color:var(--color-primary);font-size:11px;text-transform:uppercase;background:rgba(26,95,180,0.1);padding:1px 6px;border-radius:4px;margin-right:4px;">When</span>
                        ${escapeHtml(t.trigger)}
                      </div>
                      <div style="font-size:12px;color:var(--color-text-soft);margin-top:6px;line-height:1.4;">
                        <span style="color:#16a34a;font-size:11px;text-transform:uppercase;background:rgba(22,163,74,0.1);padding:1px 6px;border-radius:4px;margin-right:4px;">Do</span>
                        ${escapeHtml(t.action)}
                      </div>
                      <div style="font-size:11.5px;color:var(--color-text-muted);margin-top:8px;font-style:italic;">
                        ${escapeHtml(t.desc)}
                      </div>
                    </div>
                    <div style="margin-top:14px;display:flex;gap:8px;align-items:center;justify-content:flex-end;">
                      <button class="btn btn-sm btn-ghost" title="Customize this template" 
                              onclick="BoardView.customizeButlerTemplate('${cat.id}', '${t.id}')">
                        ✏️ Customize
                      </button>
                      ${added ? `
                        <button class="btn btn-sm" disabled style="opacity:0.65;background:rgba(0,0,0,0.05);color:var(--color-text-muted);cursor:default;">
                          ✓ Added
                        </button>
                      ` : `
                        <button class="btn btn-sm btn-primary" 
                                onclick="BoardView.applyButlerTemplate('${cat.id}', '${t.id}')">
                          + Add Rule
                        </button>
                      `}
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        `).join("")}

        <div style="margin-top:20px;padding-top:14px;border-top:1px solid var(--color-border);display:flex;justify-content:space-between;align-items:center;">
          <button class="btn btn-ghost" onclick="BoardView.showAutomations()">← Back to Active Rules</button>
          <button class="btn btn-primary" onclick="BoardView.showNewRuleForm()">+ Create Custom Rule</button>
        </div>
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
    if (search) {
      setTimeout(() => {
        const inp = document.getElementById("butlerTemplateSearch");
        if (inp) {
          inp.focus();
          inp.setSelectionRange(inp.value.length, inp.value.length);
        }
      }, 50);
    }
  },

  customizeButlerTemplate(catId, templateId) {
    if (!BoardView._canManageAutomations()) return;
    const cat = BoardView._butlerCategories.find(c => c.id === catId);
    const t = cat?.templates.find(x => x.id === templateId);
    if (!t) return;
    BoardView.showNewRuleForm(t.trigger, t.action);
  },

  async applyButlerTemplate(catId, templateId) {
    if (!BoardView._canManageAutomations()) return;
    const cat = BoardView._butlerCategories.find(c => c.id === catId);
    const t = cat?.templates.find(x => x.id === templateId);
    if (!t) return;

    const newRule = {
      id: "a" + Date.now(),
      trigger: t.trigger,
      action: t.action,
      active: true
    };
    DATA.automations = DATA.automations || [];
    DATA.automations.push(newRule);
    BoardView._persistAutomations();

    if (window.__AURUM_LIVE__ && window.API && window.API.automations) {
      try {
        const created = await API.automations.create({ trigger: t.trigger, action: t.action, is_active: true });
        if (created && created.id) {
          newRule.id = created.id;
          BoardView._persistAutomations();
        }
      } catch (err) {
        console.warn("Live template create failed:", err);
      }
    }

    showToast("✓ Butler template rule added to board");
    // Refresh templates view so the button changes to "✓ Added"
    const searchVal = document.getElementById("butlerTemplateSearch")?.value || "";
    BoardView.showButlerTemplates(searchVal);
  },

  // ---------- CARD DETAIL ----------
  // A phone select scrolls the open card toward the top before the new
  // metal or diamond is saved. Remember where the user was looking so the
  // rebuild can put that same spot back.
  holdCardDetailScroll() {
    const body = document.querySelector("#modal > .modal-body");
    if (!body) return;
    const held = BoardView._cardDetailScrollHold;
    if (held && Date.now() - held.at < 800) return;
    BoardView._cardDetailScrollHold = { top: body.scrollTop, at: Date.now(), until: Date.now() + 20000 };
  },

  releaseCardDetailScroll() {
    const held = BoardView._cardDetailScrollHold;
    if (!held || Date.now() >= held.until) return;
    BoardView._applyCardDetailScroll(held.top);
  },

  _applyCardDetailScroll(top) {
    if (!top) return;
    const apply = () => {
      const body = document.querySelector("#modal > .modal-body");
      if (body && body.scrollTop !== top) body.scrollTop = top;
    };
    apply();
    requestAnimationFrame(apply);
    setTimeout(apply, 60);
    setTimeout(apply, 220);
    setTimeout(apply, 450);
  },

  // Compact client and member line on a card in the owner's All Orders board.
  ownerCardFacts(c) {
    const cl = c.clientId && typeof clientById === "function" ? clientById(c.clientId) : null;
    const bits = [];
    if (cl?.contact) bits.push(escapeHtml(cl.contact));
    if (cl?.phone) bits.push(escapeHtml(cl.phone));
    if (cl?.city) bits.push(escapeHtml(cl.city));
    const people = (c.assignees || []).map(id => {
      const u = typeof userById === "function" ? userById(id) : null;
      if (!u) return "";
      const initials = u.initials || String(u.name || "?").slice(0, 2).toUpperCase();
      return `<span title="${escapeHtml(u.name || "")}" style="display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;background:${u.color || "#64748b"};color:#fff;font-size:8px;font-weight:700;">${escapeHtml(initials)}</span>`;
    }).join("");
    if (!bits.length && !people) return "";
    return `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:11px;color:#475569;">${bits.join("<span style='color:#cbd5e1'>·</span>")}${people ? `<span style="display:inline-flex;gap:2px;">${people}</span>` : ""}</div>`;
  },

  _personLine(u) {
    if (!u) return "";
    const role = typeof roleLabelFor === "function" ? roleLabelFor(u.roleId || u.role) : (u.role || "");
    const initials = u.initials || String(u.name || "?").slice(0, 2).toUpperCase();
    return `<div style="display:flex;gap:8px;align-items:center;padding:4px 0;">
      <div class="kcard-avatar" style="background:${u.color || "#64748b"};width:26px;height:26px;font-size:10px;">${escapeHtml(initials)}</div>
      <div style="min-width:0;">
        <div style="font-size:13px;font-weight:600;">${escapeHtml(u.name || "")}</div>
        <div style="font-size:11px;color:var(--color-text-muted);">${escapeHtml(role)}${u.email ? " · " + escapeHtml(u.email) : ""}</div>
      </div>
    </div>`;
  },

  // Full client record, the people on the order, and every step.
  ownerRecordHtml(c) {
    const cl = c.clientId && typeof clientById === "function" ? clientById(c.clientId) : null;
    const home = typeof getBoard === "function" ? getBoard(c.boardId) : null;
    const steps = typeof getOwnerOrdersBoard === "function" ? (getOwnerOrdersBoard().columns || []) : [];
    const currentId = typeof ownerOrderDisplayColumnId === "function" ? ownerOrderDisplayColumnId(c) : null;
    const currentIdx = steps.findIndex(col => col.id === currentId);
    const money = typeof inr === "function" ? inr : (n) => String(n ?? "");
    const field = (label, value) => {
      if (value == null || String(value).trim() === "") return "";
      return `<div><div style="font-size:10px;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:.4px;">${label}</div><div style="font-size:13px;font-weight:600;word-break:break-word;">${escapeHtml(String(value))}</div></div>`;
    };
    const available = cl ? Math.max(0, Number(cl.creditLimit || 0) - Number(cl.outstanding || 0)) : 0;
    const staff = (c.assignees || []).map(id => (typeof userById === "function" ? userById(id) : null)).filter(Boolean);
    const watchers = (c.watchers || [])
      .filter(id => !String(id).startsWith("client:"))
      .map(id => (typeof userById === "function" ? userById(id) : null))
      .filter(Boolean);
    const team = (cl?.subUsers || []).filter(p => p && p.active !== false);
    const stepPills = steps.map((col, i) => {
      const state = currentIdx < 0 ? "wait" : i < currentIdx ? "done" : i === currentIdx ? "now" : "wait";
      const bg = state === "now" ? (col.color || "#1e2a5e") : state === "done" ? "#ecfdf3" : "#f8fafc";
      const fg = state === "now" ? "#fff" : state === "done" ? "#117a4d" : "#64748b";
      const border = state === "now" ? "transparent" : "#e2e8f0";
      return `<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;background:${bg};color:${fg};border:1px solid ${border};font-size:11px;font-weight:700;">${i + 1}. ${escapeHtml(BoardView._plainColumnName(col.name))}</span>`;
    }).join("");
    return `
      <div class="detail-section">
        <h4>Client</h4>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;background:var(--color-surface-2);padding:14px;border-radius:10px;">
          ${field("Business", cl?.name || c.clientName)}
          ${field("Code", cl?.code)}
          ${field("Contact", cl?.contact)}
          ${field("Email", cl?.email)}
          ${field("Phone", cl?.phone)}
          ${field("City", cl?.city)}
          ${field("Tier", cl?.tier)}
          ${field("Terms", cl?.terms)}
          ${field("Status", cl?.status)}
          ${field("Customer since", cl?.since ? (typeof fmtDate === "function" ? fmtDate(cl.since) : cl.since) : "")}
          ${cl ? field("Credit limit", money(cl.creditLimit || 0)) : ""}
          ${cl ? field("Outstanding", money(cl.outstanding || 0)) : ""}
          ${cl ? field("Available credit", money(available)) : ""}
          ${field("Address", cl?.address)}
          ${field("GST", cl?.gst || cl?.gstin)}
          ${field("Order board", home?.name)}
          ${field("Order", c.id)}
        </div>
      </div>
      <div class="detail-section">
        <h4>People</h4>
        <div style="font-size:11px;font-weight:700;color:var(--color-text-muted);margin-bottom:4px;">Assigned</div>
        ${staff.length ? staff.map(u => BoardView._personLine(u)).join("") : `<div style="font-size:12px;color:var(--color-text-muted);">No one assigned yet</div>`}
        ${watchers.length ? `<div style="font-size:11px;font-weight:700;color:var(--color-text-muted);margin:8px 0 4px;">Watching</div>${watchers.map(u => BoardView._personLine(u)).join("")}` : ""}
        <div style="font-size:11px;font-weight:700;color:var(--color-text-muted);margin:8px 0 4px;">Client team</div>
        ${cl ? `<div style="font-size:13px;font-weight:600;">${escapeHtml(cl.contact || cl.name || "")}</div><div style="font-size:11px;color:var(--color-text-muted);">${escapeHtml(cl.email || "")}${cl.phone ? " · " + escapeHtml(cl.phone) : ""}</div>` : `<div style="font-size:12px;color:var(--color-text-muted);">No client on this card</div>`}
        ${team.map(p => `<div style="padding:4px 0;"><div style="font-size:13px;font-weight:600;">${escapeHtml(p.name || "")}</div><div style="font-size:11px;color:var(--color-text-muted);">${escapeHtml(p.email || "")}</div></div>`).join("")}
      </div>
      <div class="detail-section">
        <h4>All steps</h4>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">${stepPills}</div>
      </div>`;
  },

  openCardDetail(cardId, role) {
    if (BoardView._suppressClick) return;
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    if (BoardView._editingComment && BoardView._editingComment.cardId !== cardId) {
      BoardView._editingComment = null;
    }
    const board = getBoard(c.boardId);
    const col = getBoardColumn(c.boardId, c.status);
    const isOwner = role === "owner";
    const canEdit = BoardView.canEdit();
    const portalEdit = typeof Session === "undefined" || !Session.allowsPortalEdit || Session.allowsPortalEdit();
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
    // Status dropdown. On the owner's All Orders board every step is listed,
    // and choosing one moves the real order on its own board.
    const viewingOwnerBoard = isOwner && typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(getBoard(Kanban.currentBoardId));
    const ownerBoard = viewingOwnerBoard && typeof getOwnerOrdersBoard === "function" ? getOwnerOrdersBoard() : null;
    const statusColumns = ownerBoard
      ? (ownerBoard.columns || [])
      : ((role || "").toLowerCase() === "designer" && typeof designerSelectableColumns === "function"
        ? designerSelectableColumns(board.columns, c.status)
        : (board?.columns || [])
      ).filter(co => co.id === c.status || !BoardView.isColumnHiddenForRole(co, role, board?.columns));
    const statusList = ownerBoard ? ownerBoard.columns : (board?.columns || []);
    const selectedStatus = ownerBoard && typeof ownerOrderDisplayColumnId === "function"
      ? ownerOrderDisplayColumnId(c, ownerBoard)
      : c.status;
    const shownCol = (statusColumns || []).find(co => co.id === selectedStatus) || col;
    const statusOpts = statusColumns.map(co => `<option value="${co.id}" ${co.id === selectedStatus ? "selected" : ""}>${BoardView._columnStepLabel(co.name, statusList.indexOf(co))}</option>`).join("");
    const myWatchId = (typeof Session !== "undefined" && Session.userId) ? Session.userId() : "";
    const watchingThis = !!(myWatchId && (c.watchers || []).includes(myWatchId));
    const modalEl = document.getElementById("modal");
    const backdropEl = document.getElementById("modalBackdrop");
    const sameCardOpen = !!(backdropEl && !backdropEl.hidden && modalEl?.querySelector(`#commentDock_${cardId}`));
    const scroller = sameCardOpen ? modalEl.querySelector(":scope > .modal-body") : null;
    const liveScroll = scroller ? scroller.scrollTop : 0;
    const held = BoardView._cardDetailScrollHold;
    const heldTop = held && Date.now() < held.until ? held.top : 0;
    const restoreTop = sameCardOpen || heldTop ? Math.max(liveScroll, heldTop) : 0;

    const html = `
      <div class="modal-header card-detail-header">
        <div class="card-detail-head">
          <div class="card-detail-title-row">
            <h2 class="modal-title${canEdit ? " card-title-editable" : ""}" id="cardDetailTitle_${c.id}"${canEdit ? ` title="Click to rename" onclick="BoardView.editCardTitle('${c.id}')"` : ""}>${escapeHtml(c.title || "")}</h2>
            ${c.archived ? '<span class="status-pill status-hold">ARCHIVED</span>' : ''}
            ${canEdit ? `
              <div class="card-title-menu-wrap">
                <button type="button" class="card-title-menu-btn" title="Card options" aria-label="Card options" aria-haspopup="menu" onclick="event.stopPropagation(); BoardView.toggleCardMenu('${c.id}')"><span class="card-title-dots" aria-hidden="true"></span></button>
                <div id="cardMenu_${c.id}" class="card-title-menu" role="menu" hidden>
                  <button type="button" class="card-title-menu-item card-title-menu-item-danger" role="menuitem" onclick="BoardView.deleteCard('${c.id}')">Remove card</button>
                </div>
              </div>` : ""}
          </div>
        </div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body card-detail">
        <div class="modal-body-split">
          <div class="detail-main">
            <div class="detail-cover metal-${c.metal}${c.coverImage ? " has-photo" : ""}${portalEdit ? " cover-drop" : ""}"
              ${portalEdit ? `onclick="if (event.target.closest('button') || BoardView._ignoreCoverClick) return; BoardView.changeCover('${c.id}')"
              ondragenter="BoardView.coverDragOver(event)"
              ondragover="BoardView.coverDragOver(event)"
              ondragleave="BoardView.coverDragLeave(event)"
              ondrop="BoardView.coverDrop(event, '${c.id}')"` : ""}>
              ${c.coverImage ? `<img src="${escapeHtml(c.coverImage)}" alt="${escapeHtml(c.title || "Order photo")}" />` : `<span class="detail-cover-icon">${c.icon}</span>`}
              ${portalEdit ? `<div class="detail-cover-hint">${c.coverImage ? "Drop a new image, or click to replace" : "Drop an image here, or click to choose"}</div>` : ""}
              ${portalEdit && c.coverImage ? `<div class="detail-cover-actions"><button type="button" class="btn btn-sm" onclick="BoardView.removeCover('${c.id}')">✕ Remove</button></div>` : ""}
            </div>

            <div class="detail-section card-desc-section" id="descSection_${c.id}">
              <div style="display:flex;align-items:center;gap:8px;">
                <h4 style="margin:0;">Description</h4>
                ${c.description ? Translate.button(`descView_${c.id}`, ".card-desc-text") : ""}
              </div>
              <div id="descView_${c.id}">
                ${canEdit ? `
                  <button type="button" class="card-desc-hit${c.description ? " has-text" : " is-empty"}" onclick="BoardView.editDescription('${c.id}')">
                    ${c.description
                      ? `<span class="card-desc-text">${escapeHtml(c.description)}</span>`
                      : `<span class="card-desc-placeholder">Add a more detailed description…</span>`}
                  </button>` : `
                  <div class="card-desc-hit is-readonly${c.description ? " has-text" : " is-empty"}">
                    ${c.description
                      ? `<span class="card-desc-text">${escapeHtml(c.description)}</span>`
                      : `<span class="card-desc-placeholder">No description</span>`}
                  </div>`}
              </div>
            </div>

            ${isOwner && c.clientId ? BoardView.ownerRecordHtml(c) : ""}

            <div class="detail-section">
              <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
                <h4 style="margin:0;">Status</h4>
              </div>
              <select ${ro} class="card-field" onchange="BoardView.changeCardStatus('${c.id}',this.value)" style="font-weight:600;color:${shownCol?.color};">
                ${statusOpts}
              </select>
              ${(role === "client" || (typeof AppState !== "undefined" && AppState.role === "client")) && typeof ClientPortal !== "undefined" && ClientPortal.productTracker ? ClientPortal.productTracker(c) : ""}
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
                    ["Sales Person / Affiliate", "salesPerson", c.orderDetails.salesPerson],
                    ["Metal Type", "metalType", c.orderDetails.metalType],
                    ["Metal Tone", "metalTone", c.orderDetails.metalTone],
                    ["Stone Type", "stoneType", c.orderDetails.stoneType],
                    ["Stone Clarity", "stoneClarity", c.orderDetails.stoneClarity],
                    ["Pendant Type", "pendantType", c.orderDetails.pendantType],
                    ["Pendant Height", "pendantHeight", c.orderDetails.pendantHeight],
                    ["Size", "size", c.orderDetails.size],
                    ["Length", "length", c.orderDetails.length],
                    ["Width", "width", c.orderDetails.width],
                    ["Height", "height", c.orderDetails.height],
                    ["Weight", "weight", c.orderDetails.weight],
                    ["Ring Size", "ringSize", c.orderDetails.ringSize],
                    ["Grill Type", "grillType", c.orderDetails.grillType],
                  ].filter(([label, , v]) => (canEdit || v) && !((role || "").toLowerCase() === "designer" && /sales|affiliate/i.test(label))).map(([label, key, v]) => `
                    <div>
                      <div style="font-size:10px;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:0.4px;">${label}</div>
                      ${canEdit
                        ? BoardView._orderDetailInput(c.id, key, v)
                        : `<div style="font-size:13px;font-weight:600;">${escapeHtml(String(v || ""))}</div>`}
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

          <div class="detail-side">
            <div class="detail-section">
              <h4>👤 Members</h4>
              <div style="display:flex;flex-wrap:wrap;gap:4px;">${assigneeAvatars || "<span style='color:var(--color-text-muted);font-size:12px;'>Unassigned</span>"}</div>
              ${canEdit ? `<button class="btn btn-sm" style="margin-top:6px;" onclick="BoardView.editMembers('${c.id}')">+ Add member</button>` : ""}
            </div>

            <div class="detail-section">
              <h4>🏷 Labels</h4>
              <div style="display:flex;flex-wrap:wrap;gap:4px;">${(c.labels || []).map(l => `<span class="label-pill ${l.toLowerCase()}">${l}</span>`).join("") || "<span style='color:var(--color-text-muted);font-size:12px;'>No labels</span>"}</div>
              ${canEdit ? `<button class="btn btn-sm" style="margin-top:6px;" onclick="BoardView.editLabels('${c.id}')">+ Edit labels</button>` : ""}
            </div>

            <div class="detail-section">
              <h4>📅 Dates &amp; Priority</h4>
              <div class="detail-row"><span class="label">Created</span><span class="value">${fmtDate(c.createdAt) || "-"}</span></div>
              <div class="detail-row">
                <span class="label">Due date</span>
                <span class="value">
                  ${canEdit
                    ? `<input class="card-field" type="date" min="${todayISODate()}" value="${c.dueDate || ""}" onchange="BoardView.saveDueDate('${c.id}', this.value)" />`
                    : (fmtDate(c.dueDate) || "-")}
                </span>
              </div>
              <div class="detail-row">
                <span class="label">Priority</span>
                <span class="value">
                  ${canEdit
                    ? `<select class="card-field" onchange="BoardView.savePriority('${c.id}', this.value)">
                        ${["low","medium","high","urgent"].map(p => `<option value="${p}" ${c.priority===p?"selected":""}>${p.toUpperCase()}</option>`).join("")}
                       </select>`
                    : `<span class="kcard-cover-prio prio-${priorityToken(c.priority)}" style="position:static;">${esc(priorityToken(c.priority).toUpperCase())}</span>`}
                </span>
              </div>
            </div>

            <div class="detail-section">
              <h4>💎 Jewelry Details</h4>
              <div class="detail-row">
                <span class="label">Metal</span>
                <span class="value">${canEdit
                  ? `<select class="card-field" onpointerdown="BoardView.holdCardDetailScroll()" onfocus="BoardView.holdCardDetailScroll()" onblur="BoardView.releaseCardDetailScroll()" onchange="BoardView.saveMetal('${c.id}', this.value)">
                      ${metalOptions(c.metal)}
                     </select>`
                  : esc(metalLabel(c.metal) || "-")}</span>
              </div>
              <div class="detail-row">
                <span class="label">Diamond</span>
                <span class="value">${canEdit
                  ? `<select class="card-field" onpointerdown="BoardView.holdCardDetailScroll()" onfocus="BoardView.holdCardDetailScroll()" onblur="BoardView.releaseCardDetailScroll()" onchange="BoardView.saveDiamond('${c.id}', this.value)">
                      ${diamondTypeOptions(c.diamondType || "-")}
                     </select>`
                  : (c.diamondType || "-")}</span>
              </div>
              <div class="detail-row">
                <span class="label">Gemstone</span>
                <span class="value">${canEdit
                  ? `<input class="card-field" value="${escapeHtml(c.gemstone || "")}" onchange="BoardView.saveGemstone('${c.id}', this.value)" placeholder="e.g. Emerald" />`
                  : (c.gemstone || "-")}</span>
              </div>
              <div class="detail-row">
                <span class="label">Size</span>
                <span class="value">${canEdit
                  ? `<input class="card-field" value="${escapeHtml(c.size || "")}" onchange="BoardView.saveSize('${c.id}', this.value)" placeholder="e.g. US 6.5" />`
                  : (c.size || "-")}</span>
              </div>
              <div class="detail-row">
                <span class="label">Length</span>
                <span class="value">${canEdit
                  ? `<input class="card-field" value="${escapeHtml(c.length || "")}" onchange="BoardView.saveLength('${c.id}', this.value)" placeholder="e.g. 18 inch" />`
                  : (c.length || "-")}</span>
              </div>
              <div class="detail-row">
                <span class="label">Width</span>
                <span class="value">${canEdit
                  ? `<input class="card-field" value="${escapeHtml(c.width || "")}" onchange="BoardView.saveWidth('${c.id}', this.value)" placeholder="e.g. 4mm" />`
                  : (c.width || "-")}</span>
              </div>
              <div class="detail-row">
                <span class="label">Height</span>
                <span class="value">${canEdit
                  ? `<input class="card-field" value="${escapeHtml(c.height || "")}" onchange="BoardView.saveHeight('${c.id}', this.value)" placeholder="e.g. 12mm" />`
                  : (c.height || "-")}</span>
              </div>
              <div class="detail-row">
                <span class="label">Weight</span>
                <span class="value">${canEdit
                  ? `<input class="card-field" value="${escapeHtml(c.weight || "")}" onchange="BoardView.saveWeight('${c.id}', this.value)" placeholder="e.g. 5.2g" />`
                  : (c.weight || "-")}</span>
              </div>
              <div class="detail-row">
                <span class="label">Voice</span>
                ${BoardView._voiceSectionHTML(c, canEdit)}
              </div>
              ${isOwner ? `
              <div class="detail-row owner-only">
                <span class="label">Budget</span>
                <span class="value">${canEdit
                  ? `<input class="card-field" type="number" value="${c.budget || 0}" onchange="BoardView.saveBudget('${c.id}', this.value)" />`
                  : inr(c.budget)}</span>
              </div>
              ` : ""}
              ${(role === "owner" || role === "sales") ? `
                <div class="detail-row sales-only">
                  <span class="label">Opportunity</span>
                  <span class="value">${canEdit
                    ? `<span class="card-field-inline"><input class="card-field" type="number" min="0" max="100" value="${c.opportunity || 0}" onchange="BoardView.saveOpportunity('${c.id}', this.value)" /><span>%</span></span>`
                    : (c.opportunity || 0) + "%"}</span>
                </div>` : ""}
            </div>

          </div>
        </div>

        <div class="detail-section card-feed-wrap">
          <div class="card-feed">
            <div style="min-width:0;">
              <h4>💬 Comments (${(c.comments || []).length})</h4>
              <div class="comment-list" style="max-height:260px;overflow-y:auto;padding-right:4px;">
                ${(c.comments || []).map((cm, i) => {
                  const editing = BoardView._editingComment && BoardView._editingComment.cardId === c.id && BoardView._editingComment.index === i;
                  const canModify = BoardView._canDeleteComment(cm);
                  return `
                  <div class="comment">
                    <div class="comment-top">
                      <div>
                        <span class="comment-author">${BoardView._authorLabel(cm.author)}</span>
                        <span class="comment-time">${cm.time}</span>
                        ${commentWasEdited(cm) ? `<span class="comment-edited">edited</span>` : ""}
                      </div>
                      ${canModify && !editing ? `<div class="comment-actions">
                        <button type="button" class="comment-edit" title="Edit this comment" onclick="BoardView.startEditComment('${c.id}', ${i})">Edit</button>
                        <button type="button" class="comment-delete" title="Remove this comment" onclick="BoardView.deleteComment('${c.id}', ${i})">Delete</button>
                      </div>` : ""}
                    </div>
                    ${editing ? `
                      <div class="comment-edit-form">
                        <textarea id="editComment_${c.id}_${i}" class="comment-edit-box" rows="3"
                          onkeydown="BoardView.onEditCommentKeydown(event,'${c.id}',${i})">${escapeHtml(commentDraftText(cm))}</textarea>
                        <div class="comment-edit-actions">
                          <button type="button" class="btn btn-sm btn-primary" onclick="BoardView.saveEditComment('${c.id}', ${i})">Save</button>
                          <button type="button" class="btn btn-sm" onclick="BoardView.cancelEditComment()">Cancel</button>
                        </div>
                      </div>
                    ` : `<div style="margin-top:4px;">${BoardView._renderCommentText(commentDraftText(cm))}</div>`}
                    ${(cm.attachments || []).length ? `
                      <div class="comment-attachments">
                        ${cm.attachments.map(a => a.type === "image"
                          ? `<img src="${a.dataUrl || a.url}" style="width:56px;height:56px;border-radius:6px;object-fit:cover;cursor:pointer;" onclick="BoardView.previewImage('${a.dataUrl || a.url}','${escapeHtml(a.name)}')" />`
                          : a.type === "voice"
                            ? BoardView._commentAudioHtml(a)
                            : `<a class="btn btn-sm" href="${a.dataUrl || a.url}" download="${escapeHtml(a.name)}">📎 ${escapeHtml(a.name)}</a>`
                        ).join("")}
                      </div>
                    ` : ""}
                  </div>`;
                }).join("")}
              </div>
            </div>

            <div style="min-width:0;">
              <h4>📜 Activity</h4>
              <div class="timeline" style="max-height:260px;overflow-y:auto;padding-right:4px;">
                ${(c.activity || []).map(a => {
                  let actText = BoardView._redactNames(a.text);
                  if (!isOwner && actText) {
                    actText = actText.replace(/Price set to [^·\n<]+/gi, "Price updated").replace(/Budget set to [^·\n<]+/gi, "Budget updated");
                  }
                  return `
                  <div class="timeline-item">
                    <div class="timeline-dot"></div>
                    <div><div>${actText}</div><div class="timeline-meta">${a.time}</div></div>
                  </div>`;
                }).join("")}
              </div>
            </div>
          </div>
        </div>

        <div class="detail-section card-actions-section">
          <h4>⚙️ Actions</h4>
          <div class="card-action-bar">
            ${(() => {
              const cardBoard = getBoard(c.boardId);
              const isClientOrder = !!cardBoard?.clientId;
              const canAccept = (role === "owner" || role === "sales");
              if (isClientOrder && !c.accepted && canAccept) {
                return `<button class="btn btn-primary" onclick="BoardView.acceptOrder('${c.id}')">✅ Accept Order → Designer Board</button>`;
              }
              return "";
            })()}
            ${portalEdit ? `<button class="btn" onclick="BoardView.addChecklist('${c.id}')">✓ Add checklist</button>
            <button class="btn" onclick="BoardView.moveCard('${c.id}')">→ Move card</button>
            <button class="btn" onclick="BoardView.copyCard('${c.id}')">📋 Copy card</button>
            <button class="btn" onclick="BoardView.moveCardUp('${c.id}')">⬆ Move Card Up</button>
            <button class="btn" onclick="BoardView.moveCardDown('${c.id}')">⬇ Move Card Down</button>` : ""}
            <button class="btn" onclick="BoardView.shareCard('${c.id}')">🔗 Share link</button>
            <button class="btn" onclick="BoardView.cardPDF('${c.id}')">📤 Export PDF</button>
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
      <div class="card-comment-dock" id="commentDock_${c.id}" data-card-id="${c.id}"${portalEdit ? "" : " hidden"}>
        <button type="button" class="card-comment-prompt" onclick="BoardView.openCommentEditor('${c.id}')">Write a comment...</button>
        <div class="card-comment-editor" hidden>
          <div class="card-comment-tools">
            <div class="card-comment-tools-left">
              <div class="card-comment-tool-wrap">
                <button type="button" class="card-comment-tool" title="Text style" onmousedown="event.preventDefault()" onclick="BoardView.toggleCommentMenu('${c.id}','style')">Aa</button>
                <div class="card-comment-menu" data-menu="style" hidden>
                  <button type="button" onmousedown="event.preventDefault()" onclick="BoardView.formatComment('${c.id}','paragraph')">Paragraph</button>
                  <button type="button" onmousedown="event.preventDefault()" onclick="BoardView.formatComment('${c.id}','heading')">Heading</button>
                </div>
              </div>
              <button type="button" class="card-comment-tool" title="Bold" onmousedown="event.preventDefault()" onclick="BoardView.formatComment('${c.id}','bold')"><b>B</b></button>
              <div class="card-comment-tool-wrap">
                <button type="button" class="card-comment-tool" title="Italic" onmousedown="event.preventDefault()" onclick="BoardView.toggleCommentMenu('${c.id}','style2')"><i>I</i></button>
                <div class="card-comment-menu" data-menu="style2" hidden>
                  <button type="button" onmousedown="event.preventDefault()" onclick="BoardView.formatComment('${c.id}','italic')">Italic</button>
                  <button type="button" onmousedown="event.preventDefault()" onclick="BoardView.formatComment('${c.id}','strike')">Strikethrough</button>
                </div>
              </div>
              <div class="card-comment-tool-wrap">
                <button type="button" class="card-comment-tool" title="List" onmousedown="event.preventDefault()" onclick="BoardView.toggleCommentMenu('${c.id}','list')">☰</button>
                <div class="card-comment-menu" data-menu="list" hidden>
                  <button type="button" onmousedown="event.preventDefault()" onclick="BoardView.formatComment('${c.id}','bullet')">Bulleted list</button>
                  <button type="button" onmousedown="event.preventDefault()" onclick="BoardView.formatComment('${c.id}','number')">Numbered list</button>
                </div>
              </div>
              <div class="card-comment-tool-wrap">
                <button type="button" class="card-comment-tool" title="Insert" onmousedown="event.preventDefault()" onclick="BoardView.toggleCommentMenu('${c.id}','insert')">+</button>
                <div class="card-comment-menu" data-menu="insert" hidden>
                  <button type="button" onmousedown="event.preventDefault()" onclick="BoardView.formatComment('${c.id}','link')">Link</button>
                  <button type="button" onmousedown="event.preventDefault()" onclick="BoardView.formatComment('${c.id}','mention')">Mention</button>
                </div>
              </div>
            </div>
            <div class="card-comment-tools-right">
              <label class="card-comment-tool" title="Attach a file">
                📎
                <input type="file" multiple hidden onchange="BoardView.stageCommentFiles('${c.id}', this)" />
              </label>
              <div class="card-comment-tool-wrap align-end">
                <button type="button" class="card-comment-tool" title="Comment help" onmousedown="event.preventDefault()" onclick="BoardView.toggleCommentMenu('${c.id}','help')">?</button>
                <div class="card-comment-menu card-comment-help" data-menu="help" hidden>
                  Select text, then use Bold, Italic, or Strikethrough. Use the list menu for bullets. Type @ to mention someone, or use + to insert a link. The paperclip attaches a file. Audio records a voice message that plays in the comment.
                </div>
              </div>
            </div>
          </div>
          <div class="card-comment-compose">
            <textarea id="newComment_${c.id}" class="card-comment-box" rows="3" placeholder="Write a comment..."
              oninput="BoardView.onMentionInput(event,'${c.id}'); BoardView._syncCommentSave('${c.id}')"
              onkeydown="BoardView.onMentionKeydown(event,'${c.id}')"
              onmouseup="BoardView._rememberCommentSel('${c.id}', this)"
              onkeyup="BoardView._rememberCommentSel('${c.id}', this)"
              onselect="BoardView._rememberCommentSel('${c.id}', this)"></textarea>
            <div id="mentionMenu_${c.id}" class="mention-menu" style="display:none;"></div>
          </div>
          <div id="commentFileChips_${c.id}" class="card-comment-chips"></div>
          <div class="card-comment-editor-foot">
            <button type="button" class="btn card-comment-save" id="commentSave_${c.id}" disabled onclick="BoardView.addComment('${c.id}')">Save</button>
            <label class="card-comment-watch">
              <input id="commentWatch_${c.id}" type="checkbox" ${watchingThis ? "checked" : ""} onchange="BoardView.setCommentWatch('${c.id}', this.checked)" />
              Watch
            </label>
            <button type="button" class="btn card-comment-audio" id="commentAudio_${c.id}" title="Record a voice message" onclick="BoardView.recordCommentAudio('${c.id}')">🎤 Audio</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById("modal").innerHTML = html;
    document.getElementById("modalBackdrop").hidden = false;
    if (restoreTop) BoardView._applyCardDetailScroll(restoreTop);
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
                <input type="checkbox" ${it.done ? 'checked' : ''} ${(typeof Session !== "undefined" && Session.allowsPortalEdit && !Session.allowsPortalEdit()) ? "disabled" : ""} onchange="BoardView.toggleChecklistItem('${c.id}','${ck.id}',${idx})">
                <span style="${it.done ? 'text-decoration:line-through;color:var(--color-text-muted);' : ''}">${it.text}</span>
              </div>
            `).join("")}
            ${(typeof Session !== "undefined" && Session.allowsPortalEdit && !Session.allowsPortalEdit()) ? "" : `<button class="btn btn-sm" style="margin-top:6px;" onclick="BoardView.addChecklistItem('${c.id}','${ck.id}')">+ Add item</button>`}
          </div>
        `;
      }).join("")}
    `;
  },

  _voiceSectionHTML(c, canEdit) {
    const notes = cardVoiceList(c);
    const rows = notes.map((v, i) => `
      <span style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
        <span style="font-size:12px;">🎤 ${escapeHtml(v.name || ("Voice " + (i + 1)))}</span>
        <button type="button" class="btn btn-sm" onclick="BoardView.playCardVoice('${c.id}', ${i})">▶ Play</button>
        ${canEdit ? `<button type="button" class="btn btn-sm" onclick="BoardView.removeCardVoice('${c.id}', ${i})">Remove</button>` : ""}
      </span>`).join("");
    return `
      <span class="value" id="cardVoice_${c.id}" style="display:flex;flex-direction:column;gap:6px;align-items:flex-start;">
        <span id="cardVoiceList_${c.id}" style="display:flex;flex-direction:column;gap:6px;align-items:flex-start;">
          ${rows || `<span style="font-size:12px;color:var(--color-text-muted);">No recording</span>`}
        </span>
        ${canEdit ? `<span id="cardVoiceActions_${c.id}"><button type="button" class="btn btn-sm" onclick="BoardView.recordCardVoice('${c.id}')">🎤 Add voice</button></span>` : ""}
      </span>`;
  },

  renderAttachments(c) {
    const portalEdit = typeof Session === "undefined" || !Session.allowsPortalEdit || Session.allowsPortalEdit();
    const attachments = (c.attachments || [])
      .map((a, sourceIndex) => ({ a, sourceIndex }))
      .filter(({ a }) => a.type !== "voice");
    return `
      <div class="detail-section">
        <div class="att-section-head">
          <h4>📎 Attachments (${attachments.length})</h4>
          ${portalEdit ? `<button type="button" class="btn btn-sm" onclick="BoardView.addAttachment('${c.id}')">📎 Attach files</button>` : ""}
        </div>
        ${attachments.length === 0 ? '<div style="font-size:12px;color:var(--color-text-muted);">No attachments yet.</div>' : attachments.map(({ a, sourceIndex }, i) => {
          const url = a.dataUrl || a.url || a.fileUrl || null;
          const isImage = a.type === "image" && url;
          const isCover = isImage && c.coverImage && url === c.coverImage;
          return `
          <div class="att-row" style="position:relative;">
            <div class="att-row-main">
              ${isImage
                ? `<img src="${url}" style="width:40px;height:40px;border-radius:6px;object-fit:cover;cursor:pointer;flex-shrink:0;" onclick="BoardView.previewImage('${url}','${escapeHtml(a.name)}')" />`
                : `<span style="font-size:18px;flex-shrink:0;">${a.type === "voice" ? "🎤" : a.type === "image" ? "🖼" : a.type === "pdf" ? "📄" : "📎"}</span>`}
              <div style="flex:1;min-width:0;">
                <div style="display:flex;align-items:center;gap:6px;">
                  <div style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(a.name)}</div>
                  ${isCover ? `<span style="font-size:10px;background:#e0f2fe;color:#0369a1;padding:1px 6px;border-radius:4px;font-weight:700;flex-shrink:0;">Cover</span>` : ""}
                </div>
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
                    : `<button class="btn btn-sm" onclick="showToast('${a.type === "voice" ? "Demo voice note - record/upload a real audio file to play it" : "Demo file - no binary attached"}')">${a.type === "voice" ? "▶" : "⬇"}</button>`}
              ${portalEdit && isImage ? (isCover
                ? `<button class="btn btn-sm" onclick="BoardView.removeCardCoverOnly('${c.id}')" title="Remove as card cover">🚫 Remove cover</button>`
                : `<button class="btn btn-sm" onclick="BoardView.makeCover('${c.id}','${url}')" title="Make this image the card cover">🖼 Make cover</button>`) : ""}
              ${portalEdit && isImage ? `<button class="btn btn-sm" onclick="BoardView.replaceAttachment('${c.id}',${sourceIndex})">🔁 Replace</button>` : ""}
              ${portalEdit ? `<button class="btn btn-sm" style="color:#b91c1c;" onclick="BoardView.deleteAttachment('${c.id}', ${sourceIndex})">Remove</button>` : ""}
              ${url ? `<button class="btn btn-sm" onclick="event.stopPropagation(); BoardView.toggleAttachmentMenu('${c.id}', ${i})" title="More">⋮</button>` : ""}
            </div>
            ${url ? `
              <div id="attMenu_${c.id}_${i}" class="attachment-menu" hidden style="
                position:absolute; top:36px; right:8px; z-index:20;
                background:#fff; border-radius:10px; box-shadow:0 8px 24px rgba(15,23,42,0.18);
                min-width:170px; padding:6px; border:1px solid var(--color-border,#eef2f7);
              ">
                ${portalEdit && isImage ? (isCover
                  ? `<button class="attachment-menu-item" onclick="BoardView.removeCardCoverOnly('${c.id}')">🚫 Remove cover</button>`
                  : `<button class="attachment-menu-item" onclick="BoardView.makeCover('${c.id}','${url}')">🖼️ Make cover</button>`) : ""}
                <a class="attachment-menu-item" href="${url}" download="${escapeHtml(a.name)}">⬇ Download</a>
                <button class="attachment-menu-item" onclick="BoardView.shareAttachment('${url}','${escapeHtml(a.name)}')">📤 Share file</button>
                <button class="attachment-menu-item" onclick="BoardView.shareAttachmentLink('${url}')">🔗 Share link</button>
                ${portalEdit ? `<button class="attachment-menu-item" onclick="BoardView.commentOnAttachment('${c.id}','${escapeHtml(a.name)}')">💬 Add comment</button>
                <button class="attachment-menu-item attachment-menu-item-danger" onclick="BoardView.deleteAttachment('${c.id}', ${sourceIndex})">🗑 Delete</button>` : ""}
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

  // Simple full-screen lightbox - view without forcing a download, close, reopen freely.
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

  toggleCardMenu(cardId) {
    const menu = document.getElementById(`cardMenu_${cardId}`);
    if (!menu) return;
    const willOpen = menu.hidden;
    document.querySelectorAll(".card-title-menu").forEach(el => { el.hidden = true; });
    menu.hidden = !willOpen;
  },

  closeCardMenu() {
    document.querySelectorAll(".card-title-menu").forEach(el => { el.hidden = true; });
  },

  editCardTitle(cardId) {
    if (!BoardView.canEdit()) return;
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const titleEl = document.getElementById(`cardDetailTitle_${c.id}`);
    if (!titleEl || titleEl.querySelector("input")) return;
    BoardView.closeCardMenu();
    const currentTitle = c.title || "";
    titleEl.classList.add("is-editing");
    titleEl.innerHTML = `<input id="editTitleInput_${c.id}" class="card-title-input" value="${escapeHtml(currentTitle)}" onclick="event.stopPropagation()" onkeydown="BoardView.cardTitleKeydown(event,'${c.id}')" onblur="BoardView.saveCardTitle('${c.id}')" />`;
    const inp = document.getElementById(`editTitleInput_${c.id}`);
    if (inp) { inp.focus(); inp.select(); }
  },

  cardTitleKeydown(event, cardId) {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.currentTarget.dataset.skipSave = "1";
      BoardView.cancelEditCardTitle(cardId);
    }
  },

  _setBoardCardTitle(cardId, title) {
    document.querySelectorAll(`.kcard[data-card-id="${cardId}"] .kcard-title`).forEach(el => {
      el.textContent = title;
    });
  },

  cancelEditCardTitle(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const titleEl = document.getElementById(`cardDetailTitle_${c.id}`);
    if (!titleEl) return;
    const inp = titleEl.querySelector("input");
    if (inp) inp.dataset.skipSave = "1";
    titleEl.classList.remove("is-editing");
    titleEl.textContent = c.title || "";
  },

  async saveCardTitle(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const titleEl = document.getElementById(`cardDetailTitle_${c.id}`);
    const inp = document.getElementById(`editTitleInput_${c.id}`);
    if (!inp || inp.dataset.skipSave === "1" || inp.dataset.saving === "1") return;
    const newTitle = inp.value.trim();
    if (!newTitle) {
      inp.dataset.skipSave = "1";
      showToast("Card title cannot be empty");
      BoardView.cancelEditCardTitle(cardId);
      return;
    }
    if (newTitle === (c.title || "")) {
      inp.dataset.skipSave = "1";
      BoardView.cancelEditCardTitle(cardId);
      return;
    }
    inp.dataset.saving = "1";
    const oldTitle = c.title;
    c.title = newTitle;
    if (titleEl) {
      titleEl.classList.remove("is-editing");
      titleEl.textContent = newTitle;
    }
    BoardView._setBoardCardTitle(c.id, newTitle);

    if (window.__AURUM_LIVE__ && window.API && c.dbId) {
      try {
        await API.cards.update(c.dbId, { title: newTitle });
        showToast("✓ Title updated");
      } catch (err) {
        c.title = oldTitle;
        if (titleEl) titleEl.textContent = oldTitle;
        BoardView._setBoardCardTitle(c.id, oldTitle);
        showToast("✗ Failed to update title: " + err.message);
      }
    } else {
      showToast("✓ Title updated");
    }
    BoardView._paintOwnerBoard();
  },

  // "Make cover" - set this attachment image as the card's main cover photo.
  // The previous cover file is deleted. Leaving it on the card is what made
  // it show up under Attachments after the next reload.
  async makeCover(cardId, url) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const previousFileId = BoardView._coverFileId(c);
    const previousUrl = c.coverImage && c.coverImage !== url ? c.coverImage : null;
    const att = (c.attachments || []).find(a => (a.dataUrl === url || a.url === url || a.fileUrl === url));
    const fileId = att?.fileId || att?.id || null;

    if (window.__AURUM_LIVE__ && window.API && c.dbId && fileId) {
      try { await API.cards.update(c.dbId, { cover_file_id: fileId }); }
      catch (e) {
        showToast("Couldn't set that cover. " + (e.message || "Try again."));
        return;
      }
      if (previousFileId && previousFileId !== fileId) {
        const gone = await BoardView._deleteStoredFile(previousFileId);
        if (!gone) {
          try { await API.cards.update(c.dbId, { cover_file_id: previousFileId }); } catch (err) {}
          return;
        }
      }
    }

    if (previousFileId && previousFileId !== fileId) {
      BoardView._retargetCover(previousFileId, previousUrl, url, fileId);
    }
    c.coverImage = url;
    if (fileId) c.coverFileId = fileId;
    if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
    showToast("✓ Image set as card cover");
    BoardView.openCardDetail(cardId, AppState.role);
    AppState.refresh();
  },

  // "Remove card cover" - detach this image from being the cover WITHOUT deleting the attachment itself
  async removeCardCoverOnly(cardId) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    c.coverImage = null;
    c.coverFileId = null;
    if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
    if (window.__AURUM_LIVE__ && window.API && c.dbId) {
      try { await API.cards.update(c.dbId, { cover_file_id: null }); } catch (e) {}
    }
    showToast("✓ Removed as card cover - attachment kept");
    BoardView.openCardDetail(cardId, AppState.role);
    AppState.refresh();
  },

  async shareAttachment(url, name) {
    try {
      if (navigator.share) {
        await navigator.share({ title: name, url });
        return;
      }
    } catch (e) { /* user cancelled or unsupported - fall through to link copy */ }
    BoardView.shareAttachmentLink(url);
  },

  async shareAttachmentLink(url) {
    try {
      await navigator.clipboard.writeText(url);
      showToast("🔗 Link copied to clipboard");
    } catch (e) {
      showToast("Could not copy link - " + e.message);
    }
  },

  // Focus the existing comment box (reuses the existing comment system -
  // does not create a second one) with a reference to this attachment.
  commentOnAttachment(cardId, name) {
    document.querySelectorAll(".attachment-menu").forEach(el => el.hidden = true);
    BoardView.openCommentEditor(cardId);
    const box = document.getElementById(`newComment_${cardId}`);
    if (!box) return;
    if (!box.value.trim()) box.value = `Regarding ${name}: `;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
    BoardView._syncCommentSave(cardId);
  },

  deleteAttachment(cardId, idx) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    if (!confirm("Remove this attachment? It will stay deleted.")) return;
    BoardView.removeAttachment(cardId, idx);
  },

  // Id of the file shown as the cover. The server column is authoritative.
  // Make cover and a same-session upload sometimes only share the URL
  // until the next reload, so fall back to the attachment with that URL.
  _coverFileId(card) {
    if (!card) return null;
    if (card.coverFileId) return card.coverFileId;
    const url = card.coverImage;
    if (!url) return null;
    const att = (card.attachments || []).find(a => (a?.dataUrl || a?.url || a?.fileUrl) === url);
    return att?.fileId || att?.id || null;
  },

  // The old cover file is about to be deleted. Point every card still
  // showing it (the job and its designer/production copies) at the
  // replacement first, then drop the old file from attachment lists.
  // Retargeting first keeps that cleanup from blanking the linked copies.
  _retargetCover(previousFileId, previousUrl, nextUrl, nextFileId) {
    const touched = [];
    (DATA.cards || []).forEach(card => {
      const sameFile = previousFileId && card.coverFileId === previousFileId;
      const sameUrl = previousUrl && card.coverImage === previousUrl;
      if (!sameFile && !sameUrl) return;
      card.coverImage = nextUrl || null;
      card.coverFileId = nextFileId || null;
      touched.push(card);
    });
    if (previousFileId || previousUrl) {
      BoardView._forgetAttachment({ fileId: previousFileId, url: previousUrl, dataUrl: previousUrl });
    }
    touched.forEach(card => {
      card.coverImage = nextUrl || null;
      card.coverFileId = nextFileId || null;
      if (typeof persistClientCardMedia === "function") persistClientCardMedia(card);
    });
  },

  // Deletes the stored file. A missing row counts as success so a second
  // click still clears the card. Any other failure leaves the attachment
  // in place — removing it only on screen is what made it come back on refresh.
  async _deleteStoredFile(fileId) {
    if (!fileId || !window.__AURUM_LIVE__ || !window.API?.files?.delete) return true;
    try {
      await API.files.delete(fileId);
      return true;
    } catch (e) {
      if (e && e.status === 404) return true;
      showToast("Couldn't remove that file. " + (e.message || "Try again."));
      return false;
    }
  },

  // Drop one file from every card that shows it (the job card and its
  // designer/production copies) and from the local cache.
  _forgetAttachment(removed) {
    const fileId = removed?.fileId || removed?.id || null;
    const url = removed?.dataUrl || removed?.url || removed?.fileUrl || null;
    (DATA.cards || []).forEach(card => {
      let changed = false;
      if (Array.isArray(card.attachments) && (fileId || url)) {
        const next = card.attachments.filter(a => {
          const id = a?.fileId || a?.id || null;
          if (fileId && id && id === fileId) return false;
          const aUrl = a?.dataUrl || a?.url || a?.fileUrl || null;
          if (url && aUrl && aUrl === url) return false;
          return true;
        });
        if (next.length !== card.attachments.length) {
          card.attachments = next;
          changed = true;
        }
      }
      if ((fileId && card.coverFileId && card.coverFileId === fileId) || (url && card.coverImage === url)) {
        card.coverImage = null;
        card.coverFileId = null;
        changed = true;
      }
      if (Array.isArray(card.voiceNotes) || card.voiceNote || (card.attachments || []).some(a => a && a.type === "voice")) {
        const priorId = card.voiceFileId || null;
        const notes = (Array.isArray(card.voiceNotes) && card.voiceNotes.length)
          ? card.voiceNotes.slice()
          : cardVoiceList(card);
        const nextNotes = notes.filter(v => {
          if (fileId && v.fileId && v.fileId === fileId) return false;
          const vUrl = v.url || v.dataUrl || null;
          if (url && vUrl && vUrl === url) return false;
          return true;
        });
        if (nextNotes.length !== notes.length) {
          card.voiceNotes = nextNotes;
          card.voiceFileId = priorId;
          syncCardVoiceFields(card);
          changed = true;
        }
      }
      if (changed && typeof persistClientCardMedia === "function") persistClientCardMedia(card);
    });
  },

  async removeAttachment(cardId, idx) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;

    // Voice messages live on the card's voice list. Index -1 is the older
    // single-note remove path.
    if (idx < 0) {
      BoardView.removeCardVoice(cardId, 0);
      return;
    }

    const removed = c.attachments?.[idx];
    if (!removed) return;
    const fileId = removed.fileId || removed.id || null;
    const url = removed.dataUrl || removed.url || removed.fileUrl || null;
    if (fileId && !(await BoardView._deleteStoredFile(fileId))) return;
    if (fileId || url) {
      BoardView._forgetAttachment(removed);
    } else {
      c.attachments.splice(idx, 1);
      if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
    }
    showToast("✓ Attachment removed");
    BoardView.openCardDetail(cardId, AppState.role);
    AppState.refresh();
  },

  // Swap an existing image attachment for a new file, keeping its position.
  replaceAttachment(cardId, idx) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c || !c.attachments || !c.attachments[idx]) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      const prev = c.attachments[idx];
      const sizeStr = file.size > 1048576 ? (file.size / 1048576).toFixed(1) + " MB" : Math.round(file.size / 1024) + " KB";
      const ownerId = c.dbId
        || (DATA.cards.find(x => x.id === (c.sourceCardId || c.linkedCardId))?.dbId)
        || null;

      if (window.__AURUM_LIVE__ && window.API?.files?.upload && ownerId) {
        try {
          const uploaded = await API.files.upload({ file, ownerType: "card", ownerId, visibility: "private" });
          const oldId = prev.fileId || prev.id || null;
          if (oldId && oldId !== uploaded.id) {
            const gone = await BoardView._deleteStoredFile(oldId);
            if (!gone) {
              if (uploaded.id) {
                try { await API.files.delete(uploaded.id); } catch (e) {}
              }
              return;
            }
          }
          const prevUrl = prev.url || prev.dataUrl || prev.fileUrl || null;
          const wasCover = (oldId && c.coverFileId === oldId) || (prevUrl && c.coverImage === prevUrl);
          c.attachments[idx] = { name: file.name, type: "image", size: sizeStr, url: uploaded.url, fileId: uploaded.id };
          if (wasCover && uploaded.id) {
            c.coverImage = uploaded.url;
            c.coverFileId = uploaded.id;
            try { await API.cards.update(ownerId, { cover_file_id: uploaded.id }); } catch (e) {}
          }
          if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
          showToast("✓ Image replaced");
          BoardView.openCardDetail(cardId, AppState.role);
          AppState.refresh();
        } catch (e) {
          showToast("Couldn't replace that image. " + (e.message || "Try again."));
        }
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        c.attachments[idx] = { name: file.name, type: "image", size: sizeStr, dataUrl: reader.result };
        if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
        showToast("✓ Image replaced");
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
    // no real type:"voice" attachment yet - the index passed to Play refers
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
      BoardView._audio.setAttribute("playsinline", "");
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
      BoardView._audio.setAttribute("playsinline", "");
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
    const roleNow = (AppState.role || (typeof Session !== "undefined" && Session.roleId && Session.roleId()) || "owner").toLowerCase();
    const isOwner = roleNow === "owner";
    const hideBusiness = roleNow === "designer";
    const board = getBoard(c.boardId);
    const col = getBoardColumn(c.boardId, c.status);
    const fromAttachments = (c.attachments || [])
      .filter(a => a.type === "image" && (a.dataUrl || a.url || a.fileUrl))
      .map(a => a.dataUrl || a.url || a.fileUrl);
    const photos = [...new Set(c.coverImage ? [c.coverImage, ...fromAttachments] : fromAttachments)].filter(Boolean);
    const photoHtml = photos.length
      ? `<h2>Product</h2>
         <img src="${escapeHtml(photos[0])}" alt="${escapeHtml(c.title || "Product")}" style="width:240px;height:240px;object-fit:cover;border:1px solid #d3d8e2;border-radius:10px;display:block;">
         ${photos.length > 1 ? `<div style="margin-top:10px;">${Exporter.designCell(photos.slice(1))}</div>` : ""}`
      : "";
    const od = c.orderDetails || {};
    const spec = (cardVal, detailVal) => {
      const v = cardVal || detailVal;
      return v && String(v).trim() && String(v).trim() !== "-" ? String(v).trim() : "";
    };
    const extraRows = [
      ["Metal tone", od.metalTone],
      ["Stone clarity", od.stoneClarity],
      ["Pendant", od.pendantType],
      ["Pendant height", od.pendantHeight],
      ["Length", spec(c.length, od.length)],
      ["Width", spec(c.width, od.width)],
      ["Height", spec(c.height, od.height)],
      ["Weight", spec(c.weight, od.weight)],
      ["Ring size", od.ringSize],
      ["Grill type", od.grillType],
    ].filter(([, v]) => v && String(v).trim() && String(v).trim() !== "-");
    Exporter.print(c.id, `
      <h1>${escapeHtml(c.title)} <span class="pill">${col?.name || ""}</span></h1>
      <div class="muted">${c.id} · ${board?.name || ""}${hideBusiness ? "" : ` · ${clientLabel(c.clientId) || c.clientName || "Internal"}`}</div>
      ${photoHtml}
      <h2>Details</h2>
      <table>
        <tr><th>Priority</th><td>${escapeHtml(c.priority || "-")}</td></tr>
        <tr><th>Due date</th><td>${fmtDate(c.dueDate) || "-"}</td></tr>
        <tr><th>Metal</th><td>${escapeHtml(metalLabel(c.metal) || "-")}</td></tr>
        <tr><th>Diamond</th><td>${escapeHtml(c.diamondType || "-")}</td></tr>
        <tr><th>Gemstone</th><td>${escapeHtml(c.gemstone || "-")}</td></tr>
        <tr><th>Size</th><td>${escapeHtml(c.size || "-")}</td></tr>
        ${extraRows.map(([label, v]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(String(v))}</td></tr>`).join("")}
        ${isOwner ? `<tr><th>Budget</th><td>${inr(c.budget)}</td></tr>` : ""}
        <tr><th>Estimate</th><td>${c.estimateHrs || 0}h</td></tr>
      </table>
      ${c.description ? `<h2>Description</h2><div>${escapeHtml(c.description).replace(/\n/g,"<br>")}</div>` : ""}
      ${(c.checklists||[]).length ? `<h2>Checklists</h2>${c.checklists.map(ck =>
        `<strong>${escapeHtml(ck.name)}</strong><table>${ck.items.map(it => `<tr><td>${it.done ? "☑" : "☐"} ${escapeHtml(it.text)}</td></tr>`).join("")}</table>`).join("")}` : ""}
    `);
  },

  // ---------- Card actions ----------
  async changeCardStatus(cardId, newStatus) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const viewBoard = getBoard(Kanban.currentBoardId) || getBoard(c.boardId);
    const onOwner = typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(viewBoard) && c.boardId !== viewBoard?.id;
    let target = newStatus;
    let screenColumnId = newStatus;
    if (onOwner) {
      target = await BoardView._homeColumnForOwnerMove(c, newStatus);
      if (!target) {
        showToast("That step could not be saved on this order.");
        BoardView.openCardDetail(cardId, AppState.role);
        return;
      }
    } else {
      screenColumnId = BoardView._matchingScreenColumn(c, newStatus);
    }
    if (c.status === target) {
      BoardView.openCardDetail(cardId, AppState.role);
      return;
    }
    const count = BoardView._displayCards(viewBoard).filter(x => x.status === screenColumnId && x.id !== c.id).length;
    const moved = await BoardView._moveCardToColumn(c, target, count, { reveal: true, screenColumnId, closeDetail: true });
    if (!moved) BoardView.openCardDetail(cardId, AppState.role);
  },
  // ---------- Edit permission + central persist/activity ----------
  canEdit() {
    if (typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser() && !Session.hasClientPerm("editor")) {
      return false;
    }
    if (typeof Session === "undefined") return true;     // prototype mode
    return Session.can("edit_cards");
  },

  // Apply a field edit: update locally, log activity, persist to Supabase, re-render.
  async applyEdit(cardId, localPatch, apiPatch, activityText) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    if (!BoardView.canEdit()) { showToast("🔒 You don't have permission to edit"); return; }
    const previous = {};
    Object.keys(localPatch).forEach(k => { previous[k] = c[k]; });
    Object.assign(c, localPatch);
    if (c.orderDetails) {
      const detailKey = { metal: "metalType", diamondType: "stoneType", size: "size", length: "length", width: "width", height: "height", weight: "weight" };
      Object.keys(localPatch).forEach(k => {
        if (detailKey[k]) c.orderDetails[detailKey[k]] = c[k];
      });
    }
    c.activity = c.activity || [];
    c.activity.unshift({ time: "just now", text: activityText });
    if (window.__AURUM_LIVE__ && window.API && c.dbId && apiPatch) {
      try {
        await API.cards.update(c.dbId, { ...apiPatch, _activity: activityText });
      } catch (e) {
        Object.assign(c, previous);
        c.activity.shift();
        showToast("Could not save that change. Please try again.");
        BoardView.openCardDetail(cardId, AppState.role);
        return;
      }
    }
    showToast("✓ " + activityText);
    BoardView.holdCardDetailScroll();
    BoardView._paintOwnerBoard();
    BoardView.openCardDetail(cardId, AppState.role);
  },

  // Field-level savers (called from inline inputs)
  saveDueDate(cardId, val) {
    const current = DATA.cards.find(x => x.id === cardId);
    if (dueDateIsPast(val) && val !== (current && current.dueDate)) {
      showToast("Due date cannot be before today");
      BoardView.openCardDetail(cardId, AppState.role);
      return;
    }
    BoardView.applyEdit(cardId, { dueDate: val || null }, { due_date: val || null }, val ? "Due date set to " + fmtDate(val) : "Due date cleared");
  },
  savePriority(cardId, val) {
    BoardView.applyEdit(cardId, { priority: val }, { priority: val }, "Priority set to " + val.toUpperCase());
  },
  _orderDetailInput(cardId, key, value) {
    const persist = {
      metalType: `BoardView.saveMetal('${cardId}', this.value)`,
      stoneType: `BoardView.saveDiamond('${cardId}', this.value)`,
      size: `BoardView.saveSize('${cardId}', this.value)`,
      length: `BoardView.saveLength('${cardId}', this.value)`,
      width: `BoardView.saveWidth('${cardId}', this.value)`,
      height: `BoardView.saveHeight('${cardId}', this.value)`,
      weight: `BoardView.saveWeight('${cardId}', this.value)`,
    };
    const onchange = persist[key] || `BoardView.saveOrderExtra('${cardId}','${key}', this.value)`;
    return `<input class="card-field" value="${escapeHtml(String(value || ""))}" onpointerdown="BoardView.holdCardDetailScroll()" onfocus="BoardView.holdCardDetailScroll()" onblur="BoardView.releaseCardDetailScroll()" onchange="${onchange}" />`;
  },
  saveOrderExtra(cardId, key, val) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c || !BoardView.canEdit()) return;
    c.orderDetails = { ...(c.orderDetails || {}), [key]: val };
    showToast("✓ Updated");
    BoardView.holdCardDetailScroll();
    BoardView._paintOwnerBoard();
    BoardView.openCardDetail(cardId, AppState.role);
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
    BoardView.applyEdit(cardId, { size: val }, { size: val }, "Size set to " + (val || "-"));
  },
  saveLength(cardId, val) {
    BoardView.applyEdit(cardId, { length: val }, { length: val }, "Length set to " + (val || "-"));
  },
  saveWidth(cardId, val) {
    BoardView.applyEdit(cardId, { width: val }, { width: val }, "Width set to " + (val || "-"));
  },
  saveHeight(cardId, val) {
    BoardView.applyEdit(cardId, { height: val }, { height: val }, "Height set to " + (val || "-"));
  },
  saveWeight(cardId, val) {
    BoardView.applyEdit(cardId, { weight: val }, { weight: val }, "Weight set to " + (val || "-"));
  },

  _cardVoice: null,

  async recordCardVoice(cardId) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    const active = BoardView._cardVoice;
    if (active && active.cardId === cardId && active.recorder && active.recorder.state === "recording") {
      active.recorder.stop();
      return;
    }
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      showToast("This browser cannot record audio");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = typeof preferredVoiceMime === "function" ? preferredVoiceMime() : "";
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        BoardView._cardVoice = null;
        const type = typeof voiceBlobType === "function" ? voiceBlobType(recorder) : (recorder.mimeType || "audio/mp4");
        const blob = new Blob(chunks, { type });
        if (!blob.size) {
          showToast("Recording was empty. Try again.");
          return;
        }
        BoardView._saveCardVoice(c, cardId, blob);
      };
      BoardView._cardVoice = { cardId, recorder };
      recorder.start();
      const box = document.getElementById("cardVoiceActions_" + cardId);
      if (box) {
        box.innerHTML = `<button type="button" class="btn btn-sm btn-primary" onclick="BoardView.recordCardVoice('${cardId}')">⏹ Stop</button><span style="font-size:12px;color:var(--color-text-soft);">Recording…</span>`;
      }
    } catch (e) {
      showToast("Microphone access denied");
    }
  },

  async _saveCardVoice(c, cardId, blob) {
    const preview = URL.createObjectURL(blob);
    const notes = cardVoiceList(c).slice();
    const entry = { name: "Voice " + (notes.length + 1), url: preview, fileId: null };
    notes.push(entry);
    c.voiceNotes = notes;
    syncCardVoiceFields(c);
    showToast("Saving voice message…");
    try {
      if (window.__AURUM_LIVE__ && window.API?.files?.upload && c.dbId && typeof voiceNoteFile === "function") {
        const uploaded = await API.files.upload({
          file: voiceNoteFile(blob, c.dbId),
          ownerType: "card",
          ownerId: c.dbId,
          visibility: "private",
        });
        if (uploaded?.id) {
          entry.url = uploaded.url || preview;
          entry.fileId = uploaded.id;
          entry.name = uploaded.filename || entry.name;
          c.voiceFileId = uploaded.id;
          syncCardVoiceFields(c);
          // Earlier recordings stay on the card. Moving this pointer does not
          // delete them; the loader returns every audio file.
          await API.cards.update(c.dbId, { voiceNoteFileId: uploaded.id });
          if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
        }
      }
      showToast("✓ Voice message saved");
    } catch (e) {
      showToast("Voice message kept on this device: " + e.message);
    }
    BoardView.openCardDetail(cardId, AppState.role);
    AppState.refresh();
  },

  playCardVoice(cardId, index) {
    const c = DATA.cards.find(x => x.id === cardId);
    const notes = cardVoiceList(c);
    const note = notes[Number.isInteger(index) ? index : 0] || notes[0];
    const src = note?.url || note?.dataUrl || null;
    if (!src) { showToast("No recording yet"); return; }
    if (BoardView._audio) {
      BoardView._audio.pause();
      BoardView._audio = null;
      showToast("Stopped");
      return;
    }
    const audio = typeof playRecordedAudio === "function" ? playRecordedAudio(src) : new Audio(src);
    if (audio.setAttribute) audio.setAttribute("playsinline", "");
    BoardView._audio = audio;
    audio.onended = () => { BoardView._audio = null; };
    audio.play().then(() => showToast("▶ Playing " + (note.name || "voice message"))).catch(() => {
      BoardView._audio = null;
      showToast("Could not play recording");
    });
  },

  async removeCardVoice(cardId, index) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const notes = cardVoiceList(c);
    const idx = Number.isInteger(index) && index >= 0 && index < notes.length ? index : -1;
    if (idx < 0) return;
    const removed = notes[idx];
    const wasPrimary = !!(removed.fileId && removed.fileId === c.voiceFileId);
    if (removed.fileId && !(await BoardView._deleteStoredFile(removed.fileId))) return;
    BoardView._forgetAttachment({ fileId: removed.fileId, url: removed.url });
    if (wasPrimary && window.__AURUM_LIVE__ && window.API?.cards?.update && c.dbId) {
      const nextId = (c.voiceNotes || []).map(n => n.fileId).find(Boolean) || null;
      try {
        await API.cards.update(c.dbId, { voiceNoteFileId: nextId, _activity: "voice_note_removed" });
        c.voiceFileId = nextId;
      } catch (e) { /* the file is already gone; the list on screen is what matters */ }
    }
    if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
    showToast("✓ Voice message removed");
    BoardView.openCardDetail(cardId, AppState.role);
    AppState.refresh();
  },

  saveBudget(cardId, val) {
    const isOwner = ((AppState.role || (typeof Session !== "undefined" && Session.roleId && Session.roleId()) || "owner").toLowerCase() === "owner");
    if (!isOwner) {
      showToast("🔒 Only the Owner can modify budgets");
      return;
    }
    const n = parseFloat(val) || 0;
    BoardView.applyEdit(cardId, { budget: n }, { budget: n }, "Budget set to " + inr(n));
  },
  async quickSetBudget(cardId) {
    const isOwner = ((AppState.role || (typeof Session !== "undefined" && Session.roleId && Session.roleId()) || "owner").toLowerCase() === "owner");
    if (!isOwner) {
      showToast("🔒 Only the Owner can set card prices & budgets");
      return;
    }
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const current = c.budget || c.finalPrice || "";
    const promptVal = prompt("💰 Set Price / Budget for " + c.id + " (" + (c.title || "Order") + "):", current);
    if (promptVal === null) return;
    const cleanStr = String(promptVal).replace(/[^0-9.]/g, "");
    const num = parseFloat(cleanStr) || 0;
    c.budget = num;
    c.activity = c.activity || [];
    c.activity.unshift({ time: "just now", text: "Price set to " + inr(num) });
    if (window.__AURUM_LIVE__ && window.API && c.dbId) {
      try { await API.cards.update(c.dbId, { budget: num }); } catch (e) {}
    }
    showToast("✓ Price set to " + inr(num));
    AppState.refresh();
  },
  saveOpportunity(cardId, val) {
    const n = Math.max(0, Math.min(100, parseInt(val) || 0));
    BoardView.applyEdit(cardId, { opportunity: n }, { opportunity_pct: n }, "Opportunity set to " + n + "%");
  },

  _pendingCommentFiles: {},
  _commentSel: {},
  _commentAudio: null,
  _editingComment: null,

  _commentAudioHtml(a) {
    const src = a && (a.url || a.fileUrl || a.dataUrl || a.previewUrl || "");
    if (!src) return `<span class="btn btn-sm" style="cursor:default;">🎤 ${escapeHtml((a && a.name) || "Voice message")}</span>`;
    return `<audio class="comment-audio" controls preload="metadata" src="${escapeHtml(src)}"></audio>`;
  },

  _setCommentAudioBtn(cardId, recording) {
    const btn = document.getElementById("commentAudio_" + cardId);
    if (!btn) return;
    btn.classList.toggle("is-recording", !!recording);
    btn.textContent = recording ? "⏹ Stop" : "🎤 Audio";
    btn.title = recording ? "Stop and attach the voice message" : "Record a voice message";
  },

  _stopCommentAudio(cardId) {
    const active = BoardView._commentAudio;
    if (!active || active.cardId !== cardId || !active.recorder || active.recorder.state !== "recording") {
      return Promise.resolve();
    }
    return new Promise(resolve => {
      active.recorder.addEventListener("stop", () => resolve(), { once: true });
      try { active.recorder.stop(); } catch (e) { resolve(); }
    });
  },

  async recordCommentAudio(cardId) {
    const active = BoardView._commentAudio;
    if (active && active.cardId === cardId && active.recorder && active.recorder.state === "recording") {
      await BoardView._stopCommentAudio(cardId);
      return;
    }
    BoardView.openCommentEditor(cardId);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      showToast("This browser cannot record audio");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = typeof preferredVoiceMime === "function" ? preferredVoiceMime() : "";
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        BoardView._commentAudio = null;
        BoardView._setCommentAudioBtn(cardId, false);
        const type = typeof voiceBlobType === "function" ? voiceBlobType(recorder) : ((recorder.mimeType || "audio/webm").split(";")[0]);
        const blob = new Blob(chunks, { type });
        if (!blob.size) {
          showToast("Recording was empty. Try again.");
          return;
        }
        const file = typeof voiceNoteFile === "function"
          ? voiceNoteFile(blob, "comment")
          : new File([blob], "voice-message.webm", { type: blob.type || "audio/webm" });
        const previewUrl = URL.createObjectURL(blob);
        BoardView._pendingCommentFiles[cardId] = BoardView._pendingCommentFiles[cardId] || [];
        BoardView._pendingCommentFiles[cardId].push({
          name: "Voice message",
          file,
          type: "voice",
          dataUrl: previewUrl,
          previewUrl,
        });
        BoardView.openCommentEditor(cardId);
        BoardView._renderCommentFileChips(cardId);
        BoardView._syncCommentSave(cardId);
        showToast("Voice message ready. Tap Save to post it.");
      };
      BoardView._commentAudio = { cardId, recorder };
      recorder.start();
      BoardView._setCommentAudioBtn(cardId, true);
    } catch (e) {
      BoardView._commentAudio = null;
      BoardView._setCommentAudioBtn(cardId, false);
      showToast("Microphone access denied");
    }
  },

  openCommentEditor(cardId) {
    const dock = document.getElementById("commentDock_" + cardId);
    if (!dock) return;
    dock.classList.add("is-open");
    const prompt = dock.querySelector(".card-comment-prompt");
    const editor = dock.querySelector(".card-comment-editor");
    if (prompt) prompt.hidden = true;
    if (editor) editor.hidden = false;
    BoardView._ensureCommentOutsideClose();
    const ta = document.getElementById("newComment_" + cardId);
    if (ta) ta.focus();
  },

  closeCommentEditor(cardId) {
    const dock = document.getElementById("commentDock_" + cardId);
    if (!dock) return;
    dock.classList.remove("is-open");
    dock.querySelectorAll(".card-comment-menu").forEach(m => { m.hidden = true; });
    const prompt = dock.querySelector(".card-comment-prompt");
    const editor = dock.querySelector(".card-comment-editor");
    if (prompt) prompt.hidden = false;
    if (editor) editor.hidden = true;
  },

  _ensureCommentOutsideClose() {
    if (BoardView._commentOutsideBound) return;
    BoardView._commentOutsideBound = true;
    document.addEventListener("mousedown", (e) => {
      document.querySelectorAll(".card-comment-dock.is-open").forEach(open => {
        const cardId = open.getAttribute("data-card-id");
        if (open.contains(e.target)) {
          if (!e.target.closest(".card-comment-tool-wrap")) {
            open.querySelectorAll(".card-comment-menu").forEach(m => { m.hidden = true; });
          }
          return;
        }
        const ta = document.getElementById("newComment_" + cardId);
        const files = BoardView._pendingCommentFiles[cardId] || [];
        const recording = BoardView._commentAudio && BoardView._commentAudio.cardId === cardId;
        if ((ta && ta.value.trim()) || files.length || recording) return;
        BoardView.closeCommentEditor(cardId);
      });
    });
  },

  toggleCommentMenu(cardId, name) {
    const dock = document.getElementById("commentDock_" + cardId);
    if (!dock) return;
    BoardView.openCommentEditor(cardId);
    const menu = dock.querySelector(`[data-menu="${name}"]`);
    const willOpen = !!(menu && menu.hidden);
    dock.querySelectorAll(".card-comment-menu").forEach(m => { m.hidden = true; });
    if (menu && willOpen) menu.hidden = false;
  },

  _rememberCommentSel(cardId, ta) {
    if (!ta) return;
    BoardView._commentSel[cardId] = { start: ta.selectionStart, end: ta.selectionEnd };
  },

  _syncCommentSave(cardId) {
    const ta = document.getElementById("newComment_" + cardId);
    const btn = document.getElementById("commentSave_" + cardId);
    if (!ta || !btn) return;
    const files = BoardView._pendingCommentFiles[cardId] || [];
    const ready = !!ta.value.trim() || files.length > 0;
    btn.disabled = !ready;
    btn.classList.toggle("btn-primary", ready);
  },

  formatComment(cardId, kind) {
    const ta = document.getElementById("newComment_" + cardId);
    if (!ta) return;
    BoardView.openCommentEditor(cardId);
    const dock = document.getElementById("commentDock_" + cardId);
    if (dock) dock.querySelectorAll(".card-comment-menu").forEach(m => { m.hidden = true; });
    const saved = BoardView._commentSel[cardId];
    const focused = document.activeElement === ta;
    const start = focused ? ta.selectionStart : (saved ? saved.start : ta.value.length);
    const end = focused ? ta.selectionEnd : (saved ? saved.end : (saved ? saved.start : ta.value.length));
    const selected = ta.value.slice(start, end);

    const replace = (next, selStart, selEnd) => {
      ta.value = ta.value.slice(0, start) + next + ta.value.slice(end);
      const a = selStart == null ? start + next.length : selStart;
      const b = selEnd == null ? a : selEnd;
      ta.focus();
      ta.setSelectionRange(a, b);
      BoardView._rememberCommentSel(cardId, ta);
      BoardView._syncCommentSave(cardId);
    };
    const wrap = (before, after, fallback) => {
      const inner = selected || fallback;
      const next = before + inner + after;
      const from = start + before.length;
      replace(next, from, from + inner.length);
    };
    const prefixLines = (mapLine) => {
      const value = ta.value;
      const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
      const lineEndIdx = value.indexOf("\n", end);
      const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
      const block = value.slice(lineStart, lineEnd);
      const next = block.split("\n").map(mapLine).join("\n");
      ta.value = value.slice(0, lineStart) + next + value.slice(lineEnd);
      ta.focus();
      ta.setSelectionRange(lineStart, lineStart + next.length);
      BoardView._rememberCommentSel(cardId, ta);
      BoardView._syncCommentSave(cardId);
    };

    if (kind === "bold") wrap("**", "**", "bold");
    else if (kind === "italic") wrap("*", "*", "italic");
    else if (kind === "strike") wrap("~~", "~~", "text");
    else if (kind === "link") wrap("[", "](https://)", "link");
    else if (kind === "mention") replace((selected ? "@" + selected.replace(/\s+/g, "") : "@"), start + 1, start + 1);
    else if (kind === "heading") prefixLines(line => /^#\s/.test(line) ? line.replace(/^#\s+/, "") : `# ${line}`);
    else if (kind === "paragraph") prefixLines(line => line.replace(/^#\s+/, ""));
    else if (kind === "bullet") prefixLines(line => /^\s*[-*]\s/.test(line) ? line.replace(/^\s*[-*]\s+/, "") : `- ${line}`);
    else if (kind === "number") prefixLines((line, i) => /^\s*\d+\.\s/.test(line) ? line.replace(/^\s*\d+\.\s+/, "") : `${i + 1}. ${line}`);
  },

  async setCommentWatch(cardId, on) {
    const c = DATA.cards.find(x => x.id === cardId);
    const box = document.getElementById("commentWatch_" + cardId);
    const uid = (typeof Session !== "undefined" && Session.userId) ? Session.userId() : null;
    if (!c || !uid) {
      if (box) box.checked = false;
      showToast("Sign in to watch this card");
      return;
    }
    c.watchers = c.watchers || [];
    const has = c.watchers.includes(uid);
    if (on && !has) c.watchers.push(uid);
    if (!on && has) c.watchers = c.watchers.filter(w => w !== uid);
    if (window.__AURUM_LIVE__ && window.API && c.dbId && on !== has) {
      try {
        if (on) await API.cards.watch(c.dbId);
        else await API.cards.unwatch(c.dbId);
      } catch (e) {
        if (on) c.watchers = c.watchers.filter(w => w !== uid);
        else c.watchers.push(uid);
        if (box) box.checked = !on;
        showToast("Could not update watch");
        return;
      }
    }
    showToast(on ? "👀 Watching this card" : "Stopped watching");
  },

  stageCommentFiles(cardId, input) {
    const files = Array.from(input.files || []);
    if (!files.length) return;
    BoardView._pendingCommentFiles[cardId] = BoardView._pendingCommentFiles[cardId] || [];
    files.forEach(file => {
      const item = {
        name: file.name,
        file,
        type: file.type.startsWith("image/") ? "image" : file.type.startsWith("audio/") ? "voice" : "file",
        dataUrl: null,
      };
      BoardView._pendingCommentFiles[cardId].push(item);
      const reader = new FileReader();
      reader.onload = () => { item.dataUrl = reader.result; };
      reader.readAsDataURL(file);
    });
    BoardView.openCommentEditor(cardId);
    BoardView._renderCommentFileChips(cardId);
    BoardView._syncCommentSave(cardId);
    input.value = "";
  },

  _renderCommentFileChips(cardId) {
    const box = document.getElementById(`commentFileChips_${cardId}`);
    if (!box) return;
    const files = BoardView._pendingCommentFiles[cardId] || [];
    box.innerHTML = files.map((f, i) => {
      if (f.type === "voice" && (f.previewUrl || f.dataUrl)) {
        const src = escapeHtml(f.previewUrl || f.dataUrl);
        return `<span class="comment-audio-chip">
          <audio controls preload="metadata" src="${src}"></audio>
          <button type="button" class="comment-audio-remove" title="Remove audio" onclick="BoardView.unstageCommentFile('${cardId}', ${i})">✕</button>
        </span>`;
      }
      return `<span class="btn btn-sm" style="display:flex;align-items:center;gap:4px;">
        ${f.type === "image" ? "🖼" : f.type === "voice" ? "🎤" : "📎"} ${escapeHtml(f.name)}
        <span style="cursor:pointer;font-weight:700;" onclick="BoardView.unstageCommentFile('${cardId}', ${i})">✕</span>
      </span>`;
    }).join("");
  },

  unstageCommentFile(cardId, idx) {
    const list = BoardView._pendingCommentFiles[cardId] || [];
    const removed = list.splice(idx, 1)[0];
    if (removed && removed.previewUrl && String(removed.previewUrl).startsWith("blob:")) {
      URL.revokeObjectURL(removed.previewUrl);
    }
    BoardView._renderCommentFileChips(cardId);
    BoardView._syncCommentSave(cardId);
  },

  async addComment(cardId) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    if (BoardView._commentAudio && BoardView._commentAudio.cardId === cardId) {
      await BoardView._stopCommentAudio(cardId);
    }
    const c = DATA.cards.find(x => x.id === cardId);
    const ta = document.getElementById("newComment_" + cardId);
    const pendingFiles = BoardView._pendingCommentFiles[cardId] || [];
    if (!c || !ta || (!ta.value.trim() && !pendingFiles.length)) return;
    // Match the backend's "Name (Role)" comment-author format so a
    // freshly-posted comment looks identical to how it renders after the
    // next refresh - client-authored comments stay as the literal
    // "Client", matching the backend's own author_kind logic.
    const authorName = AppState.role === "client"
      ? "Client"
      : (() => {
          const disp = (typeof Session !== "undefined" && Session.display) ? Session.display() : null;
          if (disp && disp.name) return disp.roleLabel ? `${disp.name} (${disp.roleLabel})` : disp.name;
          const fallback = DEFAULT_USERS[AppState.role];
          return fallback ? fallback.name : "You";
        })();
    const typed = ta.value.trim();
    const hasVoice = pendingFiles.some(f => f && f.type === "voice");
    const text = typed || (hasVoice ? "Voice message" : "");
    c.comments = c.comments || [];
    const comment = {
      id: null,
      authorId: (typeof Session !== "undefined" && Session.userId) ? Session.userId() : null,
      author: authorName,
      time: "just now",
      text,
      attachments: [],
    };

    if (pendingFiles.length) {
      for (const f of pendingFiles) {
        const att = { name: f.name, type: f.type, dataUrl: f.dataUrl };
        comment.attachments.push(att);
        if (window.__AURUM_LIVE__ && window.API?.files?.upload && c.dbId) {
          try {
            const uploaded = await API.files.upload({ file: f.file, ownerType: "comment", ownerId: c.dbId, visibility: "private" });
            // Once the real file is uploaded, prefer its backend URL -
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
    const preview = typed.length > 80 ? typed.slice(0, 80) + "…" : typed;
    c.activity.unshift({
      time: "just now",
      text: typed
        ? `${authorName} commented: "${preview}"`
        : (hasVoice ? `${authorName} sent a voice message` : `${authorName} commented`),
    });
    // Comment attachments only survive on this browser today (the backend's
    // addComment endpoint doesn't accept attachment metadata) - persist via
    // the same localStorage mechanism already used for card media so it's
    // at least available after a refresh on this device.
    if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
    if (window.__AURUM_LIVE__ && window.API && c.dbId && text) {
      try {
        const row = await API.cards.addComment(c.dbId, text);
        if (row?.id) {
          comment.id = row.id;
          comment.authorId = row.author_id || comment.authorId;
        }
      } catch (e) { /* keep local */ }
    }
    showToast("✓ Comment posted");
    BoardView.openCardDetail(cardId, AppState.role);
  },

  startEditComment(cardId, index) {
    const c = DATA.cards.find(x => x.id === cardId);
    const cm = c?.comments?.[index];
    if (!c || !cm || !BoardView._canDeleteComment(cm)) return;
    BoardView._editingComment = { cardId, index };
    BoardView.openCardDetail(cardId, AppState.role);
    const ta = document.getElementById("editComment_" + cardId + "_" + index);
    if (!ta) return;
    ta.focus();
    const end = ta.value.length;
    try { ta.setSelectionRange(end, end); } catch (e) { /* some browsers skip this on empty boxes */ }
    try { ta.scrollIntoView({ block: "nearest" }); } catch (e) { /* older browsers */ }
  },

  cancelEditComment() {
    const cardId = BoardView._editingComment && BoardView._editingComment.cardId;
    BoardView._editingComment = null;
    if (cardId) BoardView.openCardDetail(cardId, AppState.role);
  },

  onEditCommentKeydown(e, cardId, index) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      BoardView.cancelEditComment();
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      BoardView.saveEditComment(cardId, index);
    }
  },

  async saveEditComment(cardId, index) {
    if (BoardView._savingComment) return;
    const c = DATA.cards.find(x => x.id === cardId);
    const cm = c?.comments?.[index];
    const ta = document.getElementById("editComment_" + cardId + "_" + index);
    if (!c || !cm || !ta || !BoardView._canDeleteComment(cm)) return;
    const typed = ta.value.trim();
    const hasVoice = (cm.attachments || []).some(a => a && a.type === "voice");
    const next = typed || (hasVoice ? "Voice message" : "");
    if (!next) {
      showToast("Write something, or use Delete to remove the comment");
      return;
    }
    if (next === (cm.text || "")) {
      BoardView.cancelEditComment();
      return;
    }
    BoardView._savingComment = true;
    try {
      if (isLiveMode() && c.dbId && isUuid(cm.id)) {
        const row = await API.cards.updateComment(c.dbId, cm.id, next);
        if (row) {
          cm.updatedAt = row.updated_at || new Date().toISOString();
          cm.createdAt = cm.createdAt || row.created_at || null;
        }
      }
      cm.text = next;
      cm.edited = true;
      c.activity = c.activity || [];
      const preview = typed.length > 80 ? typed.slice(0, 80) + "…" : typed;
      c.activity.unshift({
        time: "just now",
        text: typed ? `Comment edited: "${preview}"` : "Comment edited",
      });
      if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
      BoardView._editingComment = null;
      showToast("✓ Comment updated");
      BoardView.openCardDetail(cardId, AppState.role);
    } catch (e) {
      showToast("✗ " + (e.message || "Could not edit comment"));
    } finally {
      BoardView._savingComment = false;
    }
  },

  // Owner can remove any comment. Anyone else can remove one they wrote.
  _canDeleteComment(cm) {
    if (!cm) return false;
    const role = String(AppState.role || "").toLowerCase();
    if (role === "owner") return true;
    const uid = (typeof Session !== "undefined" && Session.userId) ? Session.userId() : null;
    if (cm.authorId && uid && cm.authorId === uid) return true;
    const me = (typeof Session !== "undefined" && Session.display) ? Session.display() : null;
    const myName = me?.name || "";
    if (myName && cm.author && String(cm.author).startsWith(myName)) return true;
    if (typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser() && !Session.hasClientPerm("editor")) return false;
    if (role === "client" && cm.author === "Client") return true;
    return false;
  },

  async deleteComment(cardId, index) {
    const c = DATA.cards.find(x => x.id === cardId);
    const cm = c?.comments?.[index];
    if (!c || !cm || !BoardView._canDeleteComment(cm)) return;
    if (!confirm("Remove this comment?")) return;
    if (isLiveMode() && c.dbId && isUuid(cm.id)) {
      try {
        await API.cards.deleteComment(c.dbId, cm.id);
      } catch (e) {
        showToast("✗ " + (e.message || "Could not remove comment"));
        return;
      }
    }
    c.comments.splice(index, 1);
    c.activity = c.activity || [];
    c.activity.unshift({ time: "just now", text: "Comment removed" });
    if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
    showToast("✓ Comment removed");
    BoardView.openCardDetail(cardId, AppState.role);
  },
  async toggleChecklistItem(cardId, ckId, idx) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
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
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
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
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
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
      <textarea id="descEdit_${cardId}" class="card-desc-input" placeholder="Add a more detailed description…">${escapeHtml(c.description || "")}</textarea>
      <div class="card-desc-actions">
        <button type="button" class="btn btn-sm btn-primary" onclick="BoardView.saveDescription('${cardId}')">Save</button>
        <button type="button" class="btn btn-sm" onclick="BoardView.openCardDetail('${cardId}','${AppState.role}')">Cancel</button>
      </div>`;
    const ta = document.getElementById("descEdit_" + cardId);
    if (!ta) return;
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        BoardView.openCardDetail(cardId, AppState.role);
      } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        BoardView.saveDescription(cardId);
      }
    });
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
    BoardView.holdCardDetailScroll();
    BoardView._paintOwnerBoard();
    BoardView.openCardDetail(cardId, AppState.role);
  },

  // ---- Cover photo ----
  // One target: click the cover to choose a file, or drop an image on it.
  // `file` is set when the image was dropped straight onto the cover.
  _isCardUuid(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
  },
  // Local -PROD / -DES mirrors often keep a stale dbId in localStorage. Prefer
  // the source card's real UUID so the cover is stored on a row that exists.
  _resolveCoverOwnerDbId(c) {
    if (!c) return null;
    const sourceId = c.sourceCardId || String(c.id || "").replace(/-PROD$|-DES$/i, "");
    const isMirror = /-PROD$|-DES$/i.test(String(c.id || "")) || !!c.sourceCardId || !!c.hiddenFromDesigner;
    if (isMirror && sourceId) {
      const source = (DATA.cards || []).find(x =>
        x && x !== c &&
        (x.id === sourceId || x.id === c.sourceCardId) &&
        BoardView._isCardUuid(x.dbId)
      );
      if (source?.dbId) return source.dbId;
    }
    if (BoardView._isCardUuid(c.dbId)) return c.dbId;
    return null;
  },
  async _ensureCoverCardDbId(c) {
    const existing = BoardView._resolveCoverOwnerDbId(c);
    if (existing && window.API?.cards?.get) {
      try {
        await API.cards.get(existing);
        return existing;
      } catch (e) {
        // Stale localStorage id — create a real row below.
      }
    }
    if (!(window.__AURUM_LIVE__ && window.API?.cards?.create)) return null;
    const board = (DATA.boards || []).find(b => BoardView._isCardUuid(b.id) && b.id === c.boardId)
      || (DATA.boards || []).find(b => BoardView._isCardUuid(b.id) && /production floor/i.test(b.name || ""))
      || (DATA.boards || []).find(b => BoardView._isCardUuid(b.id) && /designer board/i.test(b.name || ""));
    const column = (board?.columns || []).find(col => col.id === c.status && BoardView._isCardUuid(col.id))
      || (board?.columns || []).find(col => /order confirmed|new design/i.test(col.name || "") && BoardView._isCardUuid(col.id))
      || (board?.columns || []).find(col => BoardView._isCardUuid(col.id));
    if (!board || !column) return null;
    // Never send a stale local client UUID — it breaks insert with
    // cards_client_id_fkey and then the cover cannot be linked.
    let clientId = BoardView._isCardUuid(c.clientId) ? c.clientId : undefined;
    if (clientId && !(DATA.clients || []).some(cl => cl.id === clientId)) clientId = undefined;
    const row = await API.cards.create({
      boardId: board.id,
      columnId: column.id,
      title: c.title || c.id || "Card",
      description: c.description || "",
      priority: c.priority || "medium",
      metal: c.metal || undefined,
      icon: c.icon || "💎",
      clientId,
      budget: c.budget || undefined,
      dueDate: c.dueDate || undefined,
      labels: Array.isArray(c.labels) ? c.labels.filter(l => !String(l).startsWith("handoff:")) : undefined,
    });
    if (!row?.id) return null;
    c.dbId = row.id;
    c.boardId = board.id;
    c.status = column.id;
    if (row.code) c.id = c.id || row.code;
    if (typeof persistProductionHandoff === "function" && c.hiddenFromDesigner) {
      const source = (DATA.cards || []).find(x => x && x.id === c.sourceCardId);
      if (source) persistProductionHandoff(source, c);
    }
    return row.id;
  },
  _coverZone(event) {
    const current = event.currentTarget;
    if (current && current.classList && current.classList.contains("cover-drop")) return current;
    return event.target && event.target.closest ? event.target.closest(".cover-drop") : null;
  },
  changeCover(cardId, file) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    if (file) {
      BoardView._applyCoverFile(c, cardId, file);
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const picked = input.files && input.files[0];
      if (picked) BoardView._applyCoverFile(c, cardId, picked);
    };
    input.click();
  },
  coverDragOver(event) {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    BoardView._coverZone(event)?.classList.add("is-dragover");
  },
  coverDragLeave(event) {
    const zone = BoardView._coverZone(event);
    if (!zone) return;
    if (event.relatedTarget && zone.contains(event.relatedTarget)) return;
    zone.classList.remove("is-dragover");
  },
  coverDrop(event, cardId) {
    event.preventDefault();
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    event.stopPropagation();
    BoardView._coverZone(event)?.classList.remove("is-dragover");
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (!file) return;
    const looksImage = (file.type && file.type.startsWith("image/")) || /\.(png|jpe?g|gif|webp|bmp|svg|heic|heif)$/i.test(file.name || "");
    if (!looksImage) { showToast("Drop an image file"); return; }
    // A drop is often followed by a click, which would open the file picker.
    BoardView._ignoreCoverClick = true;
    setTimeout(() => { BoardView._ignoreCoverClick = false; }, 400);
    BoardView.changeCover(cardId, file);
  },
  async _applyCoverFile(c, cardId, file) {
    const previewUrl = URL.createObjectURL(file);
    const previousFileId = BoardView._coverFileId(c);
    const previousShown = c.coverImage || null;
    c.coverImage = previewUrl;
    BoardView.openCardDetail(cardId, AppState.role);
    if (typeof AppState !== "undefined" && AppState.refresh) AppState.refresh();
    showToast("Uploading photo…");

    let uploadFile = file;
    if (window.API?.files?.prepare) {
      try { uploadFile = await API.files.prepare(file); } catch (e) {}
    }
    if (uploadFile.size > 8 * 1024 * 1024) {
      c.coverImage = previousShown;
      URL.revokeObjectURL(previewUrl);
      showToast("Image too large");
      BoardView.openCardDetail(cardId, AppState.role);
      if (typeof AppState !== "undefined" && AppState.refresh) AppState.refresh();
      return;
    }

    // Always keep a durable copy in IndexedDB first so refresh cannot wipe
    // the photo even if the card is still local-only.
    if (typeof CoverCache !== "undefined" && CoverCache.save) {
      try { await CoverCache.save(c, { file: uploadFile }); } catch (e) {}
    }

    let ownerDbId = null;
    if (window.__AURUM_LIVE__ && window.API) {
      try {
        ownerDbId = await BoardView._ensureCoverCardDbId(c);
      } catch (e) {
        console.warn("[changeCover] could not ensure card row", e);
      }
      if (!ownerDbId) {
        ownerDbId = BoardView._isCardUuid(c.dbId) ? c.dbId : (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : null);
        if (ownerDbId) c.dbId = ownerDbId;
      }
    }

    let uploaded = null;
    if (window.__AURUM_LIVE__ && window.API && ownerDbId) {
      try {
        uploaded = await API.files.upload({ file: uploadFile, ownerType: "card", ownerId: ownerDbId, visibility: "public" });
        if (uploaded?.id) {
          try { await API.cards.update(ownerDbId, { cover_file_id: uploaded.id }); } catch (linkErr) {
            console.warn("[changeCover] cover uploaded but card link failed", linkErr);
          }
          if (previousFileId && previousFileId !== uploaded.id) {
            const gone = await BoardView._deleteStoredFile(previousFileId);
            if (!gone) {
              try { await API.cards.update(ownerDbId, { cover_file_id: previousFileId }); } catch (err) {}
            } else {
              BoardView._retargetCover(previousFileId, previousShown, uploaded.url, uploaded.id);
            }
          }
          c.coverImage = uploaded.url || c.coverImage;
          c.coverFileId = uploaded.id;
          const source = (DATA.cards || []).find(x => x && x.dbId === ownerDbId);
          if (source && source !== c) {
            source.coverImage = uploaded.url;
            source.coverFileId = uploaded.id;
          }
        } else if (uploaded?.url) {
          c.coverImage = uploaded.url;
        }
      } catch (e) {
        console.warn("[changeCover] upload failed", e);
      }
    }

    if (uploaded?.url) {
      c.coverImage = uploaded.url;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (typeof CoverCache !== "undefined" && CoverCache.save) {
        try { await CoverCache.save(c, { remoteUrl: uploaded.url, file: uploadFile }); } catch (e) {}
      }
    } else {
      // Fall back to a data URL so refresh still shows the photo from IndexedDB.
      try {
        const cached = typeof CoverCache !== "undefined" ? await CoverCache.read(c) : null;
        if (cached) c.coverImage = cached;
      } catch (e) {}
    }

    if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
    showToast("✓ Cover photo set");
    BoardView.openCardDetail(cardId, AppState.role);
    if (typeof AppState !== "undefined" && AppState.refresh) AppState.refresh();
  },
  async removeCover(cardId) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const fileId = BoardView._coverFileId(c);
    const url = c.coverImage || null;

    // Clearing cover_file_id only unlinks the photo. The file row stays on
    // the card, and bootstrap.js lists every card file that isn't the
    // current cover under Attachments — so the photo came back on refresh.
    // Delete the file first. A failed delete leaves the cover in place.
    if (fileId && !(await BoardView._deleteStoredFile(fileId))) return;

    if (window.__AURUM_LIVE__ && window.API && c.dbId) {
      try { await API.cards.update(c.dbId, { cover_file_id: null }); } catch (e) {}
    }
    if (typeof CoverCache !== "undefined" && CoverCache.remove) {
      try { await CoverCache.remove(c); } catch (e) {}
    }

    BoardView._forgetAttachment({ fileId, url, dataUrl: url });
    c.coverImage = null;
    c.coverFileId = null;
    if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
    showToast("✓ Cover photo removed");
    BoardView.openCardDetail(cardId, AppState.role);
    AppState.refresh();
  },

  // ---- Attachments (real file picker) ----
  addAttachment(cardId) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true; // allow selecting several photos/files at once
    input.onchange = async () => {
      const files = Array.from(input.files || []);
      if (!files.length) return;
      c.attachments = c.attachments || [];

      const queued = files.map(file => {
        const type = file.type.startsWith("image/") ? "image"
                   : file.type === "application/pdf" ? "pdf"
                   : file.type.startsWith("audio/") ? "voice" : "file";
        const sizeStr = file.size > 1048576 ? (file.size/1048576).toFixed(1) + " MB" : Math.round(file.size/1024) + " KB";
        const previewUrl = type === "image" ? URL.createObjectURL(file) : "";
        const item = { name: file.name, type, size: sizeStr, url: previewUrl || undefined };
        c.attachments.push(item);
        return { file, item, previewUrl };
      });
      BoardView.openCardDetail(cardId, AppState.role);
      showToast(files.length > 1 ? `Uploading ${files.length} files…` : `Uploading ${files[0].name}…`);

      for (const { file, item, previewUrl } of queued) {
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
          item.url = uploaded.url;
          item.fileId = uploaded.id;
          if (previewUrl) URL.revokeObjectURL(previewUrl);
        } else if (previewUrl) {
          item.url = previewUrl;
        } else {
          await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => {
              item.dataUrl = reader.result;
              resolve();
            };
            reader.onerror = () => resolve();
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
    return (DATA.users || []).filter(u => u.active !== false && (u.roleId || u.role) !== "client");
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
    const hideClient = (AppState.role || "").toLowerCase() === "designer";
    const html = `
      <div class="modal-header">
        <div><h2 class="modal-title">Manage Watchers</h2><div class="modal-subtitle">${c.title}</div></div>
        <button class="modal-close" onclick="BoardView.openCardDetail('${cardId}','${AppState.role}')">×</button>
      </div>
      <div class="modal-body">
        ${cl && !hideClient ? `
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
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    // Always include the card's OWN current board, even if it has a
    // clientId - otherwise, for any card actually sitting on a client
    // board, no option here ever matches c.boardId, and the <select>
    // silently falls back to whichever board happens to be first in the
    // list (e.g. "Production Floor") instead of the card's real board.
    // That mismatch is what caused "Production Floor" to appear
    // pre-selected and moves to silently corrupt the card's board/column.
    //
    // For the CLIENT role specifically, the board dropdown is locked to
    // ONLY their own board - internal boards (Designer Board, Production
    // Floor, etc.) must never appear as an option here, or a client could
    // move their own card directly onto one, bypassing the approval/sync
    // flow entirely. They still get full freedom to pick ANY phase within
    // their own board via the second dropdown.
    const roleNow = (AppState.role || "").toLowerCase();
    const boardOpts = (roleNow === "client" || roleNow === "designer")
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
              ${(roleNow === "designer" && typeof designerSelectableColumns === "function" ? designerSelectableColumns(getBoard(c.boardId).columns, c.status) : getBoard(c.boardId).columns).map(co => `<option value="${co.id}" ${co.id === c.status ? "selected" : ""}>${co.name}</option>`).join("")}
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
    const roleNow = (AppState.role || "").toLowerCase();
    const cols = roleNow === "designer" && typeof designerSelectableColumns === "function"
      ? designerSelectableColumns(b.columns)
      : b.columns;
    document.getElementById("mv_col").innerHTML = cols.map(co => `<option value="${co.id}">${co.name}</option>`).join("");
  },
  async doMoveCard(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    const newBoard = document.getElementById("mv_board").value;
    const newCol = document.getElementById("mv_col").value;
    if (!c) return;
    const fromBoardId = c.boardId;
    const fromStatus = c.status;

    // Moving a client's design directly onto the Designer Board must go
    // through the same approval flow as Approve/Accept Order - otherwise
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
        if (typeof announceCardMoved === "function") {
          announceCardMoved(c, fromBoardId, fromStatus, moved.designerBoard.id, moved.targetColumnId);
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
    // the selected board (a mismatch that previously happened silently -
    // see the boardOpts fix in moveCard() above for the root cause), stop
    // here instead of writing an invalid boardId/status onto the card.
    // Without this, the card's status could end up referencing a column id
    // that doesn't exist on its own new board, showing "undefined" in the
    // toast/activity log and making the card vanish from every column.
    if (!b || !co) {
      showToast("✗ Could not move card - invalid board/list selection. Please reopen and try again.");
      return;
    }
    if ((AppState.role || "").toLowerCase() === "designer" && typeof columnIsAfterOrderConfirm === "function" && columnIsAfterOrderConfirm(b.columns, co)) {
      showToast("Your work ends when the order is confirmed");
      return;
    }

    c.boardId = newBoard;
    c.status = newCol;
    const peers = DATA.cards.filter(x => x !== c && x.boardId === newBoard && x.status === newCol && !x.archived);
    c.position = peers.reduce((max, x) => Math.max(max, x.position ?? 0), -1) + 1;
    c.activity = c.activity || [];
    c.activity.unshift({ time: "just now", text: `Moved to ${b.name} › ${co.name}` });
    closeModal();
    AppState.refresh();
    setTimeout(() => BoardView._revealColumn(BoardView._matchingScreenColumn(c, newCol)), 90);
    // This card may be a Designer Board mirror of a client's real order
    // (ensureDesignerBoardCard creates it by spreading the client card, so
    // it shares the SAME dbId). Moving it via the API would overwrite the
    // shared backend row's board/column - which is what the client's own
    // card also reads - making the order vanish from the client's board
    // after a refresh. Only persist to the backend for a card's own real
    // move; the mirror's position is already persisted via localStorage
    // through syncLinkedClientCard below.
    const isMirrorCard = !!c.sourceCardId;
    if (!isMirrorCard && isLiveMode() && c.dbId && isUuid(newBoard) && isUuid(newCol)) {
      try { await API.cards.move(c.dbId, { boardId: newBoard, columnId: newCol, position: c.position ?? 0 }); }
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
    // notification internally - calling notifyClientOfCardPhaseChange again
    // here would send it twice for the same move.)
    if (typeof syncLinkedClientCard === "function") {
      syncLinkedClientCard(c, b, co, { activityText: `Design moved to ${co.name}` });
    } else if (typeof notifyClientOfCardPhaseChange === "function") {
      notifyClientOfCardPhaseChange(c, b, co);
    }
    if (typeof maybeHandOffConfirmedOrder === "function") {
      maybeHandOffConfirmedOrder(c, co);
    }
    if (typeof announceCardMoved === "function") {
      announceCardMoved(c, fromBoardId, fromStatus, newBoard, newCol);
    }
    const designerConfirmed = (AppState.role || "").toLowerCase() === "designer" && typeof isOrderConfirmedPhase === "function" && isOrderConfirmedPhase(co.name);
    showToast(designerConfirmed ? "Order confirmed. Your design work is complete." : `✓ Moved to ${b.name} › ${co.name}`);
    closeModal();
    AppState.refresh();
  },

  // Accept a client-submitted order: routes it to the Designer Board using
  // the card's own unique id (c.id, e.g. ORD-503) - every order keeps that
  // same id as it moves, so it's traceable end-to-end.
  async acceptOrder(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;

    const fromBoard = getBoard(c.clientBoardId || c.boardId);
    const moved = moveCardToDesignerBoard(c, {
      approverName: "System",
      activityText: `Order ${c.id} accepted and moved to Designer Board`,
    });
    if (!moved) { showToast("✗ Designer Board not found"); return; }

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
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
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
  // One order is stored as several cards: the client's card, the designer
  // copy, and the production hand-off. They share an id, a database id, or
  // a link. Removing only the one on screen left the other copy in the
  // column, which then sorted to the top.
  _cardFamily(seed) {
    const all = DATA.cards || [];
    const picked = new Set();
    const queue = seed ? [seed] : [];
    const tied = (a, b) => {
      if (!a || !b || a === b) return false;
      if (a.id && b.id && a.id === b.id) return true;
      if (a.dbId && b.dbId && a.dbId === b.dbId) return true;
      if (a.sourceCardId && (a.sourceCardId === b.id || a.sourceCardId === b.dbId)) return true;
      if (b.sourceCardId && (b.sourceCardId === a.id || b.sourceCardId === a.dbId)) return true;
      if (a.linkedCardId && a.linkedCardId !== a.id && (a.linkedCardId === b.id || a.linkedCardId === b.dbId)) return true;
      if (b.linkedCardId && b.linkedCardId !== b.id && (b.linkedCardId === a.id || b.linkedCardId === a.dbId)) return true;
      if (a.id && (b.id === `${a.id}-DES` || b.id === `${a.id}-PROD`)) return true;
      if (b.id && (a.id === `${b.id}-DES` || a.id === `${b.id}-PROD`)) return true;
      const marked = (card, other) => (card.labels || []).some(l => {
        const s = String(l || "");
        return s.startsWith("handoff:") && (s === `handoff:${other.dbId}` || s === `handoff:${other.id}`);
      });
      return marked(a, b) || marked(b, a);
    };
    while (queue.length) {
      const cur = queue.pop();
      if (!cur || picked.has(cur)) continue;
      picked.add(cur);
      all.forEach(c => {
        if (!picked.has(c) && tied(cur, c)) queue.push(c);
      });
    }
    return [...picked];
  },

  async deleteCard(cardId) {
    BoardView.closeCardMenu();
    if (!confirm("Remove this card permanently?")) return;
    const seed = (DATA.cards || []).find(x => x.id === cardId);
    if (!seed) return;
    const family = BoardView._cardFamily(seed);
    const removed = [];
    family.forEach(c => {
      const idx = (DATA.cards || []).indexOf(c);
      if (idx < 0) return;
      removed.push(DATA.cards[idx]);
      DATA.cards.splice(idx, 1);
      if (BoardView._orderRank) BoardView._orderRank.delete(c.id);
    });
    const remembered = [];
    removed.forEach(c => {
      if (c.id) remembered.push(c.id);
      if (c.dbId) remembered.push(c.dbId);
      if (c.sourceCardId) remembered.push(c.sourceCardId);
      if (c.linkedCardId) remembered.push(c.linkedCardId);
    });
    if (typeof forgetPersistedOrderCopies === "function") forgetPersistedOrderCopies(remembered);
    const dbIds = [...new Set(removed.map(c => c.dbId).filter(id => id && isUuid(id)))];
    if (isLiveMode() && dbIds.length) {
      const failures = [];
      for (const id of dbIds) {
        try { await API.cards.delete(id); }
        catch (e) { failures.push(e); }
      }
      if (failures.length === dbIds.length) {
        removed.forEach(c => DATA.cards.push(c));
        showToast("Could not remove that card. Please try again.");
        AppState.refresh();
        return;
      }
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
  if (!e.target.closest || !e.target.closest(".card-title-menu") && !e.target.closest(".card-title-menu-btn")) {
    document.querySelectorAll(".card-title-menu").forEach(el => { el.hidden = true; });
  }
});
// Close the image lightbox on Escape.
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && typeof BoardView !== "undefined" && BoardView.closeImagePreview) {
    BoardView.closeImagePreview();
  }
});