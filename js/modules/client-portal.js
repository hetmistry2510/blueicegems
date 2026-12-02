/* ===========================================
   Client Portal Module
   (Renders when role = client; client = Indi Jewels / c1)
   =========================================== */

// ============================================================
// Team-member list kept in this browser (name, email, permissions).
// Passwords are not stored here. Live sign-in uses the server account.
// ============================================================
const CLIENT_SUBUSERS_KEY = "aurum_client_subusers_v1";
const CLIENT_NOTIF_KEY = "aurum_client_notif_prefs_v1";
const CLIENT_TASKS_KEY = "aurum_client_tasks_v1";

function _loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    console.warn("[persist] failed to read " + key, e);
    return fallback;
  }
}

// When localStorage is completely full, even tiny writes fail. Free up
// space by removing card-media entries for cards that no longer exist
// (leftover from deleted/old test cards), then let the caller retry.
function _pruneStaleCardMedia() {
  let removed = 0;
  try {
    const validIds = new Set();
    (DATA.cards || []).forEach(c => {
      if (c.id) validIds.add(c.id);
      if (c.dbId) validIds.add(c.dbId);
    });
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(CLIENT_CARD_MEDIA_PREFIX)) continue;
      const cardId = key.slice(CLIENT_CARD_MEDIA_PREFIX.length);
      if (!validIds.has(cardId)) {
        localStorage.removeItem(key);
        removed++;
      }
    }
  } catch (e) {
    console.warn("[persist] failed to prune stale card media", e);
  }
  if (removed) console.info(`[persist] freed space by removing ${removed} stale card-media entr${removed === 1 ? "y" : "ies"}`);
  return removed;
}

// Last-resort: remove every cached card-media entry (not just orphaned
// ones), so small critical writes (designer links, approval status) can
// always succeed even if storage is full of legitimately-still-used media.
function _clearAllCardMedia() {
  let removed = 0;
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(CLIENT_CARD_MEDIA_PREFIX)) {
        localStorage.removeItem(key);
        removed++;
      }
    }
  } catch (e) {
    console.warn("[persist] failed to clear card media", e);
  }
  if (removed) console.info(`[persist] storage still full - cleared all ${removed} cached card-media entries to make room`);
  return removed;
}

function _saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return; }
  catch (e) {
    if (e && e.name === "QuotaExceededError") {
      if (_pruneStaleCardMedia() > 0) {
        try { localStorage.setItem(key, JSON.stringify(value)); return; }
        catch (e2) { /* still full - fall through to the harder clear below */ }
      }
      if (_clearAllCardMedia() > 0) {
        try { localStorage.setItem(key, JSON.stringify(value)); return; }
        catch (e3) { console.warn("[persist] failed to write " + key + " even after clearing all card media", e3); return; }
      }
    }
    console.warn("[persist] failed to write " + key, e);
  }
}

// One localStorage key PER CARD (instead of one shared key holding every
// card's media together) - so one card's photo/voice data can never cause
// another card's save to fail, and a single "too big" card is easy to trim
// on its own instead of risking the whole combined blob.
const LEGACY_CLIENT_CARD_MEDIA_KEY = "aurum_client_card_media_v1"; // legacy - migrated away from below
const CLIENT_CARD_MEDIA_PREFIX = "aurum_client_card_media_v2:";

function _cardMediaKey(cardId) {
  return CLIENT_CARD_MEDIA_PREFIX + cardId;
}

function _readCardMediaEntry(cardId) {
  try {
    const raw = localStorage.getItem(_cardMediaKey(cardId));
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    console.warn("[persist] failed to read card media for " + cardId, e);
    return null;
  }
}

// ROOT-CAUSE FIX: this used to persist raw base64 dataUrls (cover photo,
// voice note, attachments, comment attachments) straight into localStorage.
// A single photo/recording can be several MB as base64, localStorage's
// total quota is only ~5-10MB, and every card wrote its media TWICE (once
// under card.id, once under card.dbId) - so a handful of cards could fill
// the quota outright. Once full, writes for OTHER cards' media silently
// failed/got trimmed (see _saveCardMediaEntry's fallback chain below),
// which is what made cover photos/voice notes "disappear after refresh."
//
// The fix: localStorage may only ever cache a real, already-uploaded
// backend URL (a short string) - never a data: URI. Base64 is still fine
// to hold in the in-memory DATA.cards object for an instant local preview
// during the current session; it just never gets written to disk here.
// Once the real upload confirms and the card is patched with its
// cover_file_id/voice_note_file_id (see voice-order.js), the backend
// becomes the source of truth via bootstrap.js's mapCards(), and this
// cache is only a fast-path fallback for the moment right after upload.
function _persistableMediaValue(value) {
  if (!value || typeof value !== "string") return null;
  if (value.startsWith("data:") || value.startsWith("blob:")) return null;
  return value;
}
function _persistableAttachments(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map(a => {
      if (!a) return a;
      const url = a.url && !String(a.url).startsWith("blob:") ? a.url : undefined;
      const fileUrl = a.fileUrl && !String(a.fileUrl).startsWith("blob:") ? a.fileUrl : undefined;
      const dataUrl = a.dataUrl && !String(a.dataUrl).startsWith("data:") && !String(a.dataUrl).startsWith("blob:")
        ? a.dataUrl
        : undefined;
      if (!url && a.dataUrl) return { ...a, url, fileUrl, dataUrl: undefined };
      if (url === a.url && fileUrl === a.fileUrl && dataUrl === a.dataUrl) return a;
      return { ...a, url, fileUrl, dataUrl };
    })
    .filter(Boolean);
}
function _persistableComments(list) {
  if (!Array.isArray(list)) return [];
  // Only attachment URLs are worth caching here - comment text/author/time
  // are already the backend's own data (card_comments), sourced fresh via
  // mapCards() on every load. Caching the full comment objects duplicated
  // them forever with no way to shrink as a card accumulated more comments
  // over its lifetime - a slow leak that eventually refills localStorage
  // even after the base64 fix. rehydrateClientCardMedia() below only reads
  // `.attachments` back out, matched by array position, so trimming every
  // other field is safe as long as the array length/order is preserved.
  return list.map(cm => ({ attachments: _persistableAttachments(cm && cm.attachments) }));
}

function persistClientCardMedia(card) {
  if (!card) return;
  const entry = {
    coverImage: _persistableMediaValue(card.coverImage),
    voiceNote: _persistableMediaValue(card.voiceNote),
    attachments: _persistableAttachments(card.attachments),
    comments: _persistableComments(card.comments),
  };
  // Write under BOTH keys. Production/Designer mirrors are rebuilt from
  // localStorage on refresh and often look up media by display id
  // (001-5-PROD) before dbId is reliable. Keeping only dbId made covers
  // disappear after refresh on those copies.
  if (card.dbId) _saveCardMediaEntry(card.dbId, entry);
  if (card.id && card.id !== card.dbId) _saveCardMediaEntry(card.id, entry);
  if (!card.dbId && card.id) _saveCardMediaEntry(card.id, entry);
}

// Try to save; if it still doesn't fit (huge recording + image together),
// prune old/orphaned entries first, then progressively drop the voice note,
// then the image, rather than losing everything.
function _saveCardMediaEntry(cardId, entry) {
  const key = _cardMediaKey(cardId);
  try {
    localStorage.setItem(key, JSON.stringify(entry));
    return;
  } catch (e) {
    if (e && e.name === "QuotaExceededError" && _pruneStaleCardMedia() > 0) {
      try { localStorage.setItem(key, JSON.stringify(entry)); return; }
      catch (e2) { /* fall through to progressive trimming below */ }
    }
    console.warn("[persist] card media too large, dropping voice note for " + cardId, e);
  }
  try {
    localStorage.setItem(key, JSON.stringify({ ...entry, voiceNote: null }));
    return;
  } catch (e) {
    console.warn("[persist] card media still too large, dropping cover image too for " + cardId, e);
  }
  try {
    localStorage.setItem(key, JSON.stringify({ ...entry, voiceNote: null, coverImage: null, attachments: [], comments: entry.comments ? entry.comments.map(cm => ({ ...cm, attachments: [] })) : [] }));
  } catch (e) {
    console.warn("[persist] could not persist any card media for " + cardId, e);
  }
}

function rehydrateClientCardMedia() {
  // NOTE: pruning stale entries used to happen right here, but this function
  // runs BEFORE rehydrateDesignerBoardLinks() has reconstructed the
  // Designer Board's synthetic "-DES" card copy. At that point the designer
  // card doesn't exist in DATA.cards yet, so pruning treated its saved
  // media as orphaned and deleted it - wiping the cover photo/voice note
  // right before rehydrateDesignerBoardLinks() needed to read it back.
  // Pruning now happens once, later, from bootstrap.js - after BOTH this
  // function and rehydrateDesignerBoardLinks() have run - see there.

  // Migrate any old shared-blob entries (from before the per-card key
  // change above) so cards created before this fix aren't silently dropped.
  const legacy = _loadJSON(LEGACY_CLIENT_CARD_MEDIA_KEY, null);
  if (legacy && typeof legacy === "object") {
    Object.entries(legacy).forEach(([id, entry]) => _saveCardMediaEntry(id, entry));
    try { localStorage.removeItem(LEGACY_CLIENT_CARD_MEDIA_KEY); } catch (e) {}
  }

  (DATA.cards || []).forEach(c => {
    // Prefer the dbId entry. That is the key persistClientCardMedia writes,
    // so it is the list after a delete. The display-code key is only a
    // leftover and must not put a removed image back.
    const saved = (c.dbId && _readCardMediaEntry(c.dbId)) || _readCardMediaEntry(c.id);
    if (!saved) return;
    // Remember what the backend ALREADY supplied before merging, so we know
    // afterward which parts of `saved` were actually needed vs. dead weight.
    const backendHadCover = !!c.coverImage;
    const backendHadVoice = !!c.voiceNote;
    const backendHadAttachments = Array.isArray(c.attachments) && c.attachments.length > 0;

    // Only fill in what the backend didn't already provide (via mapCards()).
    // Local storage is a fallback for older/demo data, not a source of
    // truth to override with - overwriting unconditionally here used to
    // stomp correctly-fetched cover photos/voice notes/attachments with
    // whatever a stale local cache happened to hold, making it look like
    // persistence was still broken even after the backend fix.
    if (!c.coverImage && typeof saved.coverImage !== "undefined") c.coverImage = saved.coverImage || null;
    if (!c.voiceNote && typeof saved.voiceNote !== "undefined") c.voiceNote = saved.voiceNote || null;
    if ((!Array.isArray(c.attachments) || c.attachments.length === 0) && typeof saved.attachments !== "undefined") {
      c.attachments = Array.isArray(saved.attachments) ? saved.attachments : [];
    }
    // Comment attachments aren't stored by the backend yet - merge them
    // back onto the backend's own comment list by position, only when the
    // counts still match (avoids misattaching if another session/browser
    // added comments in between).
    if (Array.isArray(saved.comments) && Array.isArray(c.comments) && saved.comments.length === c.comments.length) {
      c.comments = c.comments.map((cm, i) => saved.comments[i]?.attachments?.length
        ? { ...cm, attachments: saved.comments[i].attachments }
        : cm);
    }

    // SELF-PRUNING CACHE: anything the backend already resolved is now dead
    // weight - keeping it in localStorage forever is exactly how the quota
    // slowly refills over a card's lifetime, even with the smaller
    // (URL-only) payloads from the base64 fix. Rewrite the entry to hold
    // ONLY what the backend still can't supply on its own (comment
    // attachment URLs - the one thing with no backend column yet), and
    // drop the entry entirely once there's nothing left to keep. This also
    // cleans up the old duplicate id-keyed entry from before this fix.
    const stillNeeded = {
      coverImage: backendHadCover ? null : (saved.coverImage || null),
      voiceNote: backendHadVoice ? null : (saved.voiceNote || null),
      attachments: backendHadAttachments ? [] : (Array.isArray(saved.attachments) ? saved.attachments : []),
      comments: Array.isArray(saved.comments) ? saved.comments : [],
    };
    const nothingLeft = !stillNeeded.coverImage && !stillNeeded.voiceNote
      && stillNeeded.attachments.length === 0
      && stillNeeded.comments.every(cm => !(cm && cm.attachments && cm.attachments.length));

    const id = c.dbId || c.id;
    const otherId = id === c.dbId ? c.id : c.dbId;
    if (nothingLeft) {
      try { localStorage.removeItem(_cardMediaKey(id)); } catch (e) {}
    } else {
      _saveCardMediaEntry(id, stillNeeded);
    }
    if (otherId) { try { localStorage.removeItem(_cardMediaKey(otherId)); } catch (e) {} }
  });
}

// ============================================================
// Production Floor hand-off - once a design reaches "Order Confirmed", it's
// handed off to Production Floor's own "Order Confirmed" column as a fresh,
// client-side-only card (handOffToProductionFloor in boards-data.js). Same
// problem as the Designer Board link above: the backend doesn't know this
// card exists, so without saving it here it would vanish on every refresh.
// ============================================================
const CLIENT_PRODUCTION_LINK_PREFIX = "aurum_client_production_link_v1:";

function _productionLinkKey(sourceCardId) {
  return CLIENT_PRODUCTION_LINK_PREFIX + sourceCardId;
}

function persistProductionHandoff(sourceCard, productionCard) {
  if (!sourceCard || !productionCard) return;
  const record = {
    sourceCardId: sourceCard.id || null,
    sourceDbId: sourceCard.dbId || null,
    productionCardId: productionCard.id || null,
    productionDbId: productionCard.dbId || null,
    productionBoardId: productionCard.boardId || null,
    productionStatus: productionCard.status || null,
    title: sourceCard.title || productionCard.title || null,
    description: sourceCard.description || productionCard.description || null,
    clientId: sourceCard.clientId || productionCard.clientId || null,
    clientName: sourceCard.clientName || productionCard.clientName || null,
    priority: sourceCard.priority || productionCard.priority || null,
    metal: sourceCard.metal || productionCard.metal || null,
    icon: sourceCard.icon || productionCard.icon || null,
    budget: sourceCard.budget ?? productionCard.budget ?? null,
    dueDate: sourceCard.dueDate ?? productionCard.dueDate ?? null,
    orderDetails: sourceCard.orderDetails || productionCard.orderDetails || null,
  };
  if (record.sourceCardId) _saveJSON(_productionLinkKey(record.sourceCardId), record);
  if (record.sourceDbId) _saveJSON(_productionLinkKey(record.sourceDbId), record);
}

// ROOT-CAUSE FIX: persistProductionHandoff() above is only ever called ONCE,
// at the moment of the initial Client → Production hand-off, and it snapshots
// productionStatus as whatever column the card started in ("Order Confirmed").
// Nothing ever called it again after that - so every subsequent move the HOD/
// production team made on this card (CAD, Wax Model, Casting, ...) updated
// c.status in memory only. The next page refresh wipes DATA.cards and rebuilds
// this synthetic card from the ORIGINAL stale snapshot via
// rehydrateProductionHandoffs(), silently resetting it back to "Order
// Confirmed" - undoing all production progress. This is called from every
// move path (cardDrop/doMoveCard in kanban.js, and the reverse Client→
// Production sync below) to keep the persisted snapshot's phase current.
// It's a no-op if no hand-off record exists yet for this card (e.g. any
// other, unrelated card being moved), so it's safe to call unconditionally.
function persistProductionCardStatus(productionCard) {
  if (!productionCard) return;
  const col = typeof getBoardColumn === "function"
    ? getBoardColumn(productionCard.boardId, productionCard.status)
    : ((DATA.boards || []).find(b => b.id === productionCard.boardId)?.columns || [])
      .find(c => c.id === productionCard.status);
  const statusName = col?.name || null;
  const candidateIds = [
    productionCard.id,
    productionCard.sourceCardId,
    productionCard.linkedCardId,
    productionCard.dbId,
  ].filter(Boolean);
  let touched = false;
  candidateIds.forEach(id => {
    const key = _productionLinkKey(id);
    const existing = _loadJSON(key, null);
    if (!existing) return;
    existing.productionStatus = productionCard.status;
    existing.productionStatusName = statusName;
    existing.productionBoardId = productionCard.boardId;
    if (productionCard.dbId) existing.productionDbId = productionCard.dbId;
    if (productionCard.id) existing.productionCardId = productionCard.id;
    _saveJSON(key, existing);
    touched = true;
  });
  // Always keep a placement record keyed by the visible card id too.
  if (productionCard.id) {
    const key = _productionLinkKey(productionCard.id);
    const existing = _loadJSON(key, null) || {
      sourceCardId: productionCard.sourceCardId || null,
      productionCardId: productionCard.id,
    };
    existing.productionStatus = productionCard.status;
    existing.productionStatusName = statusName;
    existing.productionBoardId = productionCard.boardId;
    if (productionCard.dbId) existing.productionDbId = productionCard.dbId;
    existing.productionCardId = productionCard.id;
    _saveJSON(key, existing);
    touched = true;
  }
  if (typeof persistCardPlacement === "function") persistCardPlacement(productionCard);
  return touched;
}

// Universal last-known column for any card (live or local). Saved as both
// id and name so a board UUID change cannot shove the card back to column 1.
const CARD_PLACEMENT_PREFIX = "aurum_card_placement_v1:";

function persistCardPlacement(card) {
  if (!card || (!card.id && !card.dbId)) return;
  const board = (DATA.boards || []).find(b => b.id === card.boardId);
  const col = (board?.columns || []).find(c => c.id === card.status);
  const entry = {
    boardId: card.boardId || null,
    boardName: board?.name || null,
    columnId: card.status || null,
    columnName: col?.name || null,
    updatedAt: Date.now(),
  };
  if (card.id) _saveJSON(CARD_PLACEMENT_PREFIX + card.id, entry);
  if (card.dbId && card.dbId !== card.id) _saveJSON(CARD_PLACEMENT_PREFIX + card.dbId, entry);
}

function readCardPlacement(card) {
  if (!card) return null;
  return (card.id && _loadJSON(CARD_PLACEMENT_PREFIX + card.id, null))
    || (card.dbId && _loadJSON(CARD_PLACEMENT_PREFIX + card.dbId, null))
    || null;
}

function rehydrateCardPlacements() {
  (DATA.cards || []).forEach(card => {
    const saved = readCardPlacement(card);
    if (!saved) return;
    const board = (saved.boardId && (DATA.boards || []).find(b => b.id === saved.boardId))
      || (saved.boardName && (DATA.boards || []).find(b => b.name === saved.boardName))
      || (DATA.boards || []).find(b => b.id === card.boardId);
    if (!board) return;
    if (saved.boardId && (DATA.boards || []).some(b => b.id === saved.boardId)) {
      card.boardId = saved.boardId;
    } else if (saved.boardName) {
      const byName = (DATA.boards || []).find(b => b.name === saved.boardName);
      if (byName) card.boardId = byName.id;
    }
    const home = (DATA.boards || []).find(b => b.id === card.boardId) || board;
    let next = _statusOnBoard(home, saved.columnId, saved.columnName);
    if (!next && saved.columnName) {
      if (typeof BoardView !== "undefined" && BoardView._columnIdByName) {
        next = BoardView._columnIdByName(home, saved.columnName);
      } else if (typeof normalizeBoardColumnName === "function") {
        const want = normalizeBoardColumnName(saved.columnName);
        next = (home.columns || []).find(c => normalizeBoardColumnName(c.name) === want)?.id || null;
      }
    }
    if (next) card.status = next;
  });
}

// Map a saved column id onto the current board. After live boards replace
// demo ids (b2 / "cad"), old productionStatus values no longer match — and
// the card was dumped into column 0 on every refresh.
function _statusOnBoard(board, statusId, statusNameHint) {
  if (!board) return statusId || null;
  const cols = board.columns || [];
  if (statusId && cols.some(c => c.id === statusId)) return statusId;

  let name = statusNameHint || null;
  if (!name) {
    for (const b of (DATA.boards || [])) {
      const hit = (b.columns || []).find(c => c.id === statusId);
      if (hit) { name = hit.name; break; }
    }
  }
  if (!name && typeof statusId === "string") {
    const demo = {
      new: "Designer Request",
      new_design_request: "Designer Request",
      designer_request: "Designer Request",
      in_designer: "In Designer",
      progress: "Design in Progress",
      design_in_progress: "Design in Progress",
      design_revision: "Design Revision",
      design_completed: "Design Completed",
      sent_to_customer: "Sent to Customer",
      awaiting_confirmation: "Awaiting Confirmation",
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
    };
    name = demo[statusId] || null;
  }
  if (name && typeof BoardView !== "undefined" && BoardView._columnIdByName) {
    const mapped = BoardView._columnIdByName(board, name);
    if (mapped) return mapped;
  }
  if (name && typeof normalizeBoardColumnName === "function") {
    const want = normalizeBoardColumnName(name);
    const hit = cols.find(c => normalizeBoardColumnName(c.name) === want
      || (want === "order confirmed" && normalizeBoardColumnName(c.name) === "confirmed order")
      || (want === "confirmed order" && normalizeBoardColumnName(c.name) === "order confirmed"));
    if (hit) return hit.id;
  }
  return null;
}

// Rebuild every Production Floor hand-off card from the saved links. Must
// run both at startup and after every live-data refresh (see bootstrap.js),
// same reasoning as rehydrateDesignerBoardLinks - this synthetic card only
// ever exists in DATA.cards, so a fresh server fetch wipes it otherwise.
function rehydrateProductionHandoffs(productionBoard) {
  if (!DATA.cards) DATA.cards = [];
  const board = productionBoard || (typeof getProductionFloorBoard === "function" ? getProductionFloorBoard() : (typeof getBoard === "function" ? getBoard("b2") : null));

  // Real production copies created by the server carry labels ["handoff:<card uuid>"].
  // They must stay off the designer board even when this browser never
  // saved a local hand-off note.
  (DATA.cards || []).forEach(c => {
    if ((c.labels || []).some(l => String(l).startsWith("handoff:"))) c.hiddenFromDesigner = true;
  });

  const records = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(CLIENT_PRODUCTION_LINK_PREFIX)) {
        const raw = localStorage.getItem(key);
        if (raw) { try { records.push(JSON.parse(raw)); } catch (e) {} }
      }
    }
  } catch (e) {
    console.warn("[persist] failed to read production links", e);
  }

  const seen = new Set();
  records.forEach(record => {
    const sourceCardId = record.sourceCardId || null;
    const sourceDbId = record.sourceDbId || null;
    const productionCardId = record.productionCardId || `${sourceCardId || "CARD"}-PROD`;
    const key = `${sourceCardId || ""}:${sourceDbId || ""}:${productionCardId}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (_skipForeignClientRecord(record)) return;

    const sourceCard = (DATA.cards || []).find(c => c.id === sourceCardId || (sourceDbId && c.dbId === sourceDbId && !c.hiddenFromDesigner && !(c.labels || []).some(l => String(l).startsWith("handoff:"))));
    const savedBoardId = record.productionBoardId || null;
    const productionBoardId = (savedBoardId && (DATA.boards || []).some(b => b.id === savedBoardId))
      ? savedBoardId
      : (board?.id || null);
    const marker = sourceDbId ? `handoff:${sourceDbId}` : null;
    // The server already saved this job on Production Floor. Keep that row
    // (it has the real column id) and do not rebuild a second local copy
    // that would point at a fake column and hide the real one.
    const serverCopy = marker
      ? (DATA.cards || []).find(c => (c.labels || []).includes(marker))
      : null;
    if (serverCopy) {
      serverCopy.hiddenFromDesigner = true;
      serverCopy.sourceCardId = sourceCard?.id || sourceCardId || serverCopy.sourceCardId || null;
      serverCopy.linkedCardId = sourceCard?.id || sourceCardId || serverCopy.linkedCardId || null;
      const home = (DATA.boards || []).find(b => b.id === serverCopy.boardId) || board;
      let mappedStatus = null;
      if (record.productionStatusName && typeof BoardView !== "undefined" && BoardView._columnIdByName) {
        mappedStatus = BoardView._columnIdByName(home, record.productionStatusName);
      }
      if (!mappedStatus) mappedStatus = _statusOnBoard(home, record.productionStatus || serverCopy.status, record.productionStatusName);
      if (mappedStatus) serverCopy.status = mappedStatus;
      if (sourceCard) {
        sourceCard.linkedCardId = serverCopy.id;
        if (!serverCopy.coverImage && sourceCard.coverImage) serverCopy.coverImage = sourceCard.coverImage;
        if (!serverCopy.voiceNote && sourceCard.voiceNote) {
          serverCopy.voiceNote = sourceCard.voiceNote;
          serverCopy.voiceFileId = sourceCard.voiceFileId || null;
          serverCopy.voiceNotes = Array.isArray(sourceCard.voiceNotes) ? sourceCard.voiceNotes.map(v => ({ ...v })) : [];
        }
        if (!(serverCopy.attachments || []).length && (sourceCard.attachments || []).length) {
          serverCopy.attachments = sourceCard.attachments;
        }
      }
      return;
    }
    // Same "do not match on dbId" caution as the Designer link rehydrate -
    // the production card shares the source card's dbId, so matching on
    // dbId here would find and overwrite the client's own real card.
    //
    // ROOT-CAUSE FIX (Designer Board card vanishing after refresh): the
    // Designer Board's "-DES" card ALSO carries sourceCardId === this
    // source card's id. The old lookup matched on sourceCardId alone, so on
    // every refresh it found the -DES card first, then Object.assign()ed the
    // production data over it - moving it onto Production Floor, flagging it
    // hiddenFromDesigner, and never creating the real "-PROD" card. Match the
    // exact production card id first, and only fall back to a card that is
    // actually ON the production board.
    let existingProduction = (DATA.cards || []).find(c => c !== sourceCard && c.id === productionCardId)
      || (DATA.cards || []).find(c =>
        c !== sourceCard &&
        c.boardId === productionBoardId &&
        (c.sourceCardId === sourceCardId || (sourceCard && c.sourceCardId === sourceCard.id))
      );

    if (sourceCard) {
      sourceCard.linkedCardId = productionCardId;
    }

    const targetBoard = (DATA.boards || []).find(b => b.id === productionBoardId) || board;
    // Prefer the saved column NAME so we do not fall back to Order Confirmed
    // when the column UUID changed after a live board recreate.
    let resolvedStatus = null;
    if (record.productionStatusName && typeof BoardView !== "undefined" && BoardView._columnIdByName) {
      resolvedStatus = BoardView._columnIdByName(targetBoard, record.productionStatusName);
    }
    if (!resolvedStatus) resolvedStatus = _statusOnBoard(targetBoard, record.productionStatus);
    if (!resolvedStatus && existingProduction) resolvedStatus = _statusOnBoard(targetBoard, existingProduction.status);
    const placement = typeof readCardPlacement === "function"
      ? readCardPlacement({ id: productionCardId, dbId: record.productionDbId })
      : null;
    if (!resolvedStatus && placement?.columnName && typeof BoardView !== "undefined" && BoardView._columnIdByName) {
      resolvedStatus = BoardView._columnIdByName(targetBoard, placement.columnName);
    }
    if (!resolvedStatus && placement?.columnId) resolvedStatus = _statusOnBoard(targetBoard, placement.columnId);
    // Last resort only — never preferred over a real saved stage.
    if (!resolvedStatus) resolvedStatus = targetBoard?.columns?.[0]?.id || null;
    const productionData = {
      id: productionCardId,
      dbId: record.productionDbId || null,
      boardId: productionBoardId,
      status: resolvedStatus,
      sourceCardId: sourceCard?.id || sourceCardId || null,
      linkedCardId: sourceCard?.id || sourceCardId || null,
      clientBoardId: sourceCard?.boardId || null,
      title: record.title || sourceCard?.title || null,
      description: record.description || sourceCard?.description || null,
      clientId: record.clientId || sourceCard?.clientId || null,
      clientName: record.clientName || sourceCard?.clientName || null,
      priority: record.priority || sourceCard?.priority || null,
      metal: record.metal || sourceCard?.metal || null,
      icon: record.icon || sourceCard?.icon || null,
      budget: record.budget ?? sourceCard?.budget ?? null,
      dueDate: record.dueDate ?? sourceCard?.dueDate ?? null,
      approvalStatus: "approved",
      accepted: true,
      archived: false,
      assignees: [],
      hiddenFromDesigner: true,
      coverImage: sourceCard?.coverImage ?? null,
      voiceNote: sourceCard?.voiceNote ?? null,
      voiceFileId: sourceCard?.voiceFileId ?? null,
      voiceNotes: Array.isArray(sourceCard?.voiceNotes) ? sourceCard.voiceNotes.map(v => ({ ...v })) : [],
      attachments: sourceCard?.attachments || [],
      comments: sourceCard?.comments || [],
      activity: existingProduction?.activity || [],
      orderDetails: record.orderDetails || sourceCard?.orderDetails || null,
    };

    if (!productionBoardId) return;

    if (!existingProduction) {
      productionData.activity = [{ time: "just now", text: `Order ${sourceCardId || ""} confirmed - handed off to Production Floor` }];
      DATA.cards.push(productionData);
    } else {
      Object.assign(existingProduction, productionData, { id: existingProduction.id });
    }
  });
}

// Save this client's current sub-user list (call after any add/edit/remove)
function subUserWithoutPassword(su) {
  if (!su || typeof su !== "object") return su;
  const copy = { ...su };
  delete copy.password;
  return copy;
}

function persistClientSubUsers(clientId) {
  const cl = clientById(clientId);
  if (!cl) return;
  const map = _loadJSON(CLIENT_SUBUSERS_KEY, {});
  map[clientId] = (cl.subUsers || []).map(subUserWithoutPassword);
  _saveJSON(CLIENT_SUBUSERS_KEY, map);
}

// Turn saved browser-only team logins into real sign-ins once the
// account owner is signed in. Safe to call more than once.
let _teamProvisionInflight = null;
function provisionStoredTeamLogins() {
  if (_teamProvisionInflight) return _teamProvisionInflight;
  _teamProvisionInflight = _provisionStoredTeamLogins().finally(() => {
    _teamProvisionInflight = null;
  });
  return _teamProvisionInflight;
}

async function _provisionStoredTeamLogins() {
  if (!window.__AURUM_LIVE__ || !window.API?.clients?.subUsers?.add) return;
  if (typeof API.getToken !== "function" || !API.getToken()) return;
  if (typeof Session !== "undefined" && Session.subUser) return;
  const map = _loadJSON(CLIENT_SUBUSERS_KEY, {});
  let changed = false;
  for (const [clientId, list] of Object.entries(map)) {
    if (!Array.isArray(list)) continue;
    for (const su of list) {
      if (!su || !su.email || !su.password || su.authLinked || su.provisionError) continue;
      try {
        const created = await API.clients.subUsers.add(clientId, {
          name: su.name || su.email,
          email: su.email,
          password: su.password,
          permissions: su.permissions || {},
        });
        if (created?.auth_user_id || created?.loginReady) {
          if (created.id) su.id = created.id;
          su.authLinked = true;
          su.permissions = created.permissions || su.permissions;
          delete su.password;
          delete su.provisionError;
          changed = true;
          const cl = (typeof DATA !== "undefined" ? (DATA.clients || []) : []).find(c => c.id === clientId);
          const live = (cl?.subUsers || []).find(s => String(s.email || "").toLowerCase() === String(su.email || "").toLowerCase());
          if (live) {
            live.id = su.id;
            live.authLinked = true;
            live.permissions = su.permissions;
            delete live.password;
          }
        }
      } catch (err) {
        console.warn("[team] could not create login for", su.email, err && err.message);
        if (err && err.status === 409) {
          su.provisionError = err.message;
          changed = true;
        }
      }
    }
  }
    if (changed) {
      const clean = {};
      Object.entries(map).forEach(([id, list]) => {
        clean[id] = (list || []).map(subUserWithoutPassword);
      });
      _saveJSON(CLIENT_SUBUSERS_KEY, clean);
    }
}

// Re-apply persisted sub-users onto DATA.clients. Safe to call any time -
// on first load, and again after bootstrap.js re-fetches clients from the
// live API (which would otherwise wipe them back to []).
function rehydrateClientSubUsers() {
  const map = _loadJSON(CLIENT_SUBUSERS_KEY, {});
  let dirty = false;
  Object.keys(map).forEach(clientId => {
    if (!Array.isArray(map[clientId])) return;
    map[clientId] = map[clientId].map(su => {
      if (su && su.password) dirty = true;
      return subUserWithoutPassword(su);
    });
  });
  if (dirty) _saveJSON(CLIENT_SUBUSERS_KEY, map);
  (DATA.clients || []).forEach(cl => {
    const list = map[cl.id] || cl.subUsers || [];
    cl.subUsers = list.map(subUserWithoutPassword);
  });
}

function persistClientNotifPrefs(clientId) {
  const cl = clientById(clientId);
  if (!cl) return;
  const map = _loadJSON(CLIENT_NOTIF_KEY, {});
  map[clientId] = cl.notifPrefs || {};
  _saveJSON(CLIENT_NOTIF_KEY, map);
}

function rehydrateClientNotifPrefs() {
  const map = _loadJSON(CLIENT_NOTIF_KEY, {});
  (DATA.clients || []).forEach(cl => {
    if (map[cl.id]) cl.notifPrefs = map[cl.id];
  });
}

// Save all client tasks (call after any assign/complete/delete)
function persistClientTasks() {
  _saveJSON(CLIENT_TASKS_KEY, DATA.clientTasks || []);
}

// Re-apply persisted tasks onto DATA.clientTasks
function rehydrateClientTasks() {
  let tasks = _loadJSON(CLIENT_TASKS_KEY, []);
  if (typeof Session !== "undefined" && Session.user && Session.user.roleId === "client") {
    const mine = Session.user.clientId;
    tasks = mine ? tasks.filter(t => t.clientId === mine) : [];
  }
  DATA.clientTasks = tasks;
}

function _skipForeignClientRecord(record) {
  if (typeof Session === "undefined" || !Session.user || Session.user.roleId !== "client") return false;
  const mine = Session.user.clientId || null;
  if (!mine) return true;
  return record?.clientId !== mine;
}

// Save which client a board belongs to (call right after any client board is created)
const CLIENT_BOARDS_KEY = "aurum_client_boards_v1";
function persistClientBoardLink(boardId, clientId) {
  if (!boardId || !clientId) return;
  const map = _loadJSON(CLIENT_BOARDS_KEY, {});
  map[boardId] = clientId;
  _saveJSON(CLIENT_BOARDS_KEY, map);
}

// Re-apply persisted board→client links onto DATA.boards. The backend may not
// return/store client_id on boards yet - without this, a client's own board
// loses its link (and therefore disappears from "My Boards") every time
// bootstrap.js re-fetches boards from the live API.
function rehydrateClientBoardLinks() {
  const map = _loadJSON(CLIENT_BOARDS_KEY, {});
  (DATA.boards || []).forEach(b => {
    if (!b.clientId && map[b.id]) b.clientId = map[b.id];
  });
}

// Save/re-apply the Owner/Sales approve-or-reject decision for a client-submitted
// design request. Without this, DES-* cards created from a voice order / client
// order are plain in-memory objects - a page refresh reloads data.js (demo mode)
// or re-fetches from the API (live mode, which doesn't persist approvalStatus /
// rejectionReason yet), so an already-approved or already-rejected request would
// otherwise show back up as "pending" again on the Owner/Sales dashboard.
const CLIENT_ORDERS_KEY = "aurum_client_orders_v1";

// Call this right after approving or rejecting a client design request.
function persistClientOrderDecision(cardId) {
  const card = (DATA.cards || []).find(c => c.id === cardId);
  if (!card) return;
  const map = _loadJSON(CLIENT_ORDERS_KEY, {});
  map[cardId] = {
    status: card.status,
    boardId: card.boardId,
    approvalStatus: card.approvalStatus || null,
    rejectionReason: card.rejectionReason || null,
  };
  _saveJSON(CLIENT_ORDERS_KEY, map);
}

// Persist using both frontend id and dbId (if available) so rehydration
// can match cards created/returned with either identifier.
function _persistClientOrderDecisionForCard(card) {
  if (!card) return;
  const map = _loadJSON(CLIENT_ORDERS_KEY, {});
  const entry = {
    status: card.status,
    boardId: card.boardId,
    approvalStatus: card.approvalStatus || null,
    rejectionReason: card.rejectionReason || null,
  };
  if (card.id) map[card.id] = entry;
  if (card.dbId) map[card.dbId] = entry;
  _saveJSON(CLIENT_ORDERS_KEY, map);
}

// ============================================================
// Designer Board card link - the Designer Board's copy of an approved
// client card is created entirely client-side (ensureDesignerBoardCard in
// boards-data.js); the backend doesn't know it exists. Without saving a
// record of this link, that card (and its photo/voice note) would vanish
// every time the page reloads fresh data from the server. Only lightweight
// identifying/status info is stored here - NOT the photo/voice/attachments
// themselves, which are already saved separately by persistClientCardMedia()
// (one small key per card) to avoid one big blob that can outgrow storage.
// ============================================================
const CLIENT_DESIGNER_LINK_PREFIX = "aurum_client_designer_link_v1:"; // per-source-card key

function _designerLinkKey(sourceCardId) {
  return CLIENT_DESIGNER_LINK_PREFIX + sourceCardId;
}

function persistDesignerBoardLink(sourceCard, designerCard) {
  if (!sourceCard || !designerCard) return;
  const record = {
    sourceCardId: sourceCard.id || null,
    sourceDbId: sourceCard.dbId || null,
    designerCardId: designerCard.id || null,
    designerDbId: designerCard.dbId || null,
    designerBoardId: designerCard.boardId || null,
    designerStatus: designerCard.status || null,
    sourceBoardId: sourceCard.boardId || null,
    sourceStatus: sourceCard.status || null,
    approvalStatus: "approved",
    accepted: true,
    title: sourceCard.title || designerCard.title || null,
    description: sourceCard.description || designerCard.description || null,
    clientId: sourceCard.clientId || designerCard.clientId || null,
    clientName: sourceCard.clientName || designerCard.clientName || null,
    priority: sourceCard.priority || designerCard.priority || null,
    budget: sourceCard.budget ?? designerCard.budget ?? null,
    dueDate: sourceCard.dueDate ?? designerCard.dueDate ?? null,
    orderDetails: sourceCard.orderDetails || designerCard.orderDetails || null,
    archived: false,
  };
  if (record.sourceCardId) _saveJSON(_designerLinkKey(record.sourceCardId), record);
  if (record.sourceDbId) _saveJSON(_designerLinkKey(record.sourceDbId), record);
}

// Rebuild the Designer Board's copy of every approved card from the saved
// links. Must be called both at startup AND after every live-data refresh
// (see bootstrap.js) - the synthetic "-DES" card only ever exists in
// DATA.cards, so a fresh fetch from the server wipes it unless this rebuilds
// it again immediately after.
function rehydrateDesignerBoardLinks(designerBoard) {
  if (!DATA.cards) DATA.cards = [];

  // Resolve the board once, up front - never call getDesignerBoard() from
  // inside this function again. getDesignerBoard() calls this function, so
  // re-calling it here caused infinite mutual recursion (stack overflow).
  const board = designerBoard || (typeof _ensureDesignerBoardExists === "function" ? _ensureDesignerBoardExists() : null);

  const records = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(CLIENT_DESIGNER_LINK_PREFIX)) {
        const raw = localStorage.getItem(key);
        if (raw) { try { records.push(JSON.parse(raw)); } catch (e) {} }
      }
    }
  } catch (e) {
    console.warn("[persist] failed to read designer links", e);
  }

  const seen = new Set();
  records.forEach(record => {
    const sourceCardId = record.sourceCardId || null;
    const sourceDbId = record.sourceDbId || null;
    const designerCardId = record.designerCardId || `${sourceCardId || "CARD"}-DES`;
    const key = `${sourceCardId || ""}:${sourceDbId || ""}:${designerCardId}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (_skipForeignClientRecord(record)) return;

    const sourceCard = (DATA.cards || []).find(c => c.id === sourceCardId || (sourceDbId && c.dbId === sourceDbId));
    const designerBoardId = record.designerBoardId || board?.id || null;
    // IMPORTANT: do not match on dbId here. The mirror/designer card is
    // created by spreading the source card, so it shares the exact same
    // dbId as the client's real card - matching on dbId caused this lookup
    // to find (and then Object.assign-overwrite) the client's own real card
    // instead of the separate mirror card, making it vanish from the
    // client's board on every refresh. c.id / c.sourceCardId are unique to
    // the mirror card and never collide with the source card.
    // Same guard in the other direction: the Production Floor "-PROD" card
    // also has sourceCardId set (and hiddenFromDesigner), so never let this
    // fallback match it - exact id first, then only non-production cards.
    let existingDesigner = (DATA.cards || []).find(c => c !== sourceCard && c.id === designerCardId)
      || (DATA.cards || []).find(c =>
        c !== sourceCard &&
        !c.hiddenFromDesigner &&
        (c.sourceCardId === sourceCardId || (sourceCard && c.sourceCardId === sourceCard.id))
      );

    // Media (photo/voice/attachments) is restored independently by
    // rehydrateClientCardMedia() via the per-card media cache, keyed by the
    // designer card's own id - not stored in this link record.
    const designerMedia = (typeof _readCardMediaEntry === "function") ? (_readCardMediaEntry(designerCardId) || {}) : {};

    if (sourceCard) {
      sourceCard.linkedCardId = designerCardId;
      sourceCard.approvalStatus = record.approvalStatus || sourceCard.approvalStatus || "approved";
      sourceCard.accepted = record.accepted ?? sourceCard.accepted ?? true;
      sourceCard.clientBoardId = sourceCard.clientBoardId || record.sourceBoardId || sourceCard.boardId;
    }

    const designerTarget = (DATA.boards || []).find(b => b.id === designerBoardId) || board;
    const designerStatus = _statusOnBoard(designerTarget, record.designerStatus)
      || (existingDesigner && _statusOnBoard(designerTarget, existingDesigner.status))
      || (designerTarget?.columns?.[0]?.id || null);
    const designerData = {
      id: designerCardId,
      dbId: record.designerDbId || null,
      boardId: designerBoardId,
      status: designerStatus,
      sourceCardId: sourceCard?.id || sourceCardId || null,
      linkedCardId: sourceCard?.id || sourceCardId || null,
      clientBoardId: sourceCard?.boardId || record.sourceBoardId || null,
      title: record.title || sourceCard?.title || null,
      description: record.description || sourceCard?.description || null,
      clientId: record.clientId || sourceCard?.clientId || null,
      clientName: record.clientName || sourceCard?.clientName || null,
      priority: record.priority || sourceCard?.priority || null,
      budget: record.budget ?? sourceCard?.budget ?? null,
      dueDate: record.dueDate ?? sourceCard?.dueDate ?? null,
      approvalStatus: "approved",
      accepted: true,
      archived: false,
      // sourceCard is authoritative here - by this point in the hydrate
      // sequence it already holds the correctly-resolved backend media
      // (mapCards()) with any local gaps filled by rehydrateClientCardMedia().
      // designerMedia is only a last-resort fallback for a demo-only
      // designer card with no source (should not normally happen), NOT a
      // way to override otherwise-correct data - checking it first here
      // used to let a stale/empty local cache entry silently overwrite the
      // correct cover photo/voice note/attachments on every refresh.
      // An empty list is a real result (the last photo was removed). Falling
      // through to designerMedia put that deleted image back on every refresh.
      coverImage: sourceCard ? (sourceCard.coverImage || null) : (designerMedia.coverImage || null),
      voiceNote: sourceCard ? (sourceCard.voiceNote || null) : (designerMedia.voiceNote || null),
      voiceFileId: sourceCard ? (sourceCard.voiceFileId || null) : (designerMedia.voiceFileId || null),
      voiceNotes: sourceCard && Array.isArray(sourceCard.voiceNotes)
        ? sourceCard.voiceNotes.map(v => ({ ...v }))
        : (Array.isArray(designerMedia.voiceNotes) ? designerMedia.voiceNotes.map(v => ({ ...v })) : []),
      attachments: sourceCard ? (sourceCard.attachments || []) : (designerMedia.attachments || []),
      // ROOT-CAUSE FIX: comments were never copied onto the Designer Board
      // mirror card at all - every rehydrate rebuilt this card from scratch
      // without a comments field, so anyone viewing the design via the
      // Designer Board saw an empty thread even though the backend already
      // has the full shared history under the same dbId. Same
      // authoritative-source reasoning as coverImage/voiceNote above.
      comments: sourceCard?.comments || [],
      activity: sourceCard?.activity || [],
      orderDetails: record.orderDetails || sourceCard?.orderDetails || null,
    };

    if (!designerBoardId) return; // Designer Board not available yet - nothing to attach it to

    if (!existingDesigner) {
      DATA.cards.push(designerData);
    } else {
      Object.assign(existingDesigner, designerData, { id: existingDesigner.id });
    }
  });
}

// Drop the browser copies of an order that was just deleted. Without this,
// the next data load rebuilds the designer or production twin and the card
// shows up again at the top of the first column.
function forgetPersistedOrderCopies(ids) {
  const wanted = new Set((ids || []).filter(Boolean).map(String));
  if (!wanted.size) return;
  const prefixes = [CLIENT_DESIGNER_LINK_PREFIX, CLIENT_PRODUCTION_LINK_PREFIX, CLIENT_CARD_MEDIA_PREFIX];
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (!key) continue;
      const prefix = prefixes.find(p => key.startsWith(p));
      if (!prefix) continue;
      const rest = key.slice(prefix.length);
      if (wanted.has(rest)) {
        localStorage.removeItem(key);
        continue;
      }
      if (prefix === CLIENT_CARD_MEDIA_PREFIX) continue;
      const rec = _loadJSON(key, null);
      if (!rec || typeof rec !== "object") continue;
      const hit = [rec.sourceCardId, rec.sourceDbId, rec.designerCardId, rec.designerDbId, rec.productionCardId, rec.productionDbId]
        .some(v => v && wanted.has(String(v)));
      if (hit) localStorage.removeItem(key);
    }
  } catch (e) { /* storage may be unavailable */ }
  try {
    const map = _loadJSON(CLIENT_ORDERS_KEY, {});
    let changed = false;
    Object.keys(map || {}).forEach(k => {
      if (wanted.has(String(k))) { delete map[k]; changed = true; }
    });
    if (changed) _saveJSON(CLIENT_ORDERS_KEY, map);
  } catch (e) { /* best-effort */ }
}

// Re-apply any persisted approve/reject decisions onto DATA.cards. Safe to call
// any time - on first load, and again after bootstrap.js re-fetches cards from
// the live API (see bootstrap.js).
function rehydrateClientOrderDecisions() {
  const map = _loadJSON(CLIENT_ORDERS_KEY, {});
  (DATA.cards || []).forEach(c => {
    const saved = map[c.id] || (c.dbId && map[c.dbId]);
    if (!saved) return;
    // Re-apply saved placement/status only when present in saved data
    if (saved.status) c.status = saved.status;
    if (saved.boardId) c.boardId = saved.boardId;
    if (typeof saved.approvalStatus !== 'undefined' && saved.approvalStatus !== null) c.approvalStatus = saved.approvalStatus;
    if (saved.rejectionReason) c.rejectionReason = saved.rejectionReason;
  });
}

// Run once as soon as this script loads (data.js has already built DATA.clients by now)
rehydrateClientSubUsers();
rehydrateClientNotifPrefs();
rehydrateClientTasks();
rehydrateClientBoardLinks();
rehydrateClientOrderDecisions();
rehydrateClientCardMedia();
rehydrateDesignerBoardLinks();
rehydrateProductionHandoffs();
// Prune only now that both the client card and the reconstructed designer
// card exist in DATA.cards - pruning any earlier would delete the designer
// card's saved media before it's ever used (see rehydrateClientCardMedia).
if (typeof _pruneStaleCardMedia === "function") _pruneStaleCardMedia();

// The full order lifecycle every client board should have, in order.
const CLIENT_ORDER_PHASES = [
  { name: "🆕 New Design Request",     color: "#6b7280" },
  { name: "🔄 Design Revision",        color: "#f59e0b" },
  { name: "🎨 Design in Progress",     color: "#8b5cf6" },
  { name: "✔️ Design Completed",       color: "#22c55e" },
  { name: "📤 Sent to Customer",       color: "#0ea5e9" },
  { name: "💳 Awaiting Confirmation",  color: "#eab308" },
  { name: "🎉 Order Confirmed",        color: "#16a34a" },
  { name: "Queue",                     color: "#6b7280" },
  { name: "CAD",                       color: "#1a5fb4" },
  { name: "Wax Model",                 color: "#a87a1e" },
  { name: "Casting",                   color: "#b3261e" },
  { name: "Stone Setting",             color: "#6d28d9" },
  { name: "Polishing",                 color: "#0f766e" },
  { name: "🔍 Quality Check",          color: "#1e2a5e" },
  { name: "📦 Ready to Ship",          color: "#2563eb" },
  { name: "🚚 Shipped",                color: "#1a5fb4" },
  { name: "✅ Delivered",              color: "#117a4d" },
  { name: "⏸️ On Hold",                color: "#b46b00" },
  { name: "❌ Cancelled",              color: "#b3261e" },
];

// Product journey only. Design steps stay on the board; this list is how
// the client sees where the piece itself has reached.
const CLIENT_PRODUCT_STEPS = [
  "Order Confirmed",
  "Queue",
  "CAD",
  "Wax Model",
  "Casting",
  "Stone Setting",
  "Polishing",
  "Quality Check",
  "Ready to Ship",
  "Shipped",
  "Delivered",
];

const ClientPortal = {

  // ── Resolve the active client dynamically ──
  getClient() {
    if (typeof Session !== "undefined") {
      const cl = Session.client && Session.client();
      if (cl) return cl;
      // Signed-in client: never fall back to another client's demo record.
      if (Session.user && Session.user.roleId === "client") return null;
    }
    return (DATA.clients || []).find(c => c.code === "CL-001")
        || clientById("c1")
        || (DATA.clients || [])[0]
        || null;
  },

  // ── The client-facing board id ──
  boardId() {
    const cl = ClientPortal.getClient();
    const own = (typeof Session !== "undefined" && Session.designBoardId && Session.designBoardId())
        || (DATA.boards || []).find(b => cl && b.clientId === cl.id)?.id;
    if (own) return own;
    if (typeof Session !== "undefined" && Session.user && Session.user.roleId === "client") return null;
    return (DATA.boards || []).find(b => b.name === "Custom Design Pipeline")?.id || "b1";
  },

  // ── Safe credit percentage (avoids division by zero) ──
  _creditPct(cl) {
    if (!cl || !cl.creditLimit || cl.creditLimit <= 0) return 0;
    return Math.round((cl.outstanding / cl.creditLimit) * 100);
  },

  // ── Safe available credit (floor at 0) ──
  _availableCredit(cl) {
    if (!cl) return 0;
    return Math.max(0, cl.creditLimit - cl.outstanding);
  },

  // ============================================================
  // Dashboard
  // ============================================================
  // Sales chart window (14 days, 30 days, or 12 months) and whether the
  // bars show order value or order count. Kept on the module so the range
  // and metric buttons can redraw just the chart.
  _salesChartDays: 365,
  _salesChartMetric: "sales",

  _canSeeSalesMoney() {
    const isSub = typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser();
    if (!isSub) return true;
    const perms = Session.clientPerms ? Session.clientPerms() : {};
    return !!perms.invoice;
  },

  _orderSaleValue(c) {
    const price = Number(c && c.finalPrice);
    if (price > 0) return price;
    const budget = Number(c && c.budget);
    return budget > 0 ? budget : 0;
  },

  _isCancelledSale(c) {
    const phase = ClientPortal._phaseNameOf(c) || "";
    if (/cancel/i.test(phase)) return true;
    return (c.activity || []).some(a => /cancell?ed/i.test(String(a.text || "")));
  },

  // Orders that count as this client's sales. Limited to their own board so
  // a Designer or Production copy of the same order is not added again.
  // Archived (completed) orders stay in, because those sales already happened.
  // Rejected and cancelled requests do not.
  _clientSalesOrders(cl) {
    if (!cl) return [];
    const boardId = ClientPortal.boardId();
    return (DATA.cards || []).filter(c => {
      if (!c || c.clientId !== cl.id || c.boardId !== boardId) return false;
      if (c.approvalStatus === "rejected") return false;
      if (ClientPortal._isCancelledSale(c)) return false;
      return true;
    });
  },

  setSalesChartDays(days) {
    ClientPortal._salesChartDays = days === 14 || days === 30 ? days : 365;
    ClientPortal._closeChartAmount();
    const el = document.getElementById("clientSalesChartContainer");
    if (el) el.outerHTML = ClientPortal.renderSalesChart();
    ClientPortal._bindSalesChart();
  },

  setSalesChartMetric(metric) {
    ClientPortal._salesChartMetric = metric === "orders" ? "orders" : "sales";
    ClientPortal._closeChartAmount();
    const el = document.getElementById("clientSalesChartContainer");
    if (el) el.outerHTML = ClientPortal.renderSalesChart();
    ClientPortal._bindSalesChart();
  },

  _closeChartAmount() {
    document.getElementById("chartAmountPop")?.remove();
    ClientPortal._chartPopCol = null;
    document.querySelectorAll(".chart-bar-col.is-selected").forEach(el => el.classList.remove("is-selected"));
    document.querySelectorAll(".chart-amount-readout").forEach(el => {
      el.textContent = "Click a bar to see the full amount";
      el.classList.add("is-hint");
    });
  },

  // Keeps the amount bubble inside the chart card, on its own bar.
  // A fixed bubble was landing on the range buttons and staying on screen
  // after the page scrolled, so it covered the lists underneath.
  _positionChartAmount(pop, col) {
    const card = col.closest(".chart-card") || col.closest(".card");
    if (!card) return;
    if (pop.parentElement !== card) card.appendChild(pop);
    const plot = col.closest(".chart-plot") || card;
    const fill = col.querySelector(".chart-bar-fill") || col;
    const cardBox = card.getBoundingClientRect();
    const plotBox = plot.getBoundingClientRect();
    const anchor = fill.getBoundingClientRect();
    const box = pop.getBoundingClientRect();
    const cs = getComputedStyle(card);
    const originX = cardBox.left + (parseFloat(cs.borderLeftWidth) || 0);
    const originY = cardBox.top + (parseFloat(cs.borderTopWidth) || 0);
    const gap = 12;

    let left = anchor.left + anchor.width / 2 - box.width / 2 - originX;
    const minLeft = 8;
    const maxLeft = Math.max(minLeft, card.clientWidth - box.width - 8);
    left = Math.max(minLeft, Math.min(left, maxLeft));

    const plotTop = plotBox.top - originY + 4;
    const plotBottom = plotBox.bottom - originY - 4;
    let top = anchor.top - gap - box.height - originY;
    let place = "above";
    if (top < plotTop) {
      const below = anchor.bottom + gap - originY;
      if (below + box.height <= plotBottom - 2) {
        top = below;
        place = "below";
      } else {
        top = plotTop;
        place = "over";
      }
    }
    const maxTop = plotBottom - box.height;
    if (top > maxTop) top = Math.max(plotTop, maxTop);

    pop.style.left = Math.round(left) + "px";
    pop.style.top = Math.round(top) + "px";
    pop.dataset.place = place;
    const arrowX = anchor.left + anchor.width / 2 - originX - left;
    pop.style.setProperty("--arrow-x", Math.round(Math.max(16, Math.min(arrowX, box.width - 16))) + "px");
  },

  _armChartDismiss(col) {
    const scroller = col && col.closest(".client-sales-chart, .daily-sales-chart-wrapper");
    if (scroller && !scroller.dataset.chartPopScroll) {
      scroller.dataset.chartPopScroll = "1";
      scroller.addEventListener("scroll", () => ClientPortal._closeChartAmount(), { passive: true });
    }
    if (!ClientPortal._chartAmountDismiss) {
      ClientPortal._chartAmountDismiss = (e) => {
        if (e.target.closest && e.target.closest(".chart-bar-col")) return;
        ClientPortal._closeChartAmount();
      };
      document.addEventListener("click", ClientPortal._chartAmountDismiss);
    }
    if (!ClientPortal._chartPopResize) {
      ClientPortal._chartPopResize = () => {
        const open = document.getElementById("chartAmountPop");
        const current = ClientPortal._chartPopCol;
        if (ClientPortal._phoneChart()) {
          if (open) open.remove();
          return;
        }
        if (!open || !current || !current.isConnected) return;
        ClientPortal._positionChartAmount(open, current);
      };
      window.addEventListener("resize", ClientPortal._chartPopResize);
    }
  },

  // Phone layout already shows the full amount in the line under the chart.
  // The floating bubble covers the bar on that narrow width.
  _phoneChart() {
    return window.matchMedia("(max-width: 640px)").matches;
  },

  _setChartReadout(col, text, isHint) {
    const card = col && col.closest ? col.closest(".card") : null;
    const readout = card && card.querySelector(".chart-amount-readout");
    if (!readout) return;
    readout.textContent = text;
    readout.classList.toggle("is-hint", !!isHint);
  },

  // The bar keeps the short label ($11k). A click shows the full amount
  // in the line under the chart. Wider screens also get a bubble on the bar.
  toggleChartAmount(col) {
    if (!col) return;
    const wasOpen = col.classList.contains("is-selected");
    ClientPortal._closeChartAmount();
    if (wasOpen) {
      ClientPortal._setChartReadout(col, "Click a bar to see the full amount", true);
      return;
    }
    col.classList.add("is-selected");
    const label = col.dataset.label || "";
    const exact = col.dataset.exact || "";
    ClientPortal._setChartReadout(col, label ? `${label} · ${exact}` : exact, false);
    ClientPortal._armChartDismiss(col);
    if (ClientPortal._phoneChart()) return;
    const pop = document.createElement("div");
    pop.id = "chartAmountPop";
    pop.className = "chart-amount-pop";
    const date = document.createElement("div");
    date.className = "chart-amount-pop-date";
    date.textContent = label;
    const value = document.createElement("div");
    value.className = "chart-amount-pop-value";
    value.textContent = exact;
    pop.append(date, value);
    const card = col.closest(".chart-card") || col.closest(".card") || document.body;
    card.appendChild(pop);
    ClientPortal._chartPopCol = col;
    ClientPortal._positionChartAmount(pop, col);
  },

  _bindSalesChart() {
    const scroller = document.getElementById("clientSalesChartScroller");
    if (!scroller) return;
    const showLatest = () => { scroller.scrollLeft = scroller.scrollWidth; };
    showLatest();
    requestAnimationFrame(showLatest);
    scroller.onscroll = () => ClientPortal._closeChartAmount();
    const col = scroller.querySelector(".chart-bar-col");
    if (col) ClientPortal._armChartDismiss(col);
  },

  _shortMoney(val) {
    const n = Number(val) || 0;
    if (n >= 1000000) return "$" + (n / 1000000).toFixed(1) + "M";
    if (n >= 1000) return "$" + (n / 1000).toFixed(n >= 10000 ? 0 : 1) + "k";
    if (n > 0) return "$" + Math.round(n).toLocaleString("en-US");
    return "0";
  },

  renderSalesChart() {
    const cl = ClientPortal.getClient();
    if (!cl) return "";
    const showMoney = ClientPortal._canSeeSalesMoney();
    const isSales = showMoney && (ClientPortal._salesChartMetric || "sales") !== "orders";
    const numDays = ClientPortal._salesChartDays || 365;
    const isYearly = numDays === 365;
    const orders = ClientPortal._clientSalesOrders(cl);

    const buckets = [];
    const now = new Date();
    if (isYearly) {
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        buckets.push({
          key: localYMD(d).slice(0, 7),
          label: d.toLocaleDateString("en-US", { month: "short", year: "2-digit" }),
          value: 0,
          orders: 0,
        });
      }
    } else {
      for (let i = numDays - 1; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(d.getDate() - i);
        buckets.push({
          key: localYMD(d),
          label: d.toLocaleDateString("en-US", { day: "numeric", month: "short" }),
          value: 0,
          orders: 0,
        });
      }
    }

    const byKey = new Map(buckets.map(b => [b.key, b]));
    orders.forEach(c => {
      const raw = String(c.createdAt || "").slice(0, 10);
      if (!raw) return;
      const bucket = byKey.get(isYearly ? raw.slice(0, 7) : raw);
      if (!bucket) return;
      bucket.orders += 1;
      bucket.value += ClientPortal._orderSaleValue(c);
    });

    const windowValue = buckets.reduce((sum, b) => sum + b.value, 0);
    const windowOrders = buckets.reduce((sum, b) => sum + b.orders, 0);
    const maxVal = Math.max(1, ...buckets.map(b => (isSales ? b.value : b.orders)));
    const divisor = isYearly ? 12 : numDays;
    const periodLabel = isYearly ? "Last 12 months" : `Last ${numDays} days`;
    const avgLabel = isYearly ? "Monthly avg" : "Daily avg";
    const detail = isSales
      ? `${periodLabel}: <strong>${inr(windowValue)}</strong> · ${avgLabel}: <strong>${inr(Math.round(windowValue / divisor))}</strong>`
      : `${periodLabel}: <strong>${windowOrders}</strong> order${windowOrders === 1 ? "" : "s"} · ${avgLabel}: <strong>${(windowOrders / divisor).toFixed(1)}</strong>`;

    const colWidth = isYearly ? 64 : (numDays === 30 ? 40 : 48);
    const compactChart = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(max-width: 720px)").matches;
    const barMax = compactChart ? 52 : 130;
    const titleText = isYearly ? "📊 Your Sales (Last 12 Months)" : `📊 Your Sales (Last ${numDays} Days)`;
    return `
      <div id="clientSalesChartContainer" class="card chart-card" style="margin-bottom:20px;">
        <div class="client-sales-chart-toolbar" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div class="client-sales-chart-copy">
            <div class="card-title" style="margin:0; font-size:16px; font-weight:700;">${titleText}</div>
            <div style="font-size:12px; color:var(--color-text-muted); margin-top:2px;">${detail}${showMoney ? "" : " · amounts hidden"}</div>
          </div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <div style="display:inline-flex; background:var(--color-surface-2); border-radius:6px; padding:2px; border:1px solid var(--color-border);">
              <button class="btn btn-sm ${numDays === 14 ? "btn-primary" : "btn-ghost"}" onclick="ClientPortal.setSalesChartDays(14)" style="font-size:11.5px; padding:3px 9px; border-radius:4px;">14D</button>
              <button class="btn btn-sm ${numDays === 30 ? "btn-primary" : "btn-ghost"}" onclick="ClientPortal.setSalesChartDays(30)" style="font-size:11.5px; padding:3px 9px; border-radius:4px;">30D</button>
              <button class="btn btn-sm ${numDays === 365 ? "btn-primary" : "btn-ghost"}" onclick="ClientPortal.setSalesChartDays(365)" style="font-size:11.5px; padding:3px 9px; border-radius:4px;">1Y</button>
            </div>
            ${showMoney ? `
            <div style="display:inline-flex; gap:4px;">
              <button class="btn btn-sm ${isSales ? "btn-primary" : "btn-ghost"}" onclick="ClientPortal.setSalesChartMetric('sales')" style="font-size:12px; padding:4px 10px;">💰 Sales</button>
              <button class="btn btn-sm ${!isSales ? "btn-primary" : "btn-ghost"}" onclick="ClientPortal.setSalesChartMetric('orders')" style="font-size:12px; padding:4px 10px;">📦 Orders</button>
            </div>` : ""}
          </div>
        </div>
        <div id="clientSalesChartScroller" class="client-sales-chart">
          <div class="client-sales-chart-track chart-plot" style="gap:8px;">
            ${buckets.map(b => {
              const val = isSales ? b.value : b.orders;
              const barHeight = Math.max(4, Math.round((val / maxVal) * barMax));
              const displayVal = isSales ? ClientPortal._shortMoney(val) : String(val);
              const exact = isSales
                ? inr(val)
                : `${val} order${val === 1 ? "" : "s"}`;
              return `
                <div class="chart-bar-col" data-label="${esc(b.label)}" data-exact="${esc(exact)}"
                  onclick="event.stopPropagation(); ClientPortal.toggleChartAmount(this)"
                  style="flex:0 0 ${colWidth}px; width:${colWidth}px; display:flex; flex-direction:column; align-items:center; height:100%; justify-content:flex-end;">
                  <span class="chart-bar-label" style="font-size:10px; font-weight:600; color:var(--color-text-soft); margin-bottom:4px; opacity:${val > 0 ? "1" : "0.4"};">${displayVal}</span>
                  <div class="chart-bar-fill" style="
                    width:70%;
                    max-width:36px;
                    height:${barHeight}px;
                    background:${val > 0 ? "linear-gradient(180deg, var(--color-primary) 0%, rgba(201,168,108,0.7) 100%)" : "var(--color-border)"};
                    border-radius:4px 4px 0 0;
                  "></div>
                  <span class="chart-date-label" style="font-size:10px; color:var(--color-text-muted); margin-top:8px; white-space:nowrap;">${esc(b.label)}</span>
                </div>`;
            }).join("")}
          </div>
        </div>
        <div class="chart-amount-readout is-hint">Click a bar to see the full amount</div>
        <div style="display:flex; justify-content:space-between; margin-top:6px; font-size:11px; color:var(--color-text-muted); padding:0 8px;">
            <span>${esc(buckets[0].label)}</span>
            <span>${isYearly ? "This month (" + esc(buckets[buckets.length - 1].label) + ")" : "Today (" + esc(buckets[buckets.length - 1].label) + ")"}</span>
          </div>
      </div>`;
  },

  // The client's cards on their own board. This is the ONE source of truth
  // for "this client's cards" - used by renderDashboard (tile counts,
  // Active Orders) AND showPhaseOrders (the click-through list). Previously
  // showPhaseOrders had its own separate filter that omitted boardId, so a
  // phase's displayed count and its clicked-through list could disagree.
  _myCards(cl) {
    const boardId = ClientPortal.boardId();
    return DATA.cards.filter(c => c.clientId === cl.id && c.boardId === boardId && !c.archived);
  },

  // Resolves a card's current phase NAME (e.g. "Sent to Customer") from its
  // status (a column ID), by looking up the actual column on its board and
  // stripping the leading emoji. Shared by the phase tile counts and by
  // showPhaseOrders below, so both always agree on the same definition.
  _phaseNameOf(c) {
    const board = (DATA.boards || []).find(b => b.id === c.boardId);
    const col = board?.columns?.find(col => col.id === c.status);
    if (!col) return null;
    // Some names are "✔️ Design Completed": the check mark is two characters
    // (the mark plus a variation selector). Drop that whole prefix so the
    // name matches the phase tiles.
    return String(col.name)
      .replace(/^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})\uFE0F?(?:\u200D(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})\uFE0F?)*\s*/u, "")
      .trim();
  },

  // Opens a filtered list of this client's orders currently in the given
  // phase (e.g. clicking the "Sent to Customer" tile). Reuses the existing
  // popup modal shell already present in the page shell, matching the
  // dashboard's existing visual style rather than introducing new UI.
  showPhaseOrders(phaseLabel) {
    const cl = ClientPortal.getClient();
    if (!cl) return;
    const myCards = ClientPortal._myCards(cl);
    const matches = myCards.filter(c => ClientPortal._phaseNameOf(c) === phaseLabel);

    const body = document.getElementById("popupBody");
    if (!body) return;
    body.innerHTML = `
      <div class="card-title" style="margin-bottom:12px;">${esc(phaseLabel)} (${matches.length})</div>
      ${matches.length === 0
        ? '<div class="empty"><div class="empty-icon">📦</div>No orders in this phase right now</div>'
        : matches.map(c => {
          const thumbStyle = c.coverImage
            ? `background-image:url('${c.coverImage}');background-size:cover;background-position:center;`
            : `background:linear-gradient(135deg,#f5e8a8,#d4af37);`;
          return `
        <div style="display:flex;gap:14px;padding:14px 0;border-bottom:1px solid var(--color-border);align-items:center;cursor:pointer;" onclick="closeModal();Kanban.openCard('${esc(c.id)}','client')">
          <div style="width:52px;height:52px;border-radius:8px;${thumbStyle}display:grid;place-items:center;font-size:26px;flex-shrink:0;">${c.coverImage ? "" : c.icon}</div>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:600;">${esc(c.title)}</div>
            <div style="font-size:12px;color:var(--color-text-muted);">${esc(c.id)}${c.dueDate ? " · Due " + fmtDate(c.dueDate) : ""}</div>
          </div>
        </div>
      `;
        }).join("")}
    `;
    document.getElementById("popupBackdrop").hidden = false;
  },

  renderDashboard() {
    const cl = ClientPortal.getClient();
    if (!cl) return ClientPortal._noClient();

    // Clients only see their own cards from the client-facing board -
    // same _myCards() helper used by showPhaseOrders, so tile counts and
    // the orders shown when a tile is clicked can never disagree.
    const myCards = ClientPortal._myCards(cl);
    const active = myCards.filter(c => !ClientPortal._isShipping(c));
    const shipped = myCards.filter(c => ClientPortal._isShipping(c));
    const myInvoices = DATA.invoices.filter(i => i.clientId === cl.id);
    const unpaidAmt = myInvoices.reduce((s, i) => s + (i.amount - i.paid), 0);
    const overdueInvs = myInvoices.filter(i => i.status === "overdue" || ((i.paid || 0) < (i.amount || 0) && isBeforeToday(i.dueDate)));

    const firstName = esc((cl.contact || cl.name || "there").split(/\s+/)[0]);
    const creditPct = ClientPortal._creditPct(cl);
    const isSub = (typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser());
    const perms = (typeof Session !== "undefined" && Session.clientPerms) ? Session.clientPerms() : { view:true, editor:true, delete:true, payment:true, invoice:true, archive:true };
    const welcomeName = isSub ? esc(Session.subUser.name.split(/\s+/)[0]) : firstName;

    // A team member without View access gets a locked-down dashboard -
    // no order details, no financials, just their own access + a note.
    if (isSub && !perms.view) {
      document.getElementById("content").innerHTML = `
        <div class="client-hero">
          <div class="client-hero-title-row">
            <h2>Welcome back, ${welcomeName} 👋</h2>
            <button type="button" class="client-hero-board-btn" onclick="ClientPortal.goToMyBoard()">Open Board</button>
          </div>
          <p style="margin-top:8px;">Your account owner hasn't given you View access yet.</p>
        </div>
        <div class="card" style="margin-top:18px;border-left:3px solid var(--color-accent);">
          <div class="card-title">🔑 Your Access</div>
          <div style="font-size:12px;color:var(--color-text-muted);margin-bottom:8px;">Set by your account owner. Only you can see this - not other team members' access.</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${["view","editor","delete","payment","invoice","archive"].map(k => `
              <span class="label-pill" style="background:${perms[k] ? 'var(--color-success-soft)' : 'var(--color-surface-2)'};color:${perms[k] ? 'var(--color-success)' : 'var(--color-text-muted)'};">
                ${perms[k] ? "✓" : "✕"} ${k.charAt(0).toUpperCase()+k.slice(1)}
              </span>`).join("")}
          </div>
        </div>
        <div class="card" style="margin-top:18px;">
          <div class="card-title">✅ Tasks Assigned to You</div>
          ${ClientPortal._renderTaskList(cl, { forOwner: false })}
        </div>
        <div class="empty" style="margin-top:18px;">
          <div class="empty-icon">🔒</div>
          <div style="font-weight:600;margin-bottom:6px;">View access required</div>
          <div style="font-size:13px;color:var(--color-text-soft);max-width:420px;margin:0 auto;">
            Ask your account owner to grant you View access so you can see orders, catalog, and status here.
          </div>
        </div>
      `;
      return;
    }

    const showFinancials = !isSub || perms.invoice;
    const salesOrders = ClientPortal._clientSalesOrders(cl);
    const salesTotal = salesOrders.reduce((sum, c) => sum + ClientPortal._orderSaleValue(c), 0);
    const salesCount = salesOrders.length;
    const salesAvg = salesCount ? Math.round(salesTotal / salesCount) : 0;

    const html = `
      <style>
        .client-dash-stack {
          display: flex;
          flex-direction: column;
        }
        .client-dash-chart { order: 1; }
        .client-dash-chart .client-sales-chart-toolbar { margin-bottom: 16px; }
        .client-dash-tasks { order: 2; }
        .client-dash-phase-tiles {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
          margin-top: 18px;
          order: 3;
        }
        .client-phase-tile { min-width: 0; }
        .client-phase-count { font-size: 18px; font-weight: 600; line-height: 1.1; }
        .client-phase-emoji { font-size: 24px; margin-bottom: 6px; line-height: 1; }
        .client-dash-cols {
          display: grid;
          grid-template-columns: 1.15fr 1fr;
          gap: 18px;
          align-items: start;
          margin-top: 18px;
        }
        .client-dash-col { display: flex; flex-direction: column; gap: 18px; min-width: 0; }
        .client-dash-scroll-list { max-height: 46vh; overflow-y: auto; }
        .client-hero-head { position: relative; z-index: 1; }
        .client-hero-metrics {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 12px;
          margin-top: 18px;
          position: relative;
          z-index: 1;
        }
        .client-hero-metrics .client-hero-stat {
          flex: 1 1 0;
          min-width: 0;
          padding-left: 16px;
          border-left: 1px solid rgba(255,255,255,0.22);
        }
        .client-hero-metrics .client-hero-stat:first-child {
          padding-left: 0;
          border-left: none;
        }
        .client-hero-metrics .value { font-size: 22px; letter-spacing: -0.4px; }
        @media (max-width: 860px) {
          .client-hero-metrics {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 14px 10px;
          }
          .client-hero-metrics .client-hero-stat {
            padding-left: 0;
            border-left: none;
          }
          .client-hero-metrics .value { font-size: 18px; }
        }
        @media (max-width: 720px) {
          /* Phone: phase tiles sit under the welcome card; the sales graph follows them. */
          .client-dash-phase-tiles { order: 1; grid-template-columns: 1fr 1fr; }
          .client-dash-chart { order: 2; }
          .client-dash-tasks { order: 3; }
          .client-dash-chart > .card { margin-top: 12px; padding: 12px; }
          .client-hero { padding: 12px 14px; margin-bottom: 12px; }
          .client-hero h2 { font-size: 16px; }
          .client-hero-metrics { margin-top: 10px; gap: 8px 8px; }
          .client-hero-metrics .value { font-size: 15px; }
          .client-hero-stat .label { font-size: 9px; letter-spacing: 0.3px; }
          .client-dash-chart .client-sales-chart-copy { display: none; }
          .client-dash-chart .client-sales-chart-toolbar { justify-content: flex-start; margin-bottom: 8px; }
          .client-dash-chart .client-sales-chart-track { height: 92px; padding: 2px 4px 2px; }
          .client-phase-confirmed {
            grid-column: 1 / -1;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 18px 18px;
          }
          .client-phase-confirmed .client-phase-body {
            display: flex;
            align-items: center;
            gap: 12px;
            margin: 0;
            padding: 0;
          }
          .client-phase-confirmed .client-phase-emoji { margin-bottom: 0; font-size: 28px; }
          .client-phase-confirmed .client-phase-body .card-title {
            font-size: 17px;
            margin: 0;
          }
          .client-phase-confirmed .client-phase-count {
            font-size: 36px;
          }
        }
        @media (max-width: 960px) {
          .client-dash-cols { grid-template-columns: 1fr; }
          /* Was max-height: none, which canceled scrolling on every
             phone/tablet - the list just grew the whole page instead,
             which is exactly the opposite of what this class name and
             overflow-y: auto are for. Keep it capped, just shorter to
             suit a narrower screen. */
          .client-dash-scroll-list { max-height: 38vh; }
        }
      </style>

      <div class="client-hero">
        <div class="client-hero-head">
          <div class="client-hero-title-row">
            <h2>Welcome back, ${welcomeName} 👋</h2>
            <button type="button" class="client-hero-board-btn" onclick="ClientPortal.goToMyBoard()">Open Board</button>
          </div>
        </div>
        <div class="client-hero-metrics">
          <div class="client-hero-stat">
            <div class="label">Active Orders</div>
            <div class="value">${active.length}</div>
          </div>
          <div class="client-hero-stat">
            <div class="label">Shipped</div>
            <div class="value">${shipped.length}</div>
          </div>
          <div class="client-hero-stat">
            <div class="label">Outstanding</div>
            <div class="value">${showFinancials ? inr(cl.outstanding) : "🔒"}</div>
          </div>
          ${showFinancials ? `
          <div class="client-hero-stat">
            <div class="label">All-time Sales</div>
            <div class="value">${inr(salesTotal)}</div>
          </div>
          <div class="client-hero-stat">
            <div class="label">Avg Order</div>
            <div class="value">${inr(salesAvg)}</div>
          </div>` : ""}
          <div class="client-hero-stat">
            <div class="label">Orders Sold</div>
            <div class="value">${salesCount}</div>
          </div>
        </div>
      </div>

      <div class="client-dash-stack">
      <div class="client-dash-chart">
      ${(() => {
        try { return ClientPortal.renderSalesChart(); }
        catch (err) {
          console.error("[ClientPortal] sales chart failed:", err);
          return `<div class="card"><div class="card-title">Your Sales</div><div style="font-size:13px;color:var(--color-text-muted);">${esc(err && err.message ? err.message : "Could not draw the sales chart")}</div></div>`;
        }
      })()}
      </div>

      ${isSub ? `
      <div class="client-dash-tasks">
      <div class="card" style="margin-top:18px;">
        <div class="card-title">✅ Tasks Assigned to You</div>
        ${ClientPortal._renderTaskList(cl, { forOwner: false })}
      </div>
      </div>` : ""}

      ${(() => {
        // card.status stores the COLUMN ID, not the plain phase name - so we
        // resolve each card's actual column name (stripping the emoji) before
        // comparing against a phase label. Comparing c.status directly against
        // "Sent to Customer" (as before) never matched anything, so these
        // tiles always read 0 regardless of how many cards were really there.
        const countInPhase = (label) => myCards.filter(c => ClientPortal._phaseNameOf(c) === label).length;
        return `
      <div class="client-dash-phase-tiles">
        <div class="card client-phase-tile" style="cursor:pointer;border-left:4px solid #0ea5e9;" onclick="ClientPortal.showPhaseOrders('Sent to Customer')">
          <div style="padding:4px 0;margin-bottom:8px;">
            <div style="font-size:24px;margin-bottom:6px;">📤</div>
            <div class="card-title" style="margin:0;font-size:14px;">Sent to Customer</div>
          </div>
          <div class="client-phase-count" style="color:#0ea5e9;">${countInPhase("Sent to Customer")}</div>
        </div>
        <div class="card client-phase-tile" style="cursor:pointer;border-left:4px solid #eab308;" onclick="ClientPortal.showPhaseOrders('Awaiting Confirmation')">
          <div style="padding:4px 0;margin-bottom:8px;">
            <div style="font-size:24px;margin-bottom:6px;">💳</div>
            <div class="card-title" style="margin:0;font-size:14px;">Awaiting Confirmation</div>
          </div>
          <div class="client-phase-count" style="color:#eab308;">${countInPhase("Awaiting Confirmation")}</div>
        </div>
        <div class="card client-phase-tile client-phase-confirmed" style="cursor:pointer;border-left:4px solid #16a34a;" onclick="ClientPortal.showPhaseOrders('Order Confirmed')">
          <div class="client-phase-body" style="padding:4px 0;margin-bottom:8px;">
            <div class="client-phase-emoji">🎉</div>
            <div class="card-title" style="margin:0;font-size:14px;">Order Confirmed</div>
          </div>
          <div class="client-phase-count" style="color:#16a34a;">${countInPhase("Order Confirmed")}</div>
        </div>
      </div>`;
      })()}
      </div>

      <div class="client-dash-cols">
        <div class="client-dash-col">
          <div class="card">
            <div class="card-title">Your Active Orders</div>
            <div class="client-dash-scroll-list">
              ${active.length === 0
                ? '<div class="empty"><div class="empty-icon">📦</div>No active orders right now</div>'
                : active.map(c => {
                  const cancellable = perms.delete && (ClientPortal._stageMeta(c.status, c.boardId).name === "New Design" || ClientPortal._stageMeta(c.status, c.boardId).name === "Sales Approval");
                  const tracker = ClientPortal.productTracker(c);
                  return `
                <div style="display:flex;gap:14px;padding:14px 0;border-bottom:1px solid var(--color-border);align-items:flex-start;">
                  <div style="width:60px;height:60px;border-radius:8px;cursor:pointer;flex-shrink:0;${c.coverImage ? `background:url('${c.coverImage}') center/cover no-repeat;` : `background:linear-gradient(135deg,#f5e8a8,#d4af37);display:grid;place-items:center;font-size:30px;`}" onclick="Kanban.openCard('${esc(c.id)}','client')">${c.coverImage ? "" : c.icon}</div>
                  <div style="flex:1;min-width:0;">
                    <div style="cursor:pointer;" onclick="Kanban.openCard('${esc(c.id)}','client')">
                      <div style="font-weight:600;">${esc(c.title)}</div>
                      <div style="font-size:12px;color:var(--color-text-muted);">${esc(c.id)} · Due ${fmtDate(c.dueDate)}</div>
                    </div>
                    ${tracker || `<div style="margin-top:6px;display:flex;align-items:center;gap:8px;">${ClientPortal.progressBar(c.status, c.boardId)}</div>`}
                  </div>
                  ${tracker ? "" : `<div style="text-align:right;font-size:12px;color:var(--color-text-muted);">${esc(ClientPortal._stageMeta(c.status, c.boardId).name)}</div>`}
                  ${cancellable ? `<button class="btn btn-sm btn-danger" onclick="ClientPortal.cancelRequest('${esc(c.id)}')">Cancel</button>` : ""}
                </div>
              `;
                }).join("")}
            </div>
          </div>
        </div>

        <div class="client-dash-col">
          ${overdueInvs.length > 0 && showFinancials ? `
            <div class="card" style="border-left:3px solid var(--color-danger);">
              <div class="card-title" style="color:var(--color-danger);">⚠ Overdue Invoices</div>
              <div class="client-dash-scroll-list">
                ${overdueInvs.map(i => {
                  const bal = i.amount - i.paid;
                  return `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--color-border);">
                    <div>
                      <strong>${esc(i.id)}</strong>
                      <span style="font-size:12px;color:var(--color-text-muted);"> · Due ${fmtDate(i.dueDate)}</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:10px;">
                      <strong style="color:var(--color-danger);">${inr(bal)}</strong>
                      ${perms.payment
                        ? `<button class="btn btn-sm btn-primary" onclick="ClientPortal.initPayment('${esc(cl.id)}', ${bal}, '${esc(i.id)}')">Pay Now</button>`
                        : `<button class="btn btn-sm" disabled title="Ask your account owner for Payment access" style="opacity:0.5;cursor:not-allowed;">Pay Now 🔒</button>`}
                    </div>
                  </div>`;
                }).join("")}
              </div>
            </div>
          ` : ""}

          <div class="card">
            <div class="card-title">Notifications</div>
            <div class="notif-list client-dash-scroll-list">
              ${ClientPortal._buildNotifications(cl, myCards, myInvoices)}
            </div>
          </div>
        </div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
    ClientPortal._bindSalesChart();
  },

  // ── Build dynamic notifications from data ──
  _buildNotifications(cl, cards, invoices) {
    const notifs = [];

    // Rejected orders - shown with the reason so the client knows why
    cards.filter(c => c.approvalStatus === "rejected").slice(0, 3).forEach(c => {
      notifs.push({
        icon: "❌", unread: true,
        text: `Your design request <strong>${esc(c.id)} (${esc(c.title)})</strong> was not approved${c.rejectionReason ? ": " + esc(c.rejectionReason) : ""}`,
        time: "Just now",
      });
    });

    // Newly submitted requests awaiting Owner/Sales review
    cards.filter(c => {
      const { name } = ClientPortal._stageMeta(c.status);
      return name === "New Design" || name === "Sales Approval";
    }).slice(0, 3).forEach(c => {
      notifs.push({
        icon: "🕓", unread: true,
        text: `Your design request <strong>${esc(c.id)} (${esc(c.title)})</strong> has been submitted and is awaiting review`,
        time: "Just now",
      });
    });

    // Cards in progress
    cards.filter(c => c.status === "progress" || c.status === "change").slice(0, 2).forEach(c => {
      const { idx, stages } = ClientPortal._stageMeta(c.status);
      const pct = Math.round(((idx + 1) / stages.length) * 100);
      notifs.push({
        icon: "🎨", unread: true,
        text: `Your design <strong>${esc(c.id)} (${esc(c.title)})</strong> is in progress · ${pct}% complete`,
        time: "Updated recently",
      });
    });

    // Cards nearing shipping
    cards.filter(c => ClientPortal._stageMeta(c.status).idx >= ClientPortal._stages().length - 2 && !ClientPortal._isShipping(c)).forEach(c => {
      notifs.push({
        icon: "📦", unread: true,
        text: `Order <strong>${esc(c.id)} (${esc(c.title)})</strong> is being prepared for shipping`,
        time: "Updated recently",
      });
    });

    // Shipped cards
    cards.filter(c => ClientPortal._isShipping(c)).slice(0, 1).forEach(c => {
      notifs.push({
        icon: "🚚", unread: false,
        text: `Order <strong>${esc(c.id)} (${esc(c.title)})</strong> has been shipped!`,
        time: "Recently",
      });
    });

    // Invoices due soon
    invoices.filter(i => {
      if ((i.paid || 0) >= (i.amount || 0)) return false;
      const daysLeft = daysFromNow(i.dueDate);
      return daysLeft >= 0 && daysLeft <= 16;
    }).slice(0, 2).forEach(i => {
      notifs.push({
        icon: "💳", unread: false,
        text: `Invoice <strong>${esc(i.id)}</strong> is due in ${Math.max(0, daysFromNow(i.dueDate))} days · ${inr(i.amount - i.paid)} balance`,
        time: fmtDate(i.dueDate),
      });
    });

    // Overdue invoices
    invoices.filter(i => (i.paid || 0) < (i.amount || 0) && isBeforeToday(i.dueDate)).forEach(i => {
      notifs.push({
        icon: "⚠️", unread: true,
        text: `Invoice <strong>${esc(i.id)}</strong> is overdue · ${inr(i.amount - i.paid)} outstanding`,
        time: `Due ${fmtDate(i.dueDate)}`,
      });
    });

    // Fallback if no notifications
    if (notifs.length === 0) {
      notifs.push({
        icon: "✅", unread: false,
        text: "Everything is up to date - no pending actions needed",
        time: "Now",
      });
    }

    return notifs.slice(0, 5).map(n => `
      <div class="notif ${n.unread ? 'unread' : ''}">
        <span style="font-size:18px;">${n.icon}</span>
        <div>
          <div>${n.text}</div>
          <div class="notif-time">${esc(n.time)}</div>
        </div>
      </div>
    `).join("");
  },

  // ── Columns of a design board. Pass the CARD'S OWN boardId (c.boardId) -
  // not every client card lives on the same board (IND-/BRI-/PRO- prefixes
  // are different boards, each with its own generated column ids), so
  // looking columns up on a single fixed board made lookups fail for cards
  // on any other board. boardId defaults to ClientPortal.boardId() only for
  // call sites that genuinely have no specific card in hand. ──
  _stages(boardId) {
    const board = (DATA.boards || []).find(b => b.id === (boardId || ClientPortal.boardId()));
    if (board && board.columns && board.columns.length) return board.columns;
    return STATUS_COLUMNS;
  },

  _stageMeta(status, boardId) {
    const stages = ClientPortal._stages(boardId);
    const idx = stages.findIndex(s => s.id === status);
    const col = idx >= 0 ? stages[idx] : null;
    return { stages, idx: idx >= 0 ? idx : 0, color: col?.color || "#6b7280", name: col?.name || status };
  },

  _isShipping(card) {
    const stages = ClientPortal._stages(card.boardId);
    const last = stages[stages.length - 1];
    return last && card.status === last.id;
  },

  _plainPhase(name) {
    return String(name || "")
      .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
      .replace(/\s+/g, " ")
      .trim();
  },

  _productStepIndex(name) {
    const plain = ClientPortal._plainPhase(name).toLowerCase();
    return CLIENT_PRODUCT_STEPS.findIndex(step => step.toLowerCase() === plain);
  },

  // The workshop copy of this order, when this browser actually has the
  // Production Floor board. A client login does not, so this stays null
  // and the order's own column (kept in step by the server) is used.
  _productionCopy(card) {
    if (!card) return null;
    const prodBoard = (DATA.boards || []).find(b => String(b.name || "").trim().toLowerCase() === "production floor");
    if (!prodBoard) return null;
    return (DATA.cards || []).find(c =>
      c && c !== card && c.boardId === prodBoard.id && !c.archived && (
        c.id === card.linkedCardId ||
        c.sourceCardId === card.id ||
        c.linkedCardId === card.id ||
        (card.dbId && (c.labels || []).includes("handoff:" + card.dbId))
      )
    ) || null;
  },

  _productionCopyStep(card) {
    const copy = ClientPortal._productionCopy(card);
    if (!copy) return null;
    const board = (DATA.boards || []).find(b => b.id === copy.boardId);
    const col = board?.columns?.find(column => column.id === copy.status);
    const name = ClientPortal._plainPhase(col?.name);
    return ClientPortal._productStepIndex(name) >= 0 ? name : null;
  },

  _currentProductStep(card) {
    if (!card) return null;
    const own = ClientPortal._phaseNameOf(card);
    const ownIdx = ClientPortal._productStepIndex(own);
    const linked = ClientPortal._productionCopyStep(card);
    const saved = card.productStep && ClientPortal._productStepIndex(card.productStep) >= 0
      ? CLIENT_PRODUCT_STEPS[ClientPortal._productStepIndex(card.productStep)]
      : null;
    // Shipped and Delivered happen on the client board after the workshop
    // stops at Ready to Ship, so the client's own later step wins.
    if (ownIdx >= 0 && (!saved || ownIdx >= ClientPortal._productStepIndex(saved)) && (!linked || ownIdx >= ClientPortal._productStepIndex(linked))) {
      return CLIENT_PRODUCT_STEPS[ownIdx];
    }
    if (saved) return saved;
    if (linked) return linked;
    if (ClientPortal._plainPhase(own).toLowerCase() === "production") return null;
    return null;
  },

  _showProductSteps(card) {
    if (!card) return false;
    const own = ClientPortal._plainPhase(ClientPortal._phaseNameOf(card)).toLowerCase();
    if (own === "production" || own === "on hold" || own === "cancelled" || own === "canceled") {
      return !!(card.productStep || ClientPortal._productionCopy(card) || ClientPortal._productStepIndex(own) >= 0);
    }
    return ClientPortal._productStepIndex(own) >= 0 || ClientPortal._productStepIndex(card.productStep) >= 0 || !!ClientPortal._productionCopyStep(card);
  },

  // Every product step, with the one the piece has reached marked.
  productTracker(card) {
    if (!ClientPortal._showProductSteps(card)) return "";
    const current = ClientPortal._currentProductStep(card);
    const idx = ClientPortal._productStepIndex(current);
    const own = ClientPortal._plainPhase(ClientPortal._phaseNameOf(card)).toLowerCase();
    const held = own === "on hold" || own === "cancelled" || own === "canceled";
    const heldLabel = own === "on hold" ? "On hold" : "Cancelled";
    return `
      <div class="product-steps">
        <div class="product-steps-title">Where your product is</div>
        ${held ? `<div class="product-steps-note">${heldLabel}. The steps below are where it had reached.</div>` : ""}
        ${idx < 0 && !held ? `<div class="product-steps-note">In production. The exact step shows as soon as the workshop updates it.</div>` : ""}
        <ol class="product-steps-list">
          ${CLIENT_PRODUCT_STEPS.map((name, i) => {
            const state = idx < 0 ? "wait" : i < idx ? "done" : i === idx ? "now" : "wait";
            return `<li class="product-step is-${state}">
              <span class="product-step-mark">${state === "done" ? "✓" : i + 1}</span>
              <span class="product-step-name">${esc(name)}</span>
              ${state === "now" ? `<span class="product-step-here">Here</span>` : ""}
              ${i < CLIENT_PRODUCT_STEPS.length - 1 ? `<span class="product-step-arrow" aria-hidden="true">→</span>` : ""}
            </li>`;
          }).join("")}
        </ol>
      </div>`;
  },

  progressBar(status, boardId) {
    const { stages, idx, color, name } = ClientPortal._stageMeta(status, boardId);
    const pct = ((idx + 1) / stages.length) * 100;
    return `<div class="progress" style="flex:1;"><div class="progress-bar" style="width:${pct}%;background:${color};"></div></div>
            <span style="font-size:11px;color:var(--color-text-muted);min-width:80px;text-align:right;">Stage ${idx+1}/${stages.length}</span>`;
  },

  // ── Initiate payment ──
  initPayment(clientId, amount, invoiceId) {
    if (typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser() && !Session.hasClientPerm("payment")) {
      showToast("🔒 You don't have Payment access. Contact your account owner.");
      return;
    }
    if (!invoiceId) {
        showToast("Invoice not found.");
        return;
    }

    Forms.payInvoice(invoiceId);

},

  // ── Cancel a pending design request (requires "delete" permission) ──
  async cancelRequest(cardId) {
    if (typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser() && !Session.hasClientPerm("delete")) {
      showToast("🔒 You don't have Delete access. Contact your account owner.");
      return;
    }
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    if (!confirm(`Cancel design request "${c.title}"? This can't be undone.`)) return;
    const saved = await ClientPortal._persistArchive(c);
    if (!saved) return;
    c.activity = c.activity || [];
    const who = (typeof Session !== "undefined" && Session.display) ? Session.display().name : "Client";
    c.activity.unshift({ time: "just now", text: `Request cancelled by ${who}` });
    if (typeof notifyRoles === "function") {
      notifyRoles(["owner", "sales"], {
        type: "design_cancelled", level: "warning", cardId: c.id, clientId: c.clientId,
        text: `${who} cancelled design request "${c.title}" (${c.id})`,
      });
    }
    showToast(`✓ ${cardId} cancelled`);
    AppState.refresh();
  },

  // ── Archive a completed/shipped order (requires "archive" permission) ──
  async archiveOrder(cardId) {
    if (typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser() && !Session.hasClientPerm("archive")) {
      showToast("🔒 You don't have Archive access. Contact your account owner.");
      return;
    }
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const saved = await ClientPortal._persistArchive(c);
    if (!saved) return;
    showToast(`✓ ${cardId} archived`);
    AppState.refresh();
  },

  async _persistArchive(card) {
    card.archived = true;
    if (!(window.__AURUM_LIVE__ && window.API?.cards?.archive)) return true;
    if (!card.dbId) {
      card.archived = false;
      showToast("Could not save that change");
      AppState.refresh();
      return false;
    }
    try {
      await API.cards.archive(card.dbId);
      return true;
    } catch (e) {
      card.archived = false;
      showToast("Could not save that change: " + (e.message || "try again"));
      AppState.refresh();
      return false;
    }
  },

  // ── Edit a rejected order, then resubmit it for review ──
  resubmitOrder(cardId) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) { showToast("Could not find that order"); return; }
    if (typeof Forms === "undefined" || !Forms.editAndResubmitOrder) {
      showToast("Edit form is unavailable - please reload the page");
      return;
    }
    Forms.editAndResubmitOrder(cardId);
  },

  // ============================================================
  // Watch Orders
  // ============================================================
  renderWatchOrders() {
    const cl = ClientPortal.getClient();
    if (!cl) return ClientPortal._noClient();
    const myCards = ClientPortal._myCards(cl);

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Watch Orders</h1>
          <div class="page-sub">Track every order, custom and catalog - live status</div>
        </div>
      </div>

      ${myCards.length === 0
        ? `<div class="empty"><div class="empty-icon">📦</div>No orders yet.${(typeof Session !== "undefined" && Session.allowsPortalEdit && !Session.allowsPortalEdit()) ? "" : ` <button class="btn btn-primary" onclick="navigate('voice-order')">Place your first order</button>`}</div>`
        : myCards.map(c => {
          const perms = (typeof Session !== "undefined" && Session.clientPerms) ? Session.clientPerms() : { archive: true };
          const canArchive = perms.archive && ClientPortal._isShipping(c);
          const tracker = ClientPortal.productTracker(c);
          return `
        <div class="card" style="margin-bottom:14px;">
          <div style="display:flex;gap:18px;align-items:flex-start;">
            <div style="width:80px;height:80px;border-radius:10px;background:linear-gradient(135deg,#f5e8a8,#d4af37);display:grid;place-items:center;font-size:40px;cursor:pointer;flex-shrink:0;" onclick="Kanban.openCard('${esc(c.id)}','client')">${c.icon}</div>
            <div style="flex:1;min-width:0;">
              <div style="cursor:pointer;" onclick="Kanban.openCard('${esc(c.id)}','client')">
                <div style="font-weight:600;font-size:15px;">${esc(c.title)}</div>
                <div style="font-size:12px;color:var(--color-text-muted);margin-top:2px;">${esc(c.id)} · ${inr(c.budget)} · Due ${fmtDate(c.dueDate)}</div>
                ${c.approvalStatus === "rejected" ? `<div style="font-size:12px;color:var(--color-danger);margin-top:6px;background:var(--color-danger-soft, #fdecea);padding:6px 10px;border-radius:6px;">❌ Not approved${c.rejectionReason ? ": " + esc(c.rejectionReason) : ""}</div>` : ""}
                <div style="display:flex;gap:6px;margin-top:6px;">${(c.labels || []).map(l => `<span class="label-pill">${esc(l)}</span>`).join("")}</div>
              </div>
              ${tracker || `<div style="margin-top:10px;">${ClientPortal.progressTimeline(c.status, c.boardId)}</div>`}
            </div>
            ${canArchive ? `<button class="btn btn-sm" onclick="event.stopPropagation();ClientPortal.archiveOrder('${esc(c.id)}')">📥 Archive</button>` : ""}
            ${c.approvalStatus === "rejected" && (typeof Session === "undefined" || !Session.allowsPortalEdit || Session.allowsPortalEdit()) ? `<button class="btn btn-sm btn-primary" onclick="event.stopPropagation();ClientPortal.resubmitOrder('${esc(c.id)}')">🔄 Resubmit</button>` : ""}
          </div>
        </div>
      `;
        }).join("")}
    `;
    document.getElementById("content").innerHTML = html;
  },

  progressTimeline(currentStatus, boardId) {
    const { stages, idx: safeIdx, color, name } = ClientPortal._stageMeta(currentStatus, boardId);
    return `
      <div style="display:flex;align-items:center;gap:0;">
        ${stages.map((s, i) => {
          const done = i <= safeIdx;
          const isCurrent = i === safeIdx;
          return `
            <div style="display:flex;align-items:center;${i < stages.length - 1 ? 'flex:1;' : ''}">
              <div style="width:16px;height:16px;border-radius:50%;background:${done ? s.color : '#e5e8ef'};border:2px solid ${done ? s.color : '#d3d8e2'};${isCurrent ? 'box-shadow:0 0 0 3px ' + s.color + '30;' : ''}flex-shrink:0;" title="${esc(s.name)}"></div>
              ${i < stages.length - 1 ? `<div style="flex:1;height:2px;background:${i < safeIdx ? (stages[i+1]?.color || '#e5e8ef') : '#e5e8ef'};"></div>` : ''}
            </div>
          `;
        }).join("")}
      </div>
      <div style="font-size:11px;color:${color};text-align:center;font-weight:600;margin-top:6px;">${esc(name)}</div>
    `;
  },

  // ============================================================
  // My Boards (Order Boards)
  // ============================================================
  renderMyBoards() {
    const cl = ClientPortal.getClient();
    if (!cl) return ClientPortal._noClient();

    const myBoards = (DATA.boards || []).filter(b => b.clientId === cl.id && !b.archived);

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Order Boards</h1>
          <div class="page-sub">${myBoards.length} board${myBoards.length === 1 ? "" : "s"} · track your custom orders here</div>
        </div>
        <div class="page-actions">
          ${(typeof Session !== "undefined" && Session.allowsPortalEdit && !Session.allowsPortalEdit()) ? "" : `<button class="btn btn-primary" onclick="ClientPortal.openClientBoard()">+ Create Board</button>`}
        </div>
      </div>

      ${myBoards.length === 0
        ? `<div class="empty" style="margin-top:20px;">
             <div class="empty-icon">📦</div>
             <div style="font-weight:600;margin-bottom:6px;">No boards yet</div>
             <div style="font-size:13px;color:var(--color-text-soft);max-width:420px;margin:0 auto 14px;">
               Create your first order board to start tracking custom designs and orders with us.
             </div>
             ${(typeof Session !== "undefined" && Session.allowsPortalEdit && !Session.allowsPortalEdit()) ? "" : `<button class="btn btn-primary" onclick="ClientPortal.openClientBoard()">+ Create your first board</button>`}
           </div>`
        : `<div class="boards-grid">${myBoards.map(b => ClientPortal._boardCard(b)).join("")}</div>`
      }
    `;
    document.getElementById("content").innerHTML = html;
  },

  _boardCard(b) {
    const total = (typeof cardsOnBoard === "function")
      ? cardsOnBoard(b.id).length
      : (DATA.cards || []).filter(c => c.boardId === b.id && !c.archived).length;
    const bg = (typeof BOARD_BACKGROUNDS !== "undefined" && (BOARD_BACKGROUNDS[b.background] || BOARD_BACKGROUNDS.slate)) || "#475569";
    return `
      <div class="board-card" style="background:${bg};" onclick="ClientPortal.openBoardById('${esc(b.id)}')">
        <div class="board-card-inner">
          <div style="font-size:28px;">${b.icon}</div>
          <div class="board-card-name">${esc(b.name)}</div>
          <div class="board-card-meta">${total} card${total === 1 ? "" : "s"} · ${(b.columns || []).length} list${(b.columns || []).length === 1 ? "" : "s"}</div>
        </div>
      </div>
    `;
  },

  // Shared helper: correctly land on a specific board's Kanban view.
  // (navigate("kanban") is the real route id - "boards" does not exist and
  // silently falls back to the dashboard.)
  openBoardById(boardId) {
    navigate("kanban");
    setTimeout(() => {
      if (typeof Kanban !== "undefined" && Kanban.openBoard) {
        Kanban.openBoard(boardId);
      }
    }, 0);
  },

  // Opens this client's own order board. Falls back to the boards list
  // only when they do not have one yet.
  goToMyBoard() {
    const id = ClientPortal.boardId();
    if (id) {
      ClientPortal.openBoardById(id);
      return;
    }
    navigate("client-boards");
  },

  // ── No client fallback ──
  _noClient() {
    document.getElementById("content").innerHTML = `
      <div class="empty" style="margin-top:40px;">
        <div class="empty-icon">🔒</div>
        <div style="font-weight:600;margin-bottom:6px;">No client account linked</div>
        <div style="font-size:13px;color:var(--color-text-soft);max-width:420px;margin:0 auto;">
          This portal is for client accounts. Your login isn't linked to a client yet.
        </div>
      </div>`;
  },
  
  async createClientBoard(opts = {}) {
    const cl = ClientPortal.getClient();
    if (!cl) return ClientPortal._noClient();

    const name = opts.name || `${cl.name} Board`;
    const description = opts.description || `Order board for ${cl.name}`;

    if (window.__AURUM_LIVE__ && window.API) {
      try {
        const row = await API.boards.create({
          name, description,
          icon: "📦", background: "navy", color: "#2563eb",
          visibility: "public", clientId: cl.id,
          columns: CLIENT_ORDER_PHASES,
        });
        const full = await API.boards.get(row.id);
        const board = {
          id: full.id, name: full.name, description: full.description, icon: full.icon,
          background: full.background, color: full.color, starred: false, archived: false,
          visibility: full.visibility, createdAt: (full.created_at || "").slice(0, 10),
          members: (full.members || []).map(m => m.user_id),
          clientId: full.client_id || cl.id,
          columns: (full.columns || []).sort((a, b) => a.sort_order - b.sort_order)
            .map(c => ({ id: c.id, name: c.name, color: c.color, wipLimit: c.wip_limit })),
        };
        DATA.boards.push(board);
        persistClientBoardLink(board.id, cl.id);
        if (typeof Forms !== "undefined" && Forms._notifyBoardCreated) {
          Forms._notifyBoardCreated(board.id, board.name, cl.id);
        }
        showToast(`✓ Board created for ${cl.name}`);
        ClientPortal.openBoardById(board.id);
      } catch (e) {
        showToast("✗ Could not create board: " + e.message);
      }
      return;
    }

    // Demo / no-backend fallback - local only, won't survive a refresh.
    // IDs include a random component (not just Date.now()) so two boards
    // created in quick succession (e.g. an accidental double-click on
    // "+ Create Board") can never collide and end up sharing the same id -
    // which would otherwise make the newer board silently resolve back to
    // the older one (and show its cards) since getBoard() returns the first
    // match for a given id.
    const uid = () => Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
    const newBoard = {
      id: "board_" + uid(),
      name, clientId: cl.id, description,
      icon: "📦", background: "navy", color: "#2563eb",
      starred: false, archived: false, visibility: "public",
      createdAt: new Date().toISOString().slice(0, 10),
      members: [],
      columns: CLIENT_ORDER_PHASES.map((p, i) => ({ id: `phase_${i}_` + uid(), name: p.name, color: p.color })),
    };
    DATA.boards.push(newBoard);
    persistClientBoardLink(newBoard.id, cl.id);
    if (typeof Forms !== "undefined" && Forms._notifyBoardCreated) {
      Forms._notifyBoardCreated(newBoard.id, newBoard.name, cl.id);
    }
    showToast(`Board created for ${cl.name}`);
    ClientPortal.openBoardById(newBoard.id);
  },

  openClientBoard() {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    // Wired to the "+ Create Board" buttons - shows a details dialog so the
    // client can name/describe the board, then creates it on submit. This
    // lets the client create additional boards over time via the same flow.
    const cl = ClientPortal.getClient();
    if (!cl) return ClientPortal._noClient();

    Forms.open(
      "Create Order Board",
      `New order board for ${esc(cl.name)}`,
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Board name</label>
            <input id="f_boardName" value="${esc(cl.name)} Board" required />
          </div>
          <div class="form-field full">
            <label>Description (optional)</label>
            <textarea id="f_boardDesc" rows="3" placeholder="What is this board for?"></textarea>
          </div>
          <div class="form-field full">
            <strong>Order stages included:</strong> ${CLIENT_ORDER_PHASES.map(c => `<span class="label-pill">${c.name}</span>`).join(" ")}
          </div>
        </div>
      `,
      "Create Board",
      `ClientPortal.submitCreateClientBoard()`
    );
  },

  submitCreateClientBoard() {
    if (ClientPortal._creatingBoard) return; // guard against a fast double-click firing this twice
    const name = (Forms.val("f_boardName") || "").trim();
    const description = Forms.val("f_boardDesc") || "";
    if (!name) { showToast("Board name is required"); return; }
    ClientPortal._creatingBoard = true;
    Promise.resolve(ClientPortal.createClientBoard({ name, description }))
      .finally(() => { ClientPortal._creatingBoard = false; });
  },
  

  // ============================================================
  // Finance & Invoices
  // ============================================================
  renderFinance() {
    const cl = ClientPortal.getClient();
    if (!cl) return ClientPortal._noClient();
    const myInvoices = DATA.invoices.filter(i => i.clientId === cl.id);
    const myPayments = DATA.payments.filter(p => p.clientId === cl.id);

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Finance &amp; Invoices</h1>
          <div class="page-sub">Your invoices and payments</div>
        </div>
      </div>

      <div class="client-outstanding">
        <div class="client-outstanding-k">Outstanding</div>
        <div class="client-outstanding-amt">${inr(cl.outstanding)}</div>
        <div class="client-outstanding-sub">Amount still to pay</div>
      </div>

      <div class="card">
        <div class="card-title">Invoices</div>
        ${myInvoices.length === 0
          ? '<div class="empty"><div class="empty-icon">📄</div>No invoices yet</div>'
          : `
        <div class="scroll-list">
        <table class="table">
          <thead><tr><th>Invoice</th><th>Date</th><th>Due Date</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Status</th><th></th></tr></thead>
          <tbody>
            ${myInvoices.map(i => {
              const bal = i.amount - i.paid;
              const isOverdue = bal > 0 && isBeforeToday(i.dueDate);
              const status = String(i.status || "unpaid").toLowerCase();
              return `<tr>
                <td><strong>${esc(i.id)}</strong></td>
                <td data-label="Date">${fmtDate(i.date)}</td>
                <td data-label="Due">${fmtDate(i.dueDate)}${isOverdue ? ' <span style="color:var(--color-danger);font-size:10px;">OVERDUE</span>' : ''}</td>
                <td data-label="Amount">${inr(i.amount)}</td>
                <td data-label="Paid">${inr(i.paid)}</td>
                <td data-label="Balance"><strong style="${bal > 0 ? "color:var(--color-danger);" : ""}">${inr(bal)}</strong></td>
                <td data-label="Status"><span class="status-pill status-${esc(status)}">${esc(status.toUpperCase())}</span></td>
                <td class="actions-cell">
                  <button class="btn btn-sm" onclick="ClientPortal.downloadInvoice('${esc(i.id)}')">📄 PDF</button>
                  ${bal > 0
                    ? `<button class="btn btn-sm btn-primary" onclick="ClientPortal.initPayment('${esc(cl.id)}', ${bal}, '${esc(i.id)}')">Pay Now</button>`
                    : ""}
                </td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
        </div>`}
      </div>

      <div class="card" style="margin-top:18px;">
        <div class="card-title">Payment History</div>
        ${myPayments.length === 0
          ? '<div class="empty"><div class="empty-icon">💳</div>No payments recorded yet</div>'
          : `
        <div class="scroll-list">
        <table class="table">
          <thead><tr><th>Receipt</th><th>Date</th><th>Invoice</th><th>Mode</th><th>Amount</th><th></th></tr></thead>
          <tbody>
            ${myPayments.map(p => `<tr>
              <td><strong>${esc(p.id)}</strong></td>
              <td data-label="Date">${fmtDate(p.date)}</td>
              <td data-label="Invoice">${esc(p.invoice)}</td>
              <td data-label="Mode">${esc(p.mode)}</td>
              <td data-label="Amount">${inr(p.amount)}</td>
              <td class="actions-cell">
                ${ClientPortal._proofLink(p)}
                <button class="btn btn-sm" onclick="ClientPortal.downloadReceipt('${esc(p.id)}')">📄 Receipt</button>
              </td>
            </tr>`).join("")}
          </tbody>
        </table>
        </div>`}
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ── Download invoice as PDF (print window — save as PDF and send it) ──
  downloadInvoice(invoiceId) {
    const inv = (DATA.invoices || []).find(i => i.id === invoiceId);
    if (!inv) { showToast("✗ Invoice not found"); return; }
    const model = Exporter.invoiceFromRecord(inv);
    Exporter.print(inv.id, Exporter.invoiceHtml(model), { bare: true });
  },

  _proofLink(p) {
    const fromNotes = (String(p.notes || "").match(/https?:\/\/\S+/) || [])[0] || "";
    const url = (p.screenshots && p.screenshots[0]) || fromNotes;
    if (!url) return "";
    return `<a class="btn btn-sm" href="${esc(url)}" target="_blank" rel="noopener">🧾 Receipt photo</a>`;
  },

  // ── Download a payment receipt as PDF (via Exporter.print) ──
  downloadReceipt(receiptId) {
    const p = (DATA.payments || []).find(x => x.id === receiptId);
    if (!p) { showToast("✗ Receipt not found"); return; }
    const cl = ClientPortal.getClient();
    const bodyHtml = `
      <h1>Receipt ${esc(p.id)}</h1>
      <div class="muted">Received from: ${esc(cl?.name || "-")}</div>
      <table>
        <thead><tr><th>Date</th><th>Invoice</th><th>Mode</th><th class="right">Amount</th></tr></thead>
        <tbody>
          <tr>
            <td>${esc(fmtDate(p.date))}</td>
            <td>${esc(p.invoice)}</td>
            <td>${esc(p.mode)}</td>
            <td class="right total">${esc(inr(p.amount))}</td>
          </tr>
        </tbody>
      </table>
    `;
    Exporter.print(`Receipt ${p.id}`, bodyHtml);
  },

  // ============================================================
  // Team & Permissions
  // ============================================================
  renderTeam() {
    const cl = ClientPortal.getClient();
    if (!cl) return ClientPortal._noClient();
    cl.subUsers = cl.subUsers || [];

    // Defense-in-depth: this page is also blocked at the router level (app.js),
    // but never render owner-only management UI for a team member session.
    if (typeof Session !== "undefined" && Session.isSubUser && Session.isSubUser()) {
      return renderLocked("Owner-only", "Only your account owner can view or manage team member access. Contact them if you need a permission changed.");
    }

    const PERMS = [
      { key: "view",    label: "View",    icon: "👁", desc: "See orders, catalog, and status" },
      { key: "editor",  label: "Editor",  icon: "✏️", desc: "Submit and edit design requests" },
      { key: "delete",  label: "Delete",  icon: "🗑", desc: "Cancel a pending design request" },
      { key: "payment", label: "Payment", icon: "💳", desc: "Make payments on invoices" },
      { key: "invoice", label: "Invoice", icon: "🧾", desc: "See invoices & payment history" },
      { key: "archive", label: "Archive", icon: "📥", desc: "Archive completed/shipped orders" },
    ];

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Team &amp; Permissions</h1>
          <div class="page-sub">Add your employees, give each one their own login, and choose exactly what they can access - internal factory costs are never visible to anyone on your team.</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="Forms.newSubUser()">+ Add Team Member</button>
        </div>
      </div>

      <div class="card">
        <div class="page-header" style="margin-bottom:10px;">
          <div class="card-title" style="margin:0;">📋 Assigned Tasks</div>
          <div class="page-actions">
            ${cl.subUsers.length === 0
              ? `<button class="btn" disabled title="Add a team member first" style="opacity:0.5;cursor:not-allowed;">+ Assign Task</button>`
              : `<button class="btn btn-primary" onclick="Forms.newClientTask()">+ Assign Task</button>`}
          </div>
        </div>
        ${ClientPortal._renderTaskList(cl, { forOwner: true })}
      </div>

      <div class="card" style="margin-top:18px;">
        <div class="card-title">Your Team Members</div>
        ${cl.subUsers.length === 0
          ? '<div class="empty"><div class="empty-icon">👥</div>No team members yet. Add an employee to give them their own login.</div>'
          : cl.subUsers.map((s, idx) => `
          <div class="team-member">
            <div class="team-member-head">
              <div class="team-avatar">${esc(s.name.split(' ').map(w=>w[0]).slice(0,2).join(''))}</div>
              <div class="team-member-meta">
                <strong>${esc(s.name)}</strong>
                ${s.active === false ? '<span class="label-pill" style="margin-left:6px;background:var(--color-danger-soft);color:var(--color-danger);">DISABLED</span>' : ''}
                <div class="team-member-email">${esc(s.email)} · login ID</div>
              </div>
              <div style="display:flex;gap:8px;flex-shrink:0;">
                <button class="btn btn-sm" onclick="ClientPortal.editSubUserPassword('${esc(cl.id)}', ${idx})">${s.password || s.authLinked ? "Edit password" : "Set password"}</button>
                <button class="btn btn-sm btn-danger" onclick="ClientPortal.removeSubUser('${esc(cl.id)}', ${idx})">Remove</button>
              </div>
            </div>
            ${!s.password && !s.authLinked ? '<div class="team-member-warn">This login is not active yet. Set a password so they can sign in.</div>' : ''}
            <div class="perm-chips">
              ${PERMS.map(p => `
                <label class="perm-chip">
                  <input type="checkbox" ${s.permissions?.[p.key] ? "checked" : ""}
                         onchange="ClientPortal.toggleSubUserPermission('${esc(cl.id)}', ${idx}, '${p.key}', this.checked)" />
                  <span aria-hidden="true">${p.icon}</span> ${p.label}
                </label>
              `).join("")}
            </div>
          </div>
        `).join("")}
      </div>

      <div class="card" style="margin-top:18px;">
        <div class="card-title">Permissions Explained</div>
        <div class="perm-legend">
          ${PERMS.map(p => `
            <div class="perm-legend-item">
              <span class="perm-card-icon" aria-hidden="true">${p.icon}</span>
              <div class="perm-card-text">
                <span class="perm-card-name">${p.label}</span>
                <span class="perm-card-desc">${p.desc}</span>
              </div>
            </div>
          `).join("")}
        </div>
        <div class="notif" style="margin-top:14px;border-left-color:var(--color-success);">
          <span style="font-size:18px;">🔒</span>
          <div>
            <strong>Privacy guarantee</strong>
            <div style="font-size:12px;">Only you (the account owner) can see this page and everyone's permissions here. Each team member, once signed in, only ever sees their own access - never anyone else's - and never Blueice Gems' internal factory cost, designer salary, or margin information.</div>
          </div>
        </div>
      </div>

      <div class="card" style="margin-top:18px;">
        <div class="card-title">Notification Preferences</div>
        <div class="notif-prefs-sub">Choose how you hear about each update. SMS and email are on by default.</div>
        <div class="notif-prefs">
        ${[
          { key: "design_ready", label: "New design ready for review" },
          { key: "changes_ack", label: "Design changes acknowledged" },
          { key: "order_confirmed", label: "Order confirmed" },
          { key: "shipping_update", label: "Shipping update" },
          { key: "payment_due", label: "Payment due reminder" },
          { key: "invoice_gen", label: "Invoice generated" },
        ].map(evt => {
          const prefs = cl.notifPrefs || {};
          const current = prefs[evt.key] || { sms: true, email: true, whatsapp: false };
          const channel = (id, name, on) => `
            <label class="notif-channel">
              <input type="checkbox" ${on ? "checked" : ""} onchange="ClientPortal.toggleNotif('${esc(cl.id)}','${evt.key}','${id}',this.checked)">
              <span>${name}</span>
            </label>`;
          return `
          <div class="notif-row">
            <div class="notif-label">${evt.label}</div>
            <div class="notif-channels">
              ${channel("sms", "SMS", current.sms)}
              ${channel("email", "Email", current.email)}
              ${channel("whatsapp", "WhatsApp", current.whatsapp)}
            </div>
          </div>`;
        }).join("")}
        </div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ── Team member actions ──
  toggleSubUserPermission(clientId, idx, key, checked) {
    const cl = clientById(clientId);
    if (!cl || !cl.subUsers || !cl.subUsers[idx]) return;
    cl.subUsers[idx].permissions = cl.subUsers[idx].permissions || {};
    cl.subUsers[idx].permissions[key] = checked;
    persistClientSubUsers(clientId);
    showToast(`✓ ${cl.subUsers[idx].name}'s "${key}" access ${checked ? "granted" : "revoked"}`);
    const su = cl.subUsers[idx];
    if (window.__AURUM_LIVE__ && window.API?.clients?.subUsers?.update && /^[0-9a-f-]{36}$/i.test(String(su.id))) {
      API.clients.subUsers.update(clientId, su.id, { permissions: su.permissions }).catch(err => {
        showToast("✗ Could not save that permission: " + (err.message || "try again"));
      });
    }
  },

  editSubUserPassword(clientId, idx) {
    const cl = clientById(clientId);
    const su = cl?.subUsers?.[idx];
    if (!su) return;
    ClientPortal._passwordEdit = { clientId, id: su.id, idx };
    const hasPassword = !!(su.password || su.authLinked);
    Forms.open(
      hasPassword ? "Edit password" : "Set password",
      hasPassword
        ? `Change the sign-in password for ${esc(su.name)}`
        : `New sign-in password for ${esc(su.name)}`,
      `<div class="form-field"><label>Password *</label><input id="f_password" type="text" placeholder="At least 6 characters" /></div>
       <div style="font-size:12px;color:var(--color-text-muted);margin-top:8px;">They'll use this with ${esc(su.email)} on the team member sign-in page.</div>`,
      hasPassword ? "Update password" : "Save password",
      "ClientPortal.submitSubUserPassword"
    );
  },

  async submitSubUserPassword() {
    const target = ClientPortal._passwordEdit;
    if (!target) return;
    const cl = clientById(target.clientId);
    const su = (cl?.subUsers || []).find(s => s.id === target.id) || cl?.subUsers?.[target.idx];
    if (!cl || !su) return;
    const hadPassword = !!(su.password || su.authLinked);
    const password = String(Forms.val("f_password") || "").trim();
    if (password.length < 6) {
      showToast("✗ Password must be at least 6 characters");
      return;
    }
    delete su.password;
    delete su.provisionError;
    if (window.__AURUM_LIVE__ && window.API?.clients?.subUsers) {
      try {
        const payload = {
          name: su.name,
          email: su.email,
          password,
          permissions: su.permissions || {},
        };
        const saved = /^[0-9a-f-]{36}$/i.test(String(su.id))
          ? await API.clients.subUsers.update(cl.id, su.id, payload)
          : await API.clients.subUsers.add(cl.id, payload);
        if (!(saved?.loginReady || saved?.auth_user_id)) {
          showToast("The server did not save that password. Try again.");
          return;
        }
        if (saved.id) su.id = saved.id;
        su.authLinked = true;
      } catch (err) {
        showToast("Could not save that password: " + (err.message || "try again"));
        return;
      }
    } else if (!window.__AURUM_LIVE__) {
      su.password = password;
    }
    persistClientSubUsers(cl.id);
    closeModal();
    showToast(`✓ Password ${hadPassword ? "updated" : "saved"} for ${su.name}.`);
    AppState.refresh();
  },

  removeSubUser(clientId, idx) {
    const cl = clientById(clientId);
    if (!cl || !cl.subUsers || !cl.subUsers[idx]) return;
    const name = cl.subUsers[idx].name;
    const removedId = cl.subUsers[idx].id;
    if (!confirm(`Remove ${name} from your team?`)) return;
    cl.subUsers.splice(idx, 1);
    persistClientSubUsers(clientId);
    if (window.__AURUM_LIVE__ && window.API?.clients?.subUsers?.remove && /^[0-9a-f-]{36}$/i.test(String(removedId))) {
      API.clients.subUsers.remove(clientId, removedId).catch(err => {
        console.warn("[team] remove failed", err);
        showToast("✗ Removed here, but the server login could not be deleted: " + (err.message || "try again"));
      });
    }
    // Also drop any tasks assigned to them
    DATA.clientTasks = (DATA.clientTasks || []).filter(t => t.assignedTo !== removedId);
    persistClientTasks();
    showToast(`✓ ${name} removed from team`);
    AppState.refresh();
  },

  // ── Tasks: shared renderer for both owner (all tasks) and member (their own) ──
  _renderTaskList(cl, { forOwner }) {
    const subUserId = (typeof Session !== "undefined" && Session.subUser) ? Session.subUser.id : null;
    let tasks = (DATA.clientTasks || []).filter(t => t.clientId === cl.id);
    if (!forOwner) tasks = tasks.filter(t => t.assignedTo === subUserId); // member sees ONLY their own
    if (tasks.length === 0) {
      return `<div class="empty"><div class="empty-icon">✅</div>${forOwner ? "No tasks assigned yet." : "No tasks assigned to you right now."}</div>`;
    }
    tasks = tasks.slice().sort((a, b) => (a.status === b.status ? 0 : a.status === "pending" ? -1 : 1));
    const PERM_ICON = { view: "👁", editor: "✏️", delete: "🗑", payment: "💳", invoice: "🧾", archive: "📥" };
    return tasks.map(t => {
      const assignee = (cl.subUsers || []).find(s => s.id === t.assignedTo);
      const isMine = subUserId && t.assignedTo === subUserId;
      const canComplete = forOwner ? false : isMine; // members complete their own; owner uses Reopen/Delete
      return `
        <div style="display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-bottom:1px solid var(--color-border);">
          <div style="width:30px;height:30px;border-radius:50%;background:${t.status === "done" ? "var(--color-success-soft)" : "var(--color-warning-soft)"};display:grid;place-items:center;font-size:14px;flex-shrink:0;margin-top:2px;">${t.status === "done" ? "✅" : "🕓"}</div>
          <div style="flex:1;">
            <div style="font-weight:600;font-size:13.5px;${t.status === "done" ? "text-decoration:line-through;color:var(--color-text-muted);" : ""}">${esc(t.title)}</div>
            ${t.description ? `<div style="font-size:12px;color:var(--color-text-soft);margin-top:2px;">${esc(t.description)}</div>` : ""}
            <div style="font-size:11px;color:var(--color-text-muted);margin-top:4px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              ${forOwner ? `<span>👤 ${esc(assignee?.name || "Unknown")}</span>` : ""}
              <span class="label-pill">${PERM_ICON[t.requiredPermission] || "🔑"} ${esc(t.requiredPermission || "-")}</span>
              ${t.dueDate ? `<span>· Due ${fmtDate(t.dueDate)}</span>` : ""}
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0;">
            ${canComplete && t.status !== "done" ? `<button class="btn btn-sm btn-primary" onclick="ClientPortal.completeTask('${esc(t.id)}')">Mark Complete</button>` : ""}
            ${forOwner && t.status === "done" ? `<button class="btn btn-sm" onclick="ClientPortal.reopenTask('${esc(t.id)}')">Reopen</button>` : ""}
            ${forOwner ? `<button class="btn btn-sm btn-danger" onclick="ClientPortal.deleteTask('${esc(t.id)}')">Delete</button>` : ""}
          </div>
        </div>`;
    }).join("");
  },

  // ── Assign a task to a team member (owner only; called by Forms.submitClientTask) ──
  assignTask({ clientId, title, description, assignedTo, requiredPermission, dueDate }) {
    const cl = clientById(clientId);
    if (!cl) return { ok: false, error: "Client not found" };
    if (!title || !assignedTo) return { ok: false, error: "Title and assignee are required" };
    const member = (cl.subUsers || []).find(s => s.id === assignedTo);
    if (!member) return { ok: false, error: "That team member no longer exists" };
    if (requiredPermission && !member.permissions?.[requiredPermission]) {
      return { ok: false, error: `${member.name} doesn't have "${requiredPermission}" access - grant it first or choose someone else.` };
    }
    DATA.clientTasks = DATA.clientTasks || [];
    const task = {
      id: "task_" + Date.now(),
      clientId, title, description: description || "",
      assignedTo, requiredPermission: requiredPermission || "view",
      status: "pending", dueDate: dueDate || null,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    DATA.clientTasks.push(task);
    persistClientTasks();
    if (typeof notifyRoles === "function" && Session?.hasClientPerm) {
      // (internal-staff notification helper reused here isn't applicable to client sub-users;
      // the member simply sees it on their own dashboard next time they view it.)
    }
    return { ok: true, task };
  },

  completeTask(taskId) {
    const t = (DATA.clientTasks || []).find(x => x.id === taskId);
    if (!t) return;
    const subUserId = (typeof Session !== "undefined" && Session.subUser) ? Session.subUser.id : null;
    if (subUserId && t.assignedTo !== subUserId) {
      showToast("🔒 This task isn't assigned to you.");
      return;
    }
    t.status = "done";
    t.completedAt = new Date().toISOString().slice(0, 10);
    persistClientTasks();
    showToast(`✓ "${t.title}" marked complete`);
    AppState.refresh();
  },

  reopenTask(taskId) {
    const t = (DATA.clientTasks || []).find(x => x.id === taskId);
    if (!t) return;
    t.status = "pending";
    delete t.completedAt;
    persistClientTasks();
    AppState.refresh();
  },

  deleteTask(taskId) {
    if (!confirm("Delete this task?")) return;
    DATA.clientTasks = (DATA.clientTasks || []).filter(t => t.id !== taskId);
    persistClientTasks();
    showToast("✓ Task deleted");
    AppState.refresh();
  },

  // ============================================================
  // "My Tasks" - personal To Do / Doing / Done board for whoever
  // is logged into the client portal (primary account owner or a
  // team member). Shows tasks they added themselves PLUS tasks
  // assigned to them by the account owner - everything new lands
  // in "To Do".
  // ============================================================
  _myTaskIdentity() {
    return (typeof Session !== "undefined" && Session.subUser) ? Session.subUser.id : "primary";
  },

  renderMyTasks() {
    const cl = ClientPortal.getClient();
    if (!cl) return ClientPortal._noClient();
    const myId = ClientPortal._myTaskIdentity();
    const mine = (DATA.clientTasks || []).filter(t => t.clientId === cl.id && t.assignedTo === myId);
    const todo  = mine.filter(t => t.status !== "doing" && t.status !== "done");
    const doing = mine.filter(t => t.status === "doing");
    const done  = mine.filter(t => t.status === "done");

    const renderCard = (t, key) => `
      <div class="card" style="padding:12px;margin-bottom:10px;">
        <div style="font-weight:600;font-size:13px;${key === 'done' ? 'text-decoration:line-through;color:var(--color-text-muted);' : ''}">${esc(t.title)}</div>
        ${t.description ? `<div style="font-size:12px;color:var(--color-text-soft);margin-top:4px;">${esc(t.description)}</div>` : ""}
        ${t.dueDate ? `<div style="font-size:11px;color:var(--color-text-muted);margin-top:4px;">Due ${fmtDate(t.dueDate)}</div>` : ""}
        <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap;">
          ${key === "todo"  ? `<button class="btn btn-sm btn-primary" onclick="ClientPortal.setMyTaskStatus('${esc(t.id)}','doing')">▶ Start</button>` : ""}
          ${key === "doing" ? `<button class="btn btn-sm btn-primary" onclick="ClientPortal.setMyTaskStatus('${esc(t.id)}','done')">✓ Mark Done</button>` : ""}
          ${key === "doing" ? `<button class="btn btn-sm" onclick="ClientPortal.setMyTaskStatus('${esc(t.id)}','todo')">← Back to To Do</button>` : ""}
          ${key === "done"  ? `<button class="btn btn-sm" onclick="ClientPortal.setMyTaskStatus('${esc(t.id)}','doing')">↺ Reopen</button>` : ""}
          ${t.selfAdded ? `<button class="btn btn-sm btn-danger" onclick="ClientPortal.deleteTask('${esc(t.id)}')">🗑</button>` : ""}
        </div>
      </div>`;

    const column = (title, icon, list, key) => `
      <div style="flex:1;min-width:240px;">
        <div style="font-weight:700;font-size:13px;margin-bottom:10px;">${icon} ${title} <span class="label-pill" style="margin-left:6px;">${list.length}</span></div>
        ${list.length === 0
          ? `<div class="empty" style="padding:20px 10px;font-size:12px;">Nothing here</div>`
          : list.map(t => renderCard(t, key)).join("")}
      </div>`;

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">My Tasks</h1>
          <div class="page-sub">Your personal to-dos, plus anything assigned to you</div>
        </div>
      </div>

      <div class="card" style="margin-bottom:18px;">
        <div style="display:flex;gap:8px;">
          <input id="f_myTaskTitle" placeholder="Add a task…" style="flex:1;" onkeydown="if(event.key==='Enter'){ClientPortal.addMyTask('${cl.id}')}" />
          <button class="btn btn-primary" onclick="ClientPortal.addMyTask('${cl.id}')">+ Add</button>
        </div>
      </div>

      <div style="display:flex;gap:16px;flex-wrap:wrap;">
        ${column("To Do", "🕓", todo, "todo")}
        ${column("Doing", "🔧", doing, "doing")}
        ${column("Done", "✅", done, "done")}
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  addMyTask(clientId) {
    const title = (Forms.val("f_myTaskTitle") || "").trim();
    if (!title) { showToast("Task title is required"); return; }
    const myId = ClientPortal._myTaskIdentity();
    DATA.clientTasks = DATA.clientTasks || [];
    DATA.clientTasks.push({
      id: "task_" + Date.now(),
      clientId,
      title,
      description: "",
      assignedTo: myId,
      requiredPermission: "view",
      status: "todo",
      dueDate: null,
      createdAt: new Date().toISOString().slice(0, 10),
      selfAdded: true,
    });
    persistClientTasks();
    showToast("✓ Task added to To Do");
    AppState.refresh();
  },

  setMyTaskStatus(taskId, status) {
    const t = (DATA.clientTasks || []).find(x => x.id === taskId);
    if (!t) return;
    const myId = ClientPortal._myTaskIdentity();
    if (t.assignedTo !== myId) { showToast("🔒 This isn't your task."); return; }
    t.status = status;
    if (status === "done") t.completedAt = new Date().toISOString().slice(0, 10);
    else delete t.completedAt;
    persistClientTasks();
    AppState.refresh();
  },

  // ── Notification preference toggle ──
  toggleNotif(clientId, evtKey, channel, checked) {
    const cl = clientById(clientId);
    if (!cl) return;
    if (!cl.notifPrefs) cl.notifPrefs = {};
    if (!cl.notifPrefs[evtKey]) cl.notifPrefs[evtKey] = { sms: true, email: true, whatsapp: false };
    cl.notifPrefs[evtKey][channel] = checked;
    persistClientNotifPrefs(clientId);
  },
};