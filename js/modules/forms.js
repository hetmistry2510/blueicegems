/* ===========================================
   Forms Module - Add New entities
   =========================================== */

// Small inline audio player for an existing voice note on a card. Was
// referenced from editAndResubmitOrder() but never actually defined -
// opening "Edit & Resubmit" on any order that already had a voice note
// threw a ReferenceError instead of showing the recording.
// Converts an ISO date string ("YYYY-MM-DD", what <input type="date"> always
// stores/returns) into the MM-DD-YY display format the client should see.
// Never touches the underlying stored value - display only.
function formatDateMMDDYY(isoDate) {
  if (!isoDate) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return "";
  const [, yyyy, mm, dd] = m;
  return `${mm}-${dd}-${yyyy.slice(2)}`;
}

// Local calendar day as YYYY-MM-DD. Due dates cannot be earlier than this.
function todayISODate() {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

function dueDateIsPast(isoDate) {
  return !!(isoDate && isoDate < todayISODate());
}

// Voice messages queued on a new card. Record adds another message
// instead of replacing the one already captured.
function pendingVoicesListHTML() {
  const blobs = (typeof Forms !== "undefined" && Forms._voiceBlobs) || [];
  if (!blobs.length) return "";
  return blobs.map((blob, i) => `
    <div class="card-attach-item">
      <span class="card-attach-badge">AUDIO</span>
      <span class="card-attach-name">Voice ${i + 1}</span>
      <button type="button" class="btn btn-sm" onclick="Forms.playPendingOrderVoice(${i})">Play</button>
      <button type="button" class="card-attach-remove" title="Remove voice" onclick="Forms.removePendingOrderVoice(${i})">×</button>
    </div>`).join("");
}

function voiceCaptureBoxHTML() {
  const count = (typeof Forms !== "undefined" && Forms._voiceBlobs && Forms._voiceBlobs.length) || 0;
  return `
    <div id="voiceRecorderBox" class="order-voice">
      <button type="button" class="btn" id="newOrderMicBtn" onclick="Forms.startVoiceCapture()">${count ? "Add voice" : "Record"}</button>
      <span id="newOrderVoiceStatus">${count ? count + " voice message" + (count === 1 ? "" : "s") : "No recording yet"}</span>
      <div id="pendingVoiceList" class="card-attach-list">${pendingVoicesListHTML()}</div>
    </div>
  `;
}

function existingVoiceNotesHTML(card) {
  const notes = typeof cardVoiceList === "function" ? cardVoiceList(card) : (card && card.voiceNote ? [{ url: card.voiceNote, name: "Voice 1" }] : []);
  if (!notes.length) return `<div style="font-size:12px;color:var(--color-text-muted);">No recording yet</div>`;
  return notes.map((v, i) => `
    <div style="display:flex;gap:8px;align-items:center;margin-top:6px;">
      <span style="font-size:12px;">🎤 ${esc(v.name || ("Voice " + (i + 1)))}</span>
      <button type="button" class="btn btn-sm" onclick="Forms.playVoiceNote('${esc(card.id)}', ${i})">▶ Play</button>
    </div>`).join("");
}

// File picker for a card that does not exist yet. Chosen files stay in
// Forms._pendingAttachments until the card is created, then get uploaded.
function pendingFilesListHTML() {
  const files = (typeof Forms !== "undefined" && Forms._pendingAttachments) || [];
  if (!files.length) return "";
  return files.map((f, i) => {
    const thumb = f.type === "image" && f.previewUrl
      ? `<img class="card-attach-thumb" src="${esc(f.previewUrl)}" alt="" />`
      : `<span class="card-attach-badge">${f.type === "pdf" ? "PDF" : f.type === "voice" ? "AUDIO" : "FILE"}</span>`;
    return `
      <div class="card-attach-item">
        ${thumb}
        <span class="card-attach-name">${esc(f.name)}</span>
        <span class="card-attach-size">${esc(f.size)}</span>
        <button type="button" class="card-attach-remove" title="Remove file" onclick="Forms.removePendingFile(${i})">×</button>
      </div>`;
  }).join("");
}

function cardAttachBoxHTML() {
  return `
    <div class="card-attach"
      ondragenter="Forms.cardFilesDrag(event)"
      ondragover="Forms.cardFilesDrag(event)"
      ondragleave="Forms.cardFilesLeave(event)"
      ondrop="Forms.cardFilesDrop(event)">
      <button type="button" class="card-attach-btn" onclick="Forms.pickCardFiles()">
        <svg class="card-attach-ico" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
          <path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
        </svg>
        <span>Attach files</span>
      </button>
      <input id="f_cardfiles" class="order-photo-input" type="file" multiple onchange="Forms.addPendingFiles(this)" />
      <div id="f_cardfiles_list" class="card-attach-list">${pendingFilesListHTML()}</div>
    </div>
  `;
}

// iPhone records audio/mp4. Labeling that file as webm makes Safari reject Play.
function preferredVoiceMime() {
  const types = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return "";
  return types.find(type => {
    try { return MediaRecorder.isTypeSupported(type); } catch (e) { return false; }
  }) || "";
}

function voiceBlobType(recorder) {
  const reported = (recorder && recorder.mimeType) || "";
  const base = reported.split(";")[0];
  if (base) return base;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios ? "audio/mp4" : "audio/webm";
}

function voiceNoteFile(blob, id) {
  const type = ((blob && blob.type) || "audio/mp4").split(";")[0];
  const ext = /mp4|m4a|aac/i.test(type) ? "m4a" : /ogg/i.test(type) ? "ogg" : "webm";
  voiceNoteSeq += 1;
  const stamp = Date.now().toString(36);
  const tag = String(id || "card").replace(/[^a-z0-9]/gi, "").slice(0, 8) || "card";
  return new File([blob], `voice-note-${tag}-${stamp}-${voiceNoteSeq}.${ext}`, { type });
}
let voiceNoteSeq = 0;

// Safari reports an infinite duration for a fresh recording and then refuses
// to play it. A seek to the end and back to the start makes the file playable.
function playRecordedAudio(src) {
  const audio = new Audio();
  audio.setAttribute("playsinline", "");
  audio.preload = "auto";
  audio.src = src;
  audio.addEventListener("loadedmetadata", () => {
    if (audio.duration === Infinity || Number.isNaN(audio.duration)) {
      const rewind = () => {
        audio.removeEventListener("timeupdate", rewind);
        try { audio.currentTime = 0; } catch (e) {}
      };
      audio.addEventListener("timeupdate", rewind);
      try { audio.currentTime = 1e101; } catch (e) {}
    }
  });
  return audio;
}

function mmddyyDateFieldHTML(id, isoValue = "", extraAttrs = "") {
  const displayId = `${id}_display`;
  const isDisabled = /disabled/.test(extraAttrs);
  const today = todayISODate();
  const hasMin = /\bmin=/.test(extraAttrs);
  // A due date already in the past stays on the card, but the calendar
  // cannot be used to pick another past day. Keep that input out of the
  // parent form so the old value does not block save.
  const savedIsPast = !!(isoValue && isoValue < today);
  const minAttr = hasMin ? "" : `min="${today}"`;
  const formAttr = savedIsPast && !/\bform=/.test(extraAttrs) ? `form="due-date-unbound"` : "";
  return `
    <div style="position:relative;">
      <input id="${displayId}" type="text" readonly placeholder="mm-dd-yy"
             value="${formatDateMMDDYY(isoValue)}"
             ${isDisabled ? "disabled" : `onclick="Forms._openDatePicker('${id}')"`}
             style="cursor:${isDisabled ? "not-allowed" : "pointer"};" />
      <input id="${id}" type="date" value="${isoValue || ""}" ${minAttr} ${formAttr} ${extraAttrs}
             data-original="${isoValue || ""}"
             onchange="Forms._syncMMDDYYDisplay('${id}')"
             style="position:absolute; inset:0; opacity:0; pointer-events:none;" />
    </div>
  `;
}

const Forms = {
  open(title, subtitle, bodyHtml, submitLabel, submitFn) {
    let submitExpr = "";
    if (typeof submitFn === "string") {
      const fn = submitFn.trim();
      submitExpr = fn.includes("(") ? fn : fn + "()";
    } else if (typeof submitFn === "function") {
      Forms._submitFn = submitFn;
      submitExpr = "Forms._submitFn && Forms._submitFn()";
    }
    const html = `
      <div class="modal-header">
        <div>
          <h2 class="modal-title">${title}</h2>
          <div class="modal-subtitle">${subtitle}</div>
        </div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body">
        <form id="entityForm" onsubmit="event.preventDefault(); (async function(btn){
          if (!btn || btn.disabled) return;
          const origText = btn.innerHTML;
          btn.disabled = true;
          btn.textContent = 'Saving…';
          try {
            await (${submitExpr});
          } catch(err) {
            console.error('[Forms] submission error:', err);
            btn.disabled = false;
            btn.innerHTML = origText;
          } finally {
            if (btn && btn.disabled) {
              btn.disabled = false;
              btn.innerHTML = origText;
            }
          }
        })(document.getElementById('modalSubmitBtn'))">
          ${bodyHtml}
          <div style="display:flex; gap:8px; justify-content:flex-end; margin-top:18px; padding-top:14px; border-top:1px solid var(--color-border);">
            <button type="button" class="btn" onclick="closeModal()">Cancel</button>
            <button type="submit" id="modalSubmitBtn" class="btn btn-primary">${submitLabel}</button>
          </div>
        </form>
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
    document.getElementById("modalBackdrop").hidden = false;
  },

  val(id) {
    const el = document.getElementById(id);
    return el ? el.value : "";
  },

  // Opens the real native date picker on the hidden <input type="date">
  // that backs a mmddyyDateFieldHTML() widget. showPicker() is the modern
  // way to do this programmatically (Chrome/Edge); falls back to focusing
  // the input for browsers where showPicker() isn't available.
  _openDatePicker(id) {
    const el = document.getElementById(id);
    if (!el) return;
    if (typeof el.showPicker === "function") {
      try { el.showPicker(); return; } catch (e) { /* fall through to focus */ }
    }
    el.focus();
  },

  // Keeps a mmddyyDateFieldHTML() widget's visible MM-DD-YY text in sync
  // whenever the user picks a new date from the native calendar.
  _syncMMDDYYDisplay(id) {
    const el = document.getElementById(id);
    const display = document.getElementById(`${id}_display`);
    if (!el || !display) return;
    const original = el.getAttribute("data-original") || "";
    if (dueDateIsPast(el.value) && el.value !== original) {
      el.value = original;
      display.value = formatDateMMDDYY(original);
      showToast("Due date cannot be before today");
      return;
    }
    display.value = formatDateMMDDYY(el.value);
  },

  // ---------- New Design Card ----------
  newCard(presetStatus = null, boardId = null, opts) {
    Forms._pendingOrderImage = null;
    if (!opts || !opts.keepFiles) {
      Forms.clearPendingVoices();
      Forms.clearPendingFiles();
    }
    const targetBoardId = boardId || Kanban.currentBoardId || DATA.boards?.[0]?.id;
    const board = DATA.boards.find(b => b.id === targetBoardId);
    const firstCol = board && board.columns && board.columns.length ? board.columns[0].id : "new";
    presetStatus = presetStatus || firstCol;

    const isDesigner = (typeof AppState !== "undefined" && (AppState.role || "").toLowerCase() === "designer");
    const clientOpts = `<option value="">- Internal -</option>` + DATA.clients.map(c => `<option value="${c.id}">${clientLabel(c.id)}</option>`).join("");
    const designerOpts = DATA.users.filter(u => u.active !== false && (u.role === "designer" || u.roleId === "designer")).map(u => `<option value="${u.id}">${u.name}</option>`).join("");
    const boardOpts = DATA.boards.map(b => `<option value="${b.id}" ${b.id === targetBoardId ? "selected" : ""}>${b.icon} ${b.name}</option>`).join("");
    const statusSource = (typeof AppState !== "undefined" && (AppState.role || "").toLowerCase() === "designer" && typeof designerSelectableColumns === "function")
      ? designerSelectableColumns(board?.columns, presetStatus)
      : (board?.columns || []);
    const statusOpts = statusSource.map(col => `<option value="${col.id}" ${col.id === presetStatus ? "selected" : ""}>${col.name}</option>`).join("");
    Forms.open(
      "New Card",
      "Create a new card. Set board, list, and details.",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Photo</label>
            <div class="order-photo" id="f_oimage_drop"
              onclick="Forms._pickOrderPhoto()"
              ondragenter="Forms._orderPhotoDrag(event)"
              ondragover="Forms._orderPhotoDrag(event)"
              ondragleave="Forms._orderPhotoLeave(event)"
              ondrop="Forms._orderPhotoDrop(event)">
              <div id="f_oimage_preview" class="order-photo-preview"></div>
              <span id="f_oimage_hint" class="order-photo-hint">Drag a photo here, or choose a file</span>
              <span class="order-photo-btn">Choose file</span>
            </div>
            <input id="f_oimage" class="order-photo-input" type="file" accept="image/*" onchange="Forms._previewOrderImage(this)" />
          </div>
          <div class="form-field full">
            <label>Card Title *</label>
            <input id="f_title" placeholder="e.g. Bridal Necklace Set" required />
          </div>
          <div class="form-field">
            <label>Board</label>
            <select id="f_board" onchange="Forms.refreshStatusOpts()">${boardOpts}</select>
          </div>
          <div class="form-field">
            <label>List</label>
            <select id="f_status">${statusOpts}</select>
          </div>
          ${isDesigner ? "" : `<div class="form-field">
            <label>Client</label>
            <select id="f_client">${clientOpts}</select>
          </div>`}
          <div class="form-field">
            <label>Priority</label>
            <select id="f_priority">
              <option value="low">Low</option>
              <option value="medium" selected>Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <div class="form-field">
            <label>Category</label>
            <select id="f_category">
              <option value="Ring">Ring</option>
              <option value="Necklace">Necklace</option>
              <option value="Earring">Earring</option>
              <option value="Pendant">Pendant</option>
              <option value="Bracelet">Bracelet</option>
            </select>
          </div>
          <div class="form-field">
            <label>Metal Type</label>
            <select id="f_metal">
              ${metalOptions("14k")}
            </select>
          </div>
          <div class="form-field">
            <label>Diamond Type</label>
            <select id="f_diamond">
              ${diamondTypeOptions("Natural")}
            </select>
          </div>
          <div class="form-field">
            <label>Gemstone</label>
            <input id="f_gemstone" placeholder="e.g. Emerald" value="None" />
          </div>
          <div class="form-field">
            <label>Size</label>
            <input id="f_size" placeholder="e.g. US 6.5" />
          </div>
          <div class="form-field">
            <label>Length</label>
            <input id="f_length" placeholder="e.g. 18 inch" />
          </div>
          <div class="form-field">
            <label>Width</label>
            <input id="f_width" placeholder="e.g. 4mm" />
          </div>
          <div class="form-field">
            <label>Height</label>
            <input id="f_height" placeholder="e.g. 12mm" />
          </div>
          <div class="form-field">
            <label>Weight</label>
            <input id="f_cardweight" placeholder="e.g. 5.2g" />
          </div>
          ${isDesigner ? "" : `<div class="form-field">
            <label>Budget ($) *</label>
            <input id="f_budget" type="number" placeholder="150000" required />
          </div>`}
          <div class="form-field">
            <label>Estimated Hours</label>
            <input id="f_hours" type="number" placeholder="12" value="10" />
          </div>
          <div class="form-field">
            <label>Due Date *</label>
            <input id="f_due" type="date" min="${todayISODate()}" required />
          </div>
          ${isDesigner ? "" : `<div class="form-field">
            <label>Opportunity %</label>
            <input id="f_opp" type="number" placeholder="50" value="50" min="0" max="100" />
          </div>`}
          <div class="form-field full">
            <label>Assign to Designer (optional)</label>
            <select id="f_designer"><option value="">Unassigned</option>${designerOpts}</select>
          </div>
          <div class="form-field full">
            <label>Description</label>
            <textarea id="f_desc" rows="3" placeholder="Describe the design requirements..."></textarea>
          </div>
          <div class="form-field full">
            <label>Attachments</label>
            ${cardAttachBoxHTML()}
          </div>
          <div class="form-field full">
            <label>Voice instructions</label>
            ${voiceCaptureBoxHTML()}
          </div>
        </div>
      `,
      "Create Card",
      "Forms.submitCard"
    );
  },

  refreshStatusOpts() {
    const boardId = Forms.val("f_board");
    const board = getBoard(boardId);
    if (!board) return;
    const statusSource = (typeof AppState !== "undefined" && (AppState.role || "").toLowerCase() === "designer" && typeof designerSelectableColumns === "function")
      ? designerSelectableColumns(board.columns)
      : board.columns;
    document.getElementById("f_status").innerHTML = statusSource.map(s => `<option value="${s.id}">${s.name}</option>`).join("");
  },

  // Column names start with an emoji (🔄 Design Revision). The header should
  // show the list itself, without that icon sitting inside the title.
  _plainLabel(name) {
    return String(name || "")
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{20E3}]/gu, "")
      .replace(/\s+/g, " ")
      .trim();
  },

  // ---------- New card (client boards) ----------
  // A clear, customer-friendly card form for a client's own order board.
  // The heading is the list that was opened (Design Revision, Production, …),
  // so it does not stay stuck on "New Order" for every list.
  // Stores everything in card.orderDetails so the card detail view can
  // show it back nicely, and supports a reference image plus other files.
  newClientOrderCard(colId, boardId, opts) {
    Forms._pendingOrderImage = null; // holds { name, dataUrl } until submit
    Forms.clearPendingVoices();
    Forms.clearPendingFiles();
    const forOwner = !!(opts && opts.ownerOrder);
    const board = getBoard(boardId);
    const col = board?.columns?.find(c => c.id === colId);
    const listName = col ? Forms._plainLabel(col.name) : "";
    const clientPick = forOwner ? `
              <div class="form-field full">
                <label>Client *</label>
                <select id="f_oclient">
                  <option value="">Choose a client</option>
                  ${(DATA.clients || []).map(cl => `<option value="${esc(cl.id)}">${esc(cl.name || "Client")}${cl.code ? " (" + esc(cl.code) + ")" : ""}</option>`).join("")}
                </select>
              </div>` : "";

    Forms.open(
      esc(listName || "New card"),
      listName ? "Add a card" : "Tell us about the piece you'd like",
      `
        <div class="order-form">
          <section class="order-form-block">
            <h3>Reference photo</h3>
            <div class="order-photo" id="f_oimage_drop"
              onclick="Forms._pickOrderPhoto()"
              ondragenter="Forms._orderPhotoDrag(event)"
              ondragover="Forms._orderPhotoDrag(event)"
              ondragleave="Forms._orderPhotoLeave(event)"
              ondrop="Forms._orderPhotoDrop(event)">
              <div id="f_oimage_preview" class="order-photo-preview"></div>
              <span id="f_oimage_hint" class="order-photo-hint">Drag a photo here, or choose a file</span>
              <span class="order-photo-btn">Choose file</span>
            </div>
            <input id="f_oimage" class="order-photo-input" type="file" accept="image/*" onchange="Forms._previewOrderImage(this)" />
          </section>

          <section class="order-form-block">
            <h3>The piece</h3>
            <div class="form-grid">
              ${clientPick}
              <div class="form-field full">
                <label>Piece / order title *</label>
                <input id="f_otitle" placeholder="e.g. Solitaire Diamond Ring" required />
              </div>
              <div class="form-field full">
                <label>Order description *</label>
                <textarea id="f_odesc" rows="3" placeholder="Describe what you'd like made..." required></textarea>
              </div>
              <div class="form-field">
                <label>Sales person / affiliate</label>
                <input id="f_osales" placeholder="Name (if referred)" />
              </div>
              <div class="form-field">
                <label>Budget</label>
                <input id="f_oprice" type="number" min="0" placeholder="e.g. 150000" />
              </div>
              <div class="form-field">
                <label>Due date</label>
                ${mmddyyDateFieldHTML("f_oduedate")}
              </div>
            </div>
          </section>

          <section class="order-form-block">
            <h3>Metal and stones</h3>
            <div class="form-grid">
              <div class="form-field">
                <label>Metal type</label>
                <select id="f_ometal">
                  ${metalOptions("14k")}
                </select>
              </div>
              <div class="form-field">
                <label>Metal tone</label>
                <select id="f_otone">
                  <option>Yellow</option><option>White</option><option>Rose</option><option>Two-Tone</option>
                </select>
              </div>
              <div class="form-field">
                <label>Stone type</label>
                <select id="f_ostone">
                  ${stoneTypeOptions("")}
                </select>
              </div>
              <div class="form-field">
                <label>Stone clarity</label>
                <input id="f_oclarity" placeholder="e.g. VS1, SI2" />
              </div>
            </div>
          </section>

          <section class="order-form-block">
            <h3>Size</h3>
            <div class="form-grid">
              <div class="form-field">
                <label>Size</label>
                <input id="f_osize" placeholder="e.g. US 6.5" />
              </div>
              <div class="form-field">
                <label>Length</label>
                <input id="f_olength" placeholder="e.g. 18 inch" />
              </div>
              <div class="form-field">
                <label>Width</label>
                <input id="f_owidth" placeholder="e.g. 4mm" />
              </div>
              <div class="form-field">
                <label>Height</label>
                <input id="f_oheight" placeholder="e.g. 12mm" />
              </div>
              <div class="form-field">
                <label>Weight</label>
                <input id="f_oweight" placeholder="e.g. 5.2g" />
              </div>
              <div class="form-field">
                <label>Pendant type</label>
                <input id="f_opendtype" placeholder="e.g. Solitaire, Cluster" />
              </div>
              <div class="form-field">
                <label>Pendant height</label>
                <input id="f_opendheight" placeholder="e.g. 15mm" />
              </div>
              <div class="form-field">
                <label>Ring size</label>
                <input id="f_oringsize" placeholder="e.g. US 6.5" />
              </div>
              <div class="form-field">
                <label>Grill type</label>
                <input id="f_ogrill" placeholder="e.g. Open back, Closed back" />
              </div>
            </div>
          </section>

          <section class="order-form-block">
            <h3>Attachments</h3>
            ${cardAttachBoxHTML()}
          </section>

          <section class="order-form-block">
            <h3>Voice instructions</h3>
            ${voiceCaptureBoxHTML()}
          </section>
        </div>
      `,
      "Add Card",
      forOwner
        ? `Forms.submitOwnerOrderCard('${esc(colId)}')`
        : `Forms.submitClientOrderCard('${esc(colId)}','${esc(boardId)}')`
    );
  },

  async submitOwnerOrderCard(ownerColId) {
    const clientId = (Forms.val("f_oclient") || "").trim();
    if (!clientId) {
      showToast("Choose the client for this order");
      return;
    }
    const target = typeof BoardView !== "undefined" && BoardView._ownerOrderTarget
      ? await BoardView._ownerOrderTarget(clientId, ownerColId)
      : null;
    if (!target) {
      showToast("Could not place this order on the client's board");
      return;
    }
    return Forms.submitClientOrderCard(target.columnId, target.board.id);
  },

  // ---------- Voice instructions recorder (New Order modal) ----------
  _voiceChunks: [],
  _voiceBlob: null,
  _voiceBlobs: [],

  clearPendingVoices() {
    Forms._voiceBlobs = [];
    Forms._voiceBlob = null;
    Forms._voiceChunks = [];
    if (Forms._currentVoiceAudio) {
      Forms._currentVoiceAudio.pause();
      Forms._currentVoiceAudio = null;
    }
    Forms._renderPendingVoices();
  },

  takeVoiceBlobs() {
    const list = Array.isArray(Forms._voiceBlobs) && Forms._voiceBlobs.length
      ? Forms._voiceBlobs.slice()
      : (Forms._voiceBlob ? [Forms._voiceBlob] : []);
    Forms._voiceBlobs = [];
    Forms._voiceBlob = null;
    return list;
  },

  _rememberVoiceBlob(blob) {
    if (!blob || !blob.size) {
      showToast("Recording was empty. Try again.");
      return;
    }
    if (!Array.isArray(Forms._voiceBlobs)) Forms._voiceBlobs = [];
    Forms._voiceBlobs.push(blob);
    Forms._voiceBlob = blob;
    Forms._renderPendingVoices();
  },

  _renderPendingVoices() {
    const list = document.getElementById("pendingVoiceList");
    if (list) list.innerHTML = pendingVoicesListHTML();
    const count = (Forms._voiceBlobs || []).length;
    const status = document.getElementById("newOrderVoiceStatus");
    if (status && !(Forms._voiceRecorder && Forms._voiceRecorder.state === "recording")) {
      status.textContent = count ? count + " voice message" + (count === 1 ? "" : "s") : "No recording yet";
    }
    const btn = document.getElementById("newOrderMicBtn");
    if (btn && !(Forms._voiceRecorder && Forms._voiceRecorder.state === "recording")) {
      btn.textContent = count ? "Add voice" : "Record";
      btn.onclick = () => Forms.startVoiceCapture();
    }
  },

  async startVoiceCapture() {
    const btn = document.getElementById("newOrderMicBtn");
    const status = document.getElementById("newOrderVoiceStatus");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = preferredVoiceMime();
      Forms._voiceRecorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      Forms._voiceChunks = [];
      Forms._voiceRecorder.ondataavailable = e => { if (e.data && e.data.size) Forms._voiceChunks.push(e.data); };
      Forms._voiceRecorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const type = voiceBlobType(Forms._voiceRecorder);
        Forms._voiceRecorder = null;
        Forms._rememberVoiceBlob(new Blob(Forms._voiceChunks, { type }));
      };
      Forms._voiceRecorder.start();
      if (btn) {
        btn.textContent = "⏹ Stop";
        btn.onclick = () => Forms._voiceRecorder.stop();
      }
      if (status) status.textContent = "Recording…";
    } catch (e) {
      if (status) status.textContent = "✗ Mic access denied";
    }
  },

  _pickOrderPhoto() {
    document.getElementById("f_oimage")?.click();
  },

  _orderPhotoDrag(event) {
    event.preventDefault();
    event.stopPropagation();
    document.getElementById("f_oimage_drop")?.classList.add("is-dragover");
  },

  _orderPhotoLeave(event) {
    event.preventDefault();
    const box = document.getElementById("f_oimage_drop");
    if (!box) return;
    if (event.relatedTarget && box.contains(event.relatedTarget)) return;
    box.classList.remove("is-dragover");
  },

  _orderPhotoDrop(event) {
    event.preventDefault();
    event.stopPropagation();
    const box = document.getElementById("f_oimage_drop");
    if (box) box.classList.remove("is-dragover");
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    if (file.type && !file.type.startsWith("image/")) {
      showToast("Drop a photo");
      return;
    }
    const input = document.getElementById("f_oimage");
    try {
      const dt = new DataTransfer();
      dt.items.add(file);
      if (input) input.files = dt.files;
    } catch (e) { /* preview still uses the dropped file */ }
    Forms._previewOrderImage(input?.files?.length ? input : { files: [file] });
  },

  _previewOrderImage(input) {
    const file = input.files?.[0];
    const preview = document.getElementById("f_oimage_preview");
    const hint = document.getElementById("f_oimage_hint");
    if (!file) {
      if (Forms._previewObjectUrl) {
        URL.revokeObjectURL(Forms._previewObjectUrl);
        Forms._previewObjectUrl = null;
      }
      Forms._pendingOrderImage = null;
      if (preview) preview.innerHTML = "";
      if (hint) hint.textContent = "Drag a photo here, or choose a file";
      return;
    }
    if (Forms._previewObjectUrl) URL.revokeObjectURL(Forms._previewObjectUrl);
    const url = URL.createObjectURL(file);
    Forms._previewObjectUrl = url;
    const prepared = window.API?.files?.prepare ? API.files.prepare(file) : Promise.resolve(file);
    Forms._pendingOrderImage = { name: file.name, dataUrl: url, file, prepared };
    prepared.then(small => {
      if (Forms._pendingOrderImage?.prepared === prepared) Forms._pendingOrderImage.file = small;
    }).catch(() => {});
    if (preview) preview.innerHTML = `<img src="${url}" alt="" />`;
    if (hint) hint.textContent = file.name;
    const pending = Forms._pendingOrderImage;
    Forms._ensureVisiblePreview(preview?.querySelector("img"), file, prepared, (dataUrl) => {
      if (Forms._pendingOrderImage !== pending) return false;
      pending.dataUrl = dataUrl;
      return true;
    });
  },

  // Android WebView (the APK) often cannot draw blob: URLs for gallery photos,
  // so the app always swaps in a data URL; browsers only do so if the blob fails.
  _ensureVisiblePreview(img, file, prepared, accept) {
    if (!img || !file) return;
    let done = false;
    const swap = async () => {
      if (done) return;
      done = true;
      let source = file;
      try { source = (await prepared) || file; } catch (e) {}
      const dataUrl = await Forms._fileToDataUrl(source);
      if (!dataUrl || (accept && accept(dataUrl) === false)) return;
      img.src = dataUrl;
    };
    if (window.Capacitor?.isNativePlatform?.()) swap();
    else img.addEventListener("error", swap, { once: true });
  },

  async _fileToUpload(image) {
    if (!image?.file) return null;
    if (!image.prepared) return image.file;
    try { return await image.prepared; } catch (e) { return image.file; }
  },

  // Files chosen before the card exists. Uploaded once the card has an id.
  _pendingAttachments: [],

  pickCardFiles() {
    document.getElementById("f_cardfiles")?.click();
  },

  cardFilesDrag(event) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget?.classList.add("is-dragover");
  },

  cardFilesLeave(event) {
    event.preventDefault();
    const box = event.currentTarget;
    if (!box) return;
    if (event.relatedTarget && box.contains(event.relatedTarget)) return;
    box.classList.remove("is-dragover");
  },

  cardFilesDrop(event) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget?.classList.remove("is-dragover");
    Forms._queuePendingFiles(event.dataTransfer?.files);
  },

  addPendingFiles(input) {
    Forms._queuePendingFiles(input?.files);
    if (input) {
      try { input.value = ""; } catch (e) { /* some browsers lock the control */ }
    }
  },

  _queuePendingFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    if (!Array.isArray(Forms._pendingAttachments)) Forms._pendingAttachments = [];
    files.forEach(file => {
      const type = file.type.startsWith("image/") ? "image"
        : file.type === "application/pdf" ? "pdf"
        : file.type.startsWith("audio/") ? "voice" : "file";
      const sizeStr = file.size > 1048576
        ? (file.size / 1048576).toFixed(1) + " MB"
        : Math.round(file.size / 1024) + " KB";
      const previewUrl = type === "image" ? URL.createObjectURL(file) : "";
      const entry = { file, name: file.name, type, size: sizeStr, previewUrl };
      Forms._pendingAttachments.push(entry);
      if (type === "image" && window.Capacitor?.isNativePlatform?.()) {
        const prepared = window.API?.files?.prepare ? API.files.prepare(file) : Promise.resolve(file);
        prepared.catch(() => file).then(src => Forms._fileToDataUrl(src || file)).then(dataUrl => {
          if (!dataUrl || !Forms._pendingAttachments.includes(entry) || !entry.previewUrl) return;
          URL.revokeObjectURL(entry.previewUrl);
          entry.previewUrl = dataUrl;
          Forms._renderPendingFiles();
        });
      }
    });
    Forms._renderPendingFiles();
  },

  removePendingFile(index) {
    const list = Forms._pendingAttachments || [];
    const removed = list.splice(index, 1)[0];
    if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
    Forms._renderPendingFiles();
  },

  _renderPendingFiles() {
    const el = document.getElementById("f_cardfiles_list");
    if (el) el.innerHTML = pendingFilesListHTML();
  },

  clearPendingFiles() {
    (Forms._pendingAttachments || []).forEach(f => {
      if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
    });
    Forms._pendingAttachments = [];
    Forms._renderPendingFiles();
  },

  playPendingOrderVoice(index) {
    const list = Forms._voiceBlobs || [];
    const blob = Number.isInteger(index) ? list[index] : (list[list.length - 1] || Forms._voiceBlob);
    if (!blob) {
      showToast("No recording to play yet");
      return;
    }
    if (Forms._currentVoiceAudio) {
      Forms._currentVoiceAudio.pause();
      Forms._currentVoiceAudio = null;
      showToast("⏹ Stopped playback");
      return;
    }
    if (Forms._voicePreviewUrl) URL.revokeObjectURL(Forms._voicePreviewUrl);
    Forms._voicePreviewUrl = URL.createObjectURL(blob);
    Forms._currentVoiceAudio = playRecordedAudio(Forms._voicePreviewUrl);
    Forms._currentVoiceAudio.onended = () => { Forms._currentVoiceAudio = null; };
    Forms._currentVoiceAudio.play().then(() => showToast("▶ Playing recording")).catch(() => {
      Forms._currentVoiceAudio = null;
      showToast("Could not play recording");
    });
  },

  removePendingOrderVoice(index) {
    const list = Forms._voiceBlobs || [];
    if (Number.isInteger(index) && index >= 0 && index < list.length) list.splice(index, 1);
    else list.pop();
    Forms._voiceBlob = list[list.length - 1] || null;
    Forms._voiceChunks = [];
    if (Forms._currentVoiceAudio) {
      Forms._currentVoiceAudio.pause();
      Forms._currentVoiceAudio = null;
    }
    Forms._renderPendingVoices();
    showToast("✓ Recording removed");
  },

  playVoiceNote(cardId, index) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) { showToast("No card found"); return; }
    const notes = typeof cardVoiceList === "function" ? cardVoiceList(c) : [];
    const note = notes[Number.isInteger(index) ? index : 0] || notes[0];
    const voiceUrl = note?.url || note?.dataUrl || c.voiceNote || (c.attachments || []).find(a => a.type === "voice")?.dataUrl;
    if (!voiceUrl) { showToast("No voice note available"); return; }
    if (Forms._currentVoiceAudio) {
      Forms._currentVoiceAudio.pause();
      Forms._currentVoiceAudio = null;
      showToast("⏹ Stopped playback");
      return;
    }
    Forms._currentVoiceAudio = playRecordedAudio(voiceUrl);
    Forms._currentVoiceAudio.onended = () => { Forms._currentVoiceAudio = null; };
    const label = note?.name || "voice message";
    Forms._currentVoiceAudio.play().then(() => showToast("▶ Playing " + label)).catch(() => {
      Forms._currentVoiceAudio = null;
      showToast("Could not play voice note");
    });
  },

  _currentVoiceAudio: null,

  async submitClientOrderCard(colId, boardId) {
    const board = getBoard(boardId);
    if (!board) return;
    const description = Forms.val("f_odesc").trim();
    if (!description) { showToast("Order description is required"); return; }

    const orderDetails = {
      salesPerson:   Forms.val("f_osales"),
      metalType:     Forms.val("f_ometal"),
      metalTone:     Forms.val("f_otone"),
      stoneType:     Forms.val("f_ostone"),
      stoneClarity:  Forms.val("f_oclarity"),
      pendantType:   Forms.val("f_opendtype"),
      pendantHeight: Forms.val("f_opendheight"),
      size:          Forms.val("f_osize"),
      length:        Forms.val("f_olength"),
      width:         Forms.val("f_owidth"),
      height:        Forms.val("f_oheight"),
      weight:        Forms.val("f_oweight"),
      ringSize:      Forms.val("f_oringsize"),
      grillType:     Forms.val("f_ogrill"),
    };
    const price = parseFloat(Forms.val("f_oprice")) || 0;
    const dueDate = Forms.val("f_oduedate") || null;
    const customTitle = Forms.val("f_otitle").trim();
    const title = customTitle || (description.length > 60 ? description.slice(0, 57) + "…" : description);
    const image = Forms._pendingOrderImage;
    Forms._pendingOrderImage = null;

    if (window.__AURUM_LIVE__ && window.API && /^[0-9a-f-]{36}$/i.test(colId)) {
      try {
        const row = await API.cards.create({
          boardId: board.id, columnId: colId, title, description,
          priority: "medium", metal: orderDetails.metalType || "14k",
          icon: "💍", clientId: board.clientId, budget: price, dueDate,
          diamondType: orderDetails.stoneType || undefined,
          gemstone: orderDetails.stoneType || undefined,
          size: orderDetails.size || orderDetails.ringSize || orderDetails.length || undefined,
          length: orderDetails.length || undefined,
          width: orderDetails.width || undefined,
          height: orderDetails.height || undefined,
          weight: orderDetails.weight || undefined,
        });
        const local = (typeof mapApiCardToLocal === "function") ? mapApiCardToLocal(row) : row;
        local.orderDetails = orderDetails;
        local.diamondType = orderDetails.stoneType || local.diamondType;
        local.size = orderDetails.size || orderDetails.ringSize || orderDetails.length || local.size;
        local.length = orderDetails.length || local.length || "";
        local.width = orderDetails.width || local.width || "";
        local.height = orderDetails.height || local.height || "";
        local.weight = orderDetails.weight || local.weight || "";
        local.clientCode = clientById(board.clientId)?.code || null;
        local.approvalStatus = "pending"; // pending | approved | rejected
        DATA.cards.push(local);

        // ROOT-CAUSE FIX: API.cards.create() has no approval_status field -
        // the line above only ever set it in memory. Without this follow-up
        // save, a brand-new client design would come back from the backend
        // with approval_status still null after any refresh, silently
        // dropping it off the Owner/Sales "pending approval" dashboard even
        // though the card itself still exists. Same pattern as the
        // cover_file_id link-back below - create, then patch.
        if (window.API?.cards?.update && row.id) {
          try {
            await API.cards.update(row.id, { approval_status: "pending", _activity: "card_submitted" });
          } catch (e) {
            console.warn("[Forms] Could not persist initial approval_status", e);
          }
        }

        if (image?.file && window.API.files?.upload) {
          try {
            const ownerIdForUpload = row.id || row.code || row?.dbId || row?.code;
            local.coverImage = image.dataUrl; // instant local preview only, for this session
            const uploadFile = await Forms._fileToUpload(image);
            const uploadedImg = await API.files.upload({ file: uploadFile, ownerType: "card", ownerId: ownerIdForUpload, visibility: "private" });
            // Persist the reference so every OTHER session (Owner/Sales/Designer)
            // also sees the cover photo, not just the browser that submitted it.
            // NOTE: backend's PATCH /api/cards/:id schema expects "cover_file_id"
            // (snake_case, sent as-is) - not "imageFileId".
            await API.cards.update(row.id, { cover_file_id: uploadedImg.id });
            // ROOT-CAUSE FIX: this used to leave local.coverImage as the raw
            // base64 dataUrl forever, even after a real backend URL existed -
            // meaning any cache of it (persistClientCardMedia) would try to
            // write a multi-MB string to localStorage instead of a short URL,
            // the same bug already fixed in voice-order.js. Swap to the real
            // URL now that upload succeeded, then cache THAT.
            // coverFileId has to be kept too — Remove deletes that file, and
            // without the id it can only unlink the cover.
            local.coverImage = uploadedImg.url || local.coverImage;
            local.coverFileId = uploadedImg.id || null;
            if (typeof persistClientCardMedia === "function") persistClientCardMedia(local);
          } catch (imgErr) {
            showToast("✓ Order created - image upload failed: " + imgErr.message);
          }
        }
        if (window.API.files?.upload) {
          const voiceBlobs = Forms.takeVoiceBlobs();
          if (voiceBlobs.length) {
            try {
              const failedVoices = await Forms._applyVoices(local, voiceBlobs);
              if (failedVoices) showToast(`✓ Order created - ${failedVoices} voice message${failedVoices === 1 ? "" : "s"} could not be saved`);
            } catch (voiceErr) {
              showToast("✓ Order created - voice note upload failed: " + voiceErr.message);
            }
          }
        }
        const pendingFiles = Forms._pendingAttachments || [];
        const fileCount = pendingFiles.length;
        const failedFiles = await Forms._applyAttachments(local, pendingFiles);
        Forms.clearPendingFiles();
        if (typeof notifyRoles === "function") {
          notifyRoles(["owner", "sales"], {
            type: "design_request",
            level: "info",
            cardId: local.id,
            clientId: board.clientId,
            text: `New order "${local.title}" (${local.id}) submitted by client - awaiting review`,
          });
        }
        closeModal();
        const fileNote = fileCount
          ? (failedFiles ? ` ${fileCount - failedFiles} of ${fileCount} files attached.` : ` ${fileCount} file${fileCount === 1 ? "" : "s"} attached.`)
          : "";
        showToast(`✓ Order added.${fileNote}`);
        if (typeof AppState !== "undefined" && AppState.refresh) AppState.refresh();
      } catch (e) {
        showToast("✗ Could not create order: " + e.message);
      }
      return;
    }

    // Local fallback - keeps the image inline as a data URL for preview.
    const voiceBlobs = Forms.takeVoiceBlobs();
    const voiceNotes = voiceBlobs.map((blob, i) => ({
      name: "Voice " + (i + 1),
      url: URL.createObjectURL(blob),
      fileId: null,
    }));
    const prefix = (board.name || "ORD").split(/[\s-]/)[0].slice(0, 3).toUpperCase();
    const card = {
      id: prefix + "-" + (500 + DATA.cards.length),
      boardId: board.id, title, clientId: board.clientId || null, clientName: "Client",
      status: colId, priority: "medium", metal: orderDetails.metalType || "14k", icon: "💍",
      labels: [], assignees: [], opportunity: 0, budget: price, dueDate,
      createdAt: new Date().toISOString().slice(0, 10), description, diamondType: orderDetails.stoneType || "-",
      gemstone: orderDetails.stoneType || "-", size: orderDetails.size || orderDetails.ringSize || orderDetails.length || "-",
      length: orderDetails.length || "", width: orderDetails.width || "", height: orderDetails.height || "", weight: orderDetails.weight || "",
      estimateHrs: 0, comments: [], attachments: [],
      coverImage: image?.dataUrl || null, // show the submitted photo as the card's cover only - not also listed in Attachments
      checklists: [], watchers: [], archived: false, orderDetails,
      clientCode: clientById(board.clientId)?.code || null,
      approvalStatus: "pending", // pending | approved | rejected
      voiceNotes,
      voiceNote: voiceNotes[0]?.url || null,
      activity: [{ time: "just now", text: "Order submitted by client" }],
      position: typeof topPositionForColumn === "function" ? topPositionForColumn(board.id, colId) : 0,
    };
    DATA.cards.push(card);
    const pendingFiles = (Forms._pendingAttachments || []).slice();
    await Forms._applyAttachments(card, pendingFiles);
    Forms.clearPendingFiles();
    if (typeof notifyRoles === "function") {
      notifyRoles(["owner", "sales"], {
        type: "design_request",
        level: "info",
        cardId: card.id,
        clientId: card.clientId,
        text: `New order "${card.title}" (${card.id}) submitted by client - awaiting review`,
      });
    }
    closeModal();
    showToast(pendingFiles.length ? `✓ Order added. ${pendingFiles.length} file${pendingFiles.length === 1 ? "" : "s"} attached.` : `✓ Order added`);
    if (typeof AppState !== "undefined" && AppState.refresh) AppState.refresh();
  },

  // ── Edit a rejected client order (only the description - the field that
  //    caused the rejection), then send it back for review. Everything else
  //    stays exactly as originally submitted. ──
  // Maps each editable field to keywords that, if found in the rejection
  // reason text, mean Owner/Sales asked the client to change THAT field.
  // Only matched fields stay editable - everything else is locked as-is.
  _rejectionFieldKeywords: {
    f_odesc:       ["description", "design", "detail"],
    f_osales:      ["sales person", "affiliate", "referred"],
    f_oprice:      ["price", "cost", "budget", "amount"],
    f_ometal:      ["metal type", "metal"],
    f_otone:       ["metal tone", "tone", "colour", "color"],
    f_ostone:      ["stone type", "stone", "diamond", "ruby", "emerald", "gem", "cz", "moissanite", "cvd"],
    f_oclarity:    ["clarity"],
    f_opendtype:   ["pendant type", "pendant"],
    f_opendheight: ["pendant height"],
    f_osize:       ["size"],
    f_olength:     ["length"],
    f_owidth:      ["width"],
    f_oheight:     ["height"],
    f_oweight:     ["weight"],
    f_oringsize:   ["ring size", "size"],
    f_ogrill:      ["grill"],
    f_oduedate:    ["due date", "deadline", "delivery date"],
    f_oimage:      ["photo", "image", "picture", "reference"],
    f_ovoice:      ["voice", "audio", "recording"],
  },

  _isFieldEditable(fieldId, reason) {
    const r = (reason || "").toLowerCase();
    if (!r.trim()) return true; // no reason text given - allow editing everything
    const keywords = Forms._rejectionFieldKeywords[fieldId] || [];
    return keywords.some(k => r.includes(k));
  },

  editAndResubmitOrder(cardId) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    Forms._pendingOrderImage = null;
    Forms.clearPendingVoices();
    const od = c.orderDetails || {};
    const reason = c.rejectionReason || "";
    const canEdit = fid => Forms._isFieldEditable(fid, reason);
    const dis = fid => canEdit(fid) ? "" : "disabled";
    const lockNote = fid => canEdit(fid) ? "" : ` <span style="font-size:10.5px;color:var(--color-text-muted);font-weight:400;">(not requested)</span>`;
    Forms.open(
      "Edit &amp; Resubmit Order",
      `${esc(c.title || c.id)} - ${esc(c.id)}`,
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>❌ Reason for Rejection</label>
            <div style="background:var(--color-danger-soft, #fdecea);color:var(--color-danger);padding:10px 12px;border-radius:8px;font-size:13px;">
              ${esc(c.rejectionReason || "No reason was provided.")}
            </div>
            <div style="font-size:11.5px;color:var(--color-text-muted);margin-top:6px;">Only the field(s) mentioned above are editable below. Everything else stays as you originally submitted it.</div>
          </div>
          <div class="form-field full">
            <label>✅ Order Description *${lockNote("f_odesc")}</label>
            <textarea id="f_odesc" rows="3" required ${dis("f_odesc")}>${esc(c.description || "")}</textarea>
          </div>
          <div class="form-field">
            <label>✅ Sales Person / Affiliate${lockNote("f_osales")}</label>
            <input id="f_osales" value="${esc(od.salesPerson || "")}" placeholder="Name (if referred)" ${dis("f_osales")} />
          </div>
          <div class="form-field">
            <label>✅ Budget${lockNote("f_oprice")}</label>
            <input id="f_oprice" type="number" min="0" value="${esc(c.budget || "")}" placeholder="e.g. 150000" ${dis("f_oprice")} />
          </div>
          <div class="form-field">
            <label>✅ Metal Type${lockNote("f_ometal")}</label>
            <select id="f_ometal" ${dis("f_ometal")}>
              ${metalOptions(od.metalType || "14k")}
            </select>
          </div>
          <div class="form-field">
            <label>✅ Metal Tone${lockNote("f_otone")}</label>
            <select id="f_otone" ${dis("f_otone")}>
              ${["Yellow","White","Rose","Two-Tone"].map(o => `<option ${od.metalTone === o ? "selected" : ""}>${o}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label>✅ Stone Type${lockNote("f_ostone")}</label>
            <select id="f_ostone" ${dis("f_ostone")}>
              ${stoneTypeOptions(od.stoneType || "")}
            </select>
          </div>
          <div class="form-field">
            <label>✅ Stone Clarity${lockNote("f_oclarity")}</label>
            <input id="f_oclarity" value="${esc(od.stoneClarity || "")}" placeholder="e.g. VS1, SI2" ${dis("f_oclarity")} />
          </div>
          <div class="form-field">
            <label>✅ Size${lockNote("f_osize")}</label>
            <input id="f_osize" value="${esc(od.size || "")}" placeholder="e.g. US 6.5" ${dis("f_osize")} />
          </div>
          <div class="form-field">
            <label>✅ Length${lockNote("f_olength")}</label>
            <input id="f_olength" value="${esc(od.length || "")}" placeholder="e.g. 18 inch" ${dis("f_olength")} />
          </div>
          <div class="form-field">
            <label>✅ Width${lockNote("f_owidth")}</label>
            <input id="f_owidth" value="${esc(od.width || "")}" placeholder="e.g. 4mm" ${dis("f_owidth")} />
          </div>
          <div class="form-field">
            <label>✅ Height${lockNote("f_oheight")}</label>
            <input id="f_oheight" value="${esc(od.height || "")}" placeholder="e.g. 12mm" ${dis("f_oheight")} />
          </div>
          <div class="form-field">
            <label>✅ Weight${lockNote("f_oweight")}</label>
            <input id="f_oweight" value="${esc(od.weight || "")}" placeholder="e.g. 5.2g" ${dis("f_oweight")} />
          </div>
          <div class="form-field">
            <label>✅ Pendant Type${lockNote("f_opendtype")}</label>
            <input id="f_opendtype" value="${esc(od.pendantType || "")}" placeholder="e.g. Solitaire, Cluster" ${dis("f_opendtype")} />
          </div>
          <div class="form-field">
            <label>✅ Pendant Height${lockNote("f_opendheight")}</label>
            <input id="f_opendheight" value="${esc(od.pendantHeight || "")}" placeholder="e.g. 15mm" ${dis("f_opendheight")} />
          </div>
          <div class="form-field">
            <label>✅ Ring Size${lockNote("f_oringsize")}</label>
            <input id="f_oringsize" value="${esc(od.ringSize || "")}" placeholder="e.g. US 6.5" ${dis("f_oringsize")} />
          </div>
          <div class="form-field">
            <label>✅ Grill Type${lockNote("f_ogrill")}</label>
            <input id="f_ogrill" value="${esc(od.grillType || "")}" placeholder="e.g. Open back, Closed back" ${dis("f_ogrill")} />
          </div>
          <div class="form-field">
            <label>✅ Due Date${lockNote("f_oduedate")}</label>
            ${mmddyyDateFieldHTML("f_oduedate", c.dueDate || "", dis("f_oduedate"))}
          </div>
          <div class="form-field full">
            <label>Reference Image${lockNote("f_oimage")}</label>
            <div id="f_oimage_preview" style="margin-bottom:8px;">
              ${(c.attachments || []).find(a => a.type === "image")
                ? `<img src="${(c.attachments.find(a => a.type === "image")).dataUrl}" style="max-height:100px;border-radius:8px;" />`
                : ""}
            </div>
            ${canEdit("f_oimage")
              ? `<input id="f_oimage" type="file" accept="image/*" onchange="Forms._previewOrderImage(this)" />`
              : `<div style="font-size:12px;color:var(--color-text-muted);">Not requested - keeping existing image</div>`}
          </div>
          <div class="form-field full">
            <label>🎙️ Voice Instructions${lockNote("f_ovoice")}</label>
            ${canEdit("f_ovoice") ? `
              <div id="voiceRecorderBox" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <button type="button" class="btn" id="newOrderMicBtn" onclick="Forms.startVoiceCapture()">🎤 Add voice</button>
                <span id="newOrderVoiceStatus" style="font-size:12px;color:var(--color-text-muted);">Record to add another</span>
              </div>
              <div id="pendingVoiceList" class="card-attach-list"></div>
              ${existingVoiceNotesHTML(c)}
            ` : `
              ${existingVoiceNotesHTML(c)}
            `}
          </div>
        </div>
      `,
      "Resubmit for Review",
      `Forms.submitResubmitOrder('${esc(cardId)}')`
    );
  },

  submitResubmitOrder(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    const description = Forms.val("f_odesc").trim();
    if (!description) { showToast("Order description is required"); return; }
    const title = description.length > 60 ? description.slice(0, 57) + "…" : description;

    const orderDetails = {
      salesPerson:   Forms.val("f_osales"),
      metalType:     Forms.val("f_ometal"),
      metalTone:     Forms.val("f_otone"),
      stoneType:     Forms.val("f_ostone"),
      stoneClarity:  Forms.val("f_oclarity"),
      pendantType:   Forms.val("f_opendtype"),
      pendantHeight: Forms.val("f_opendheight"),
      size:          Forms.val("f_osize"),
      length:        Forms.val("f_olength"),
      width:         Forms.val("f_owidth"),
      height:        Forms.val("f_oheight"),
      weight:        Forms.val("f_oweight"),
      ringSize:      Forms.val("f_oringsize"),
      grillType:     Forms.val("f_ogrill"),
    };
    const price = parseFloat(Forms.val("f_oprice")) || 0;
    const dueDate = Forms.val("f_oduedate") || null;
    const image = Forms._pendingOrderImage;
    Forms._pendingOrderImage = null;
    const voiceBlobs = Forms.takeVoiceBlobs();

    c.description = description;
    c.title = title;
    c.orderDetails = orderDetails;
    c.diamondType = orderDetails.stoneType || c.diamondType;
    c.size = orderDetails.size || orderDetails.ringSize || orderDetails.length || c.size;
    c.length = orderDetails.length || "";
    c.width = orderDetails.width || "";
    c.height = orderDetails.height || "";
    c.weight = orderDetails.weight || "";
    c.budget = price;
    c.dueDate = dueDate;
    c.rejectionReason = null;
    c.resubmitted = true; // lets Owner/Sales see this isn't a first-time request
    c.approvalStatus = "pending";
    c.activity = c.activity || [];
    const who = (typeof Session !== "undefined" && Session.display) ? Session.display().name : "Client";
    c.activity.unshift({ time: "just now", text: `Edited and resubmitted by ${who} for review` });

    const previousCoverId = c.coverFileId || null;
    const previousCoverUrl = c.coverImage || null;
    if (image?.dataUrl) {
      c.coverImage = image.dataUrl; // replace the old design photo with the new one
    }

    if (window.__AURUM_LIVE__ && window.API && c.dbId) {
      // ROOT-CAUSE FIX: resetting approvalStatus to "pending" above only ever
      // changed the in-memory object - approval_status is now a real column
      // (migration 0002), so a resubmitted design needs this sent to the
      // backend too, or it silently reverts to "rejected" after a refresh.
      API.cards.update(c.dbId, {
        title, description, budget: price, dueDate,
        diamond_type: orderDetails.stoneType || "",
        size: orderDetails.size || orderDetails.ringSize || orderDetails.length || "",
        length: orderDetails.length || "",
        width: orderDetails.width || "",
        height: orderDetails.height || "",
        weight: orderDetails.weight || "",
        approval_status: "pending", rejection_reason: null,
        _activity: "card_resubmitted",
      }).catch(e => showToast("Saved locally (" + e.message + ")"));
      if (image?.file && window.API.files?.upload) {
        Forms._fileToUpload(image).then(uploadFile => API.files.upload({ file: uploadFile, ownerType: "card", ownerId: c.dbId, visibility: "private" }))
          .then(async uploadedImg => {
            if (!uploadedImg?.id) return;
            await API.cards.update(c.dbId, { cover_file_id: uploadedImg.id });
            // Same as Change cover: the previous photo is no longer the
            // cover, so it would reappear under Attachments unless deleted.
            if (previousCoverId && previousCoverId !== uploadedImg.id) {
              const gone = (typeof BoardView !== "undefined" && BoardView._deleteStoredFile)
                ? await BoardView._deleteStoredFile(previousCoverId)
                : true;
              if (!gone) {
                try { await API.cards.update(c.dbId, { cover_file_id: previousCoverId }); } catch (err) {}
                try { await API.files.delete(uploadedImg.id); } catch (err) {}
                c.coverImage = previousCoverUrl;
                c.coverFileId = previousCoverId;
                if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
                return;
              }
              if (typeof BoardView !== "undefined" && BoardView._retargetCover) {
                BoardView._retargetCover(previousCoverId, previousCoverUrl, uploadedImg.url, uploadedImg.id);
              }
            }
            c.coverImage = uploadedImg.url || c.coverImage;
            c.coverFileId = uploadedImg.id;
            if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
          })
          .catch(e => showToast("Image upload failed: " + e.message));
      }
    }
    if (voiceBlobs.length) {
      Forms._applyVoices(c, voiceBlobs).catch(e => showToast("Voice note upload failed: " + e.message));
    }

    if (typeof _persistClientOrderDecisionForCard === "function") _persistClientOrderDecisionForCard(c);
    else if (typeof persistClientOrderDecision === "function") persistClientOrderDecision(c.id);

    if (typeof notifyRoles === "function") {
      notifyRoles(["owner", "sales"], {
        type: "design_request",
        level: "info",
        cardId: c.id,
        clientId: c.clientId,
        text: `${who} edited and resubmitted design request "${c.title}" (${c.id}) - awaiting review`,
      });
    }

    closeModal();
    showToast(`✓ ${cardId} resubmitted for review`);
    AppState.refresh();
  },

  // Returns how many files could not be stored on the server. Those still
  // stay on the card in this browser so the user does not lose them.
  async _applyAttachments(localCard, pending) {
    const list = Array.isArray(pending) ? pending : [];
    if (!list.length || !localCard) return 0;
    localCard.attachments = Array.isArray(localCard.attachments) ? localCard.attachments : [];
    const live = !!(window.__AURUM_LIVE__ && window.API?.files?.upload && localCard.dbId);
    let failed = 0;
    for (const entry of list) {
      const file = entry?.file;
      if (!file) continue;
      const item = {
        name: entry.name || file.name || "attachment",
        type: entry.type || "file",
        size: entry.size || "",
      };
      if (live) {
        try {
          const uploaded = await API.files.upload({
            file,
            ownerType: "card",
            ownerId: localCard.dbId,
            visibility: "private",
          });
          item.url = uploaded.url;
          item.fileId = uploaded.id;
          if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
          entry.previewUrl = "";
          localCard.attachments.push(item);
          continue;
        } catch (e) {
          console.warn("[attachments] upload failed, keeping a local copy", e);
          failed++;
        }
      }
      if (item.type === "image" && entry.previewUrl) {
        item.url = entry.previewUrl;
        entry.previewUrl = "";
      } else {
        item.dataUrl = await new Promise(resolve => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => resolve("");
          reader.readAsDataURL(file);
        });
        if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
        entry.previewUrl = "";
      }
      localCard.attachments.push(item);
    }
    if (typeof persistClientCardMedia === "function") persistClientCardMedia(localCard);
    return failed;
  },

  // Saves the photo chosen on New Card as that card's cover. Same path the
  // client order form uses, so Owner, Sales, and the rest can attach one too.
  async _applyCover(localCard, image) {
    if (!image || !localCard) return;
    localCard.coverImage = image.dataUrl || localCard.coverImage || null;
    if (!image.file || !window.__AURUM_LIVE__ || !window.API?.files?.upload || !localCard.dbId) return;
    const uploadedImg = await API.files.upload({
      file: await Forms._fileToUpload(image),
      ownerType: "card",
      ownerId: localCard.dbId,
      visibility: "private",
    });
    await API.cards.update(localCard.dbId, { cover_file_id: uploadedImg.id });
    localCard.coverImage = uploadedImg.url || localCard.coverImage;
    localCard.coverFileId = uploadedImg.id || null;
    if (typeof persistClientCardMedia === "function") persistClientCardMedia(localCard);
  },

  // Adds one voice message. Earlier messages on the card stay.
  async _applyVoice(localCard, voiceBlob) {
    if (!voiceBlob || !localCard) return;
    const notes = (typeof cardVoiceList === "function" ? cardVoiceList(localCard) : []).slice();
    const entry = {
      name: "Voice " + (notes.length + 1),
      url: URL.createObjectURL(voiceBlob),
      fileId: null,
    };
    notes.push(entry);
    localCard.voiceNotes = notes;
    if (typeof syncCardVoiceFields === "function") syncCardVoiceFields(localCard);
    else localCard.voiceNote = notes[0]?.url || entry.url;
    if (!window.__AURUM_LIVE__ || !window.API?.files?.upload || !localCard.dbId) return;
    const voiceFile = voiceNoteFile(voiceBlob, localCard.dbId);
    const uploaded = await API.files.upload({
      file: voiceFile,
      ownerType: "card",
      ownerId: localCard.dbId,
      visibility: "private",
    });
    const voiceUrl = uploaded.url || (await API.files.getUrl(uploaded.id)).url;
    entry.url = voiceUrl;
    entry.fileId = uploaded.id || null;
    entry.name = voiceFile.name || entry.name;
    localCard.voiceFileId = uploaded.id || localCard.voiceFileId;
    if (typeof syncCardVoiceFields === "function") syncCardVoiceFields(localCard);
    await API.cards.update(localCard.dbId, { voiceNoteFileId: uploaded.id });
    if (typeof VoiceOrder !== "undefined" && VoiceOrder._persistVoiceNoteLocally) {
      VoiceOrder._persistVoiceNoteLocally(localCard.id, voiceUrl);
    } else if (typeof persistClientCardMedia === "function") {
      persistClientCardMedia(localCard);
    }
  },

  // Returns how many of the recordings could not be stored.
  async _applyVoices(localCard, blobs) {
    const list = (blobs || []).filter(Boolean);
    let failed = 0;
    for (const blob of list) {
      try {
        await Forms._applyVoice(localCard, blob);
      } catch (e) {
        console.warn("[voice] upload failed", e);
        failed++;
      }
    }
    return failed;
  },

  // All Orders and Designer Board are views. The database only stores a
  // card on a real client board, so point the save there first.
  async _saveTarget(board, columnId, clientId) {
    const uuid = (s) => typeof isUuid === "function" && isUuid(s);
    if (board && uuid(board.id) && uuid(columnId)) return { board, columnId };
    if (!clientId || !uuid(clientId)) {
      throw new Error("Choose a client. This board saves the order on that client's board.");
    }
    const onOwner = typeof isOwnerOrdersBoard === "function" && isOwnerOrdersBoard(board);
    if (onOwner && typeof BoardView !== "undefined" && BoardView._ownerOrderTarget) {
      const target = await BoardView._ownerOrderTarget(clientId, columnId);
      if (!target || !uuid(target.board && target.board.id) || !uuid(target.columnId)) {
        throw new Error("Could not place this order on the client's board");
      }
      return { board: target.board, columnId: target.columnId };
    }
    let home = typeof BoardView !== "undefined" && BoardView._clientOrderBoard
      ? BoardView._clientOrderBoard(clientId) : null;
    if (!home && typeof BoardView !== "undefined" && BoardView._createClientOrderBoard) {
      home = await BoardView._createClientOrderBoard(clientId);
    }
    if (!home || !uuid(home.id)) throw new Error("Could not place this order on the client's board");
    let match = typeof findMatchingBoardColumn === "function"
      ? findMatchingBoardColumn(board, home, columnId) : null;
    let homeColId = match && match.id;
    if (!uuid(homeColId) && window.API?.boards?.columns?.add) {
      const sourceCol = (board && board.columns || []).find(c => c.id === columnId);
      const name = sourceCol?.name || "New Design Request";
      const row = await API.boards.columns.add(home.id, { name, color: sourceCol?.color || "#6b7280" });
      const created = { id: row.id, name: row.name || name, color: row.color || sourceCol?.color, wipLimit: null };
      home.columns = home.columns || [];
      home.columns.push(created);
      homeColId = created.id;
    }
    if (!uuid(homeColId)) throw new Error("Could not place this order on the client's board");
    return { board: home, columnId: homeColId };
  },

  async submitCard() {
    const icons = { Ring: "💍", Necklace: "📿", Earring: "👂", Pendant: "📍", Bracelet: "💎" };
    const cat = Forms.val("f_category");
    const clientId = Forms.val("f_client") || null;
    const client = clientById(clientId);
    const designer = Forms.val("f_designer") || null;
    const boardId = Forms.val("f_board");
    const board = getBoard(boardId);

    const title = (Forms.val("f_title") || "").trim();
    if (!title) {
      showToast("Card title is required");
      return;
    }

    const common = {
      title,
      priority:     Forms.val("f_priority"),
      metal:        Forms.val("f_metal"),
      icon:         icons[cat] || "💎",
      labels:       cat ? [cat] : [],
      opportunity:  parseInt(Forms.val("f_opp")) || 0,
      budget:       parseFloat(Forms.val("f_budget")) || 0,
      dueDate:      Forms.val("f_due") || null,
      description:  Forms.val("f_desc"),
      diamondType:  Forms.val("f_diamond"),
      gemstone:     Forms.val("f_gemstone") || "None",
      size:         Forms.val("f_size") || "Standard",
      length:       Forms.val("f_length") || "",
      width:        Forms.val("f_width") || "",
      height:       Forms.val("f_height") || "",
      weight:       Forms.val("f_cardweight") || "",
      estimateHrs:  parseFloat(Forms.val("f_hours")) || 0,
    };

    if (window.__AURUM_LIVE__ && window.API) {
      const pickedDesigner = !!(board && (board.name === "Designer Board" || board.id === "b6"));
      let saveBoardId = boardId;
      let saveColumnId = Forms.val("f_status");
      try {
        const target = await Forms._saveTarget(board, saveColumnId, clientId);
        saveBoardId = target.board.id;
        saveColumnId = target.columnId;
      } catch (e) {
        showToast(e.message || "Could not place this order on the client's board");
        return;
      }
      try {
        const row = await API.cards.create({
          boardId:         saveBoardId,
          columnId:        saveColumnId,
          title:           common.title,
          description:     common.description,
          clientId:        clientId,
          priority:        common.priority,
          metal:           common.metal,
          icon:            common.icon,
          labels:          common.labels,
          budget:          common.budget,
          dueDate:         common.dueDate,
          estimateHours:   common.estimateHrs,
          diamondType:     common.diamondType,
          gemstone:        common.gemstone,
          size:            common.size,
          length:          common.length,
          width:           common.width,
          height:          common.height,
          weight:          common.weight,
          opportunityPct:  common.opportunity,
          assignees:       designer ? [designer] : [],
        });
        const localCard = mapApiCardToLocal(row);
        localCard.assignees = designer ? [designer] : [];
        localCard.watchers = designer ? [designer] : [];
        const image = Forms._pendingOrderImage;
        const voiceBlobs = Forms.takeVoiceBlobs();
        let extraNote = "";
        if (image) {
          try {
            await Forms._applyCover(localCard, image);
          } catch (imgErr) {
            extraNote += " Photo could not be saved.";
          }
        }
        if (voiceBlobs.length) {
          try {
            const failedVoices = await Forms._applyVoices(localCard, voiceBlobs);
            if (failedVoices) extraNote += " Some voice messages could not be saved.";
          } catch (voiceErr) {
            extraNote += " Voice note could not be saved.";
          }
        }
        const pendingFiles = Forms._pendingAttachments || [];
        if (pendingFiles.length) {
          const failedFiles = await Forms._applyAttachments(localCard, pendingFiles);
          extraNote += failedFiles
            ? " Some files could not be saved."
            : ` ${pendingFiles.length} file${pendingFiles.length === 1 ? "" : "s"} attached.`;
          Forms.clearPendingFiles();
        }
        const destCol = (typeof getBoard === "function" ? getBoard(saveBoardId) : null)?.columns?.find(c => c.id === saveColumnId);
        const needsApproval = !pickedDesigner && typeof columnIsNewDesignRequest === "function" && columnIsNewDesignRequest(destCol?.name);
        if (needsApproval || String((typeof Session !== "undefined" && Session.role && Session.role()) || "").toLowerCase() === "client") {
          localCard.approvalStatus = "pending";
          if (window.API?.cards?.update && row.id) {
            try {
              await API.cards.update(row.id, { approval_status: "pending", _activity: "card_submitted" });
            } catch (e) {
              console.warn("[Forms] Could not persist initial approval_status", e);
            }
          }
        }
        DATA.cards.push(localCard);
        if (pickedDesigner && typeof ensureDesignerBoardCard === "function") {
          try {
            ensureDesignerBoardCard(localCard, {
              approverName: (typeof Session !== "undefined" && Session.display) ? Session.display().name : "Owner",
              activityText: "Added from the Designer Board",
            });
          } catch (mirrorErr) {
            console.warn("[Forms] Designer Board link failed", mirrorErr);
          }
        }
        Forms._pendingOrderImage = null;
        closeModal();
        showToast(`✓ ${row.code || "Card"} created & saved${extraNote}`);
        AppState.refresh();
      } catch (e) {
        showToast("✗ Could not save: " + e.message);
        if (e.status === 401 && window.Auth?.recoverOrLogin) Auth.recoverOrLogin();
      }
      return;
    }

    const image = Forms._pendingOrderImage;
    const voiceBlobs = Forms.takeVoiceBlobs();
    const voiceNotes = voiceBlobs.map((blob, i) => ({
      name: "Voice " + (i + 1),
      url: URL.createObjectURL(blob),
      fileId: null,
    }));
    const pendingFiles = (Forms._pendingAttachments || []).slice();
    Forms._pendingOrderImage = null;

    const prefix = (board?.name || "CARD").split(/[\s-]/)[0].slice(0, 3).toUpperCase();
    const nextId = prefix + "-" + (500 + DATA.cards.length);
    const created = {
      id: nextId, boardId, clientId, clientName: client?.name || "Internal",
      status: Forms.val("f_status"), assignees: designer ? [designer] : [],
      watchers: designer ? [designer] : [], createdAt: "2026-06-10",
      comments: [], attachments: [], checklists: [], archived: false,
      activity: [{ time: "just now", text: "Card created" }],
      position: typeof topPositionForColumn === "function" ? topPositionForColumn(boardId, Forms.val("f_status")) : 0,
      coverImage: image?.dataUrl || null,
      voiceNotes,
      voiceNote: voiceNotes[0]?.url || null,
      approvalStatus: (typeof columnIsNewDesignRequest === "function" && columnIsNewDesignRequest((board?.columns || []).find(c => c.id === Forms.val("f_status"))?.name)) ? "pending" : null,
      ...common,
    };
    await Forms._applyAttachments(created, pendingFiles);
    Forms.clearPendingFiles();
    DATA.cards.push(created);
    closeModal();
    showToast(pendingFiles.length ? `✓ ${nextId} created. ${pendingFiles.length} file${pendingFiles.length === 1 ? "" : "s"} attached.` : `✓ ${nextId} created`);
    AppState.refresh();
  },

  // ---------- New Board ----------
  newBoard(templateName = null, opts = {}) {
    // Remember which client (if any) this board should be created for,
    // so submitBoard() can tag the board with clientId once the user submits.
    const clientId = opts.clientId || null;
    Forms._pendingBoardClientId = clientId;

    const template = templateName ? COLUMN_TEMPLATES[templateName] : null;
    const bgOpts = Object.keys(BOARD_BACKGROUNDS).map(b => `<option value="${b}">${b}</option>`).join("");
    const tmplOpts = `<option value="">Blank board</option>` + Object.keys(COLUMN_TEMPLATES).map(t => `<option value="${t}" ${t === templateName ? "selected" : ""}>${t}</option>`).join("");

    Forms.open(
      clientId ? "Create Order Board" : "Create New Board",
      clientId ? "Every order you submit moves through these stages automatically" : "Boards organize work into customizable lists",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Board Name *</label>
            <input id="f_name" placeholder="e.g. Wholesale Order Pipeline" required />
          </div>
          <div class="form-field full">
            <label>Description</label>
            <input id="f_desc" placeholder="What is this board for?" />
          </div>
          <div class="form-field">
            <label>Icon</label>
            <select id="f_icon">
              <option>💎</option><option>📋</option><option>🏭</option><option>📣</option>
              <option>🎪</option><option>🔧</option><option>💼</option><option>📦</option>
              <option>🛒</option><option>⭐</option><option>🚀</option><option>📊</option>
            </select>
          </div>
          <div class="form-field">
            <label>Background</label>
            <select id="f_bg">${bgOpts}</select>
          </div>
          ${clientId ? "" : `
          <div class="form-field">
          </div>
          <div class="form-field">
            <label>Template</label>
            <select id="f_tmpl">${tmplOpts}</select>
          </div>`}
        </div>
        ${clientId ? `
          <div style="background:var(--color-primary-soft);padding:10px 12px;border-radius:8px;font-size:12px;margin-top:10px;">
            <strong>Order stages included:</strong> ${CLIENT_ORDER_PHASES.map(c => `<span class="label-pill">${c.name}</span>`).join(" ")}
          </div>` : (template ? `
          <div style="background:var(--color-primary-soft);padding:10px 12px;border-radius:8px;font-size:12px;margin-top:10px;">
            <strong>${templateName}</strong> includes columns: ${template.map(c => `<span class="label-pill">${c.name}</span>`).join(" ")}
          </div>` : "")}
      `,
      clientId ? "Create Order Board" : "Create Board",
      "Forms.submitBoard"
    );
  },

  async submitBoard() {
    const clientId = Forms._pendingBoardClientId || null;
    Forms._pendingBoardClientId = null; // consume it so the next board isn't accidentally tagged

    const isDesigner = (typeof AppState !== "undefined" && AppState.role === "designer");
    const tmplName = Forms.val("f_tmpl");
    const template = tmplName ? COLUMN_TEMPLATES[tmplName] : null;
    const baseCols = (clientId || isDesigner)
      ? CLIENT_ORDER_PHASES.map(c => ({ name: c.name, color: c.color }))
      : template
        ? template.map(c => ({ name: c.name, color: c.color }))
        : [
            { name: "To Do", color: "#6b7280" },
            { name: "Doing", color: "#1a5fb4" },
            { name: "Done",  color: "#117a4d" },
          ];
    const name = Forms.val("f_name");
    const icon = Forms.val("f_icon") || "📋";
    const background = Forms.val("f_bg") || "slate";
    const visibility = Forms.val("f_vis") || "internal";
    const createdBy = (typeof Session !== "undefined" && Session.userId) ? Session.userId() : null;
    const createdByRole = (typeof AppState !== "undefined") ? AppState.role : null;

    if (window.__AURUM_LIVE__ && window.API) {
      try {
        const row = await API.boards.create({
          name, description: Forms.val("f_desc"), icon, background,
          color: (BOARD_BACKGROUNDS[background] || "").split(",")[0].replace("linear-gradient(135deg ", ""),
          visibility, columns: baseCols, clientId,
        });
        const full = await API.boards.get(row.id);
        DATA.boards.push({
          id: full.id, name: full.name, description: full.description, icon: full.icon,
          background: full.background, color: full.color, starred: false,
          archived: false, visibility: full.visibility, createdAt: (full.created_at||"").slice(0,10),
          members: (full.members || []).map(m => m.user_id),
          clientId: full.client_id || clientId || null,
          createdBy, createdByRole,
          columns: (full.columns || []).sort((a,b)=>a.sort_order-b.sort_order).map(c => ({ id: c.id, name: c.name, color: c.color, wipLimit: c.wip_limit })),
        });
        closeModal();
        showToast(`✓ Board "${name}" saved`);
        if (clientId) {
          if (typeof persistClientBoardLink === "function") persistClientBoardLink(full.id, clientId);
          Forms._notifyBoardCreated(full.id, full.name, clientId);
        }
        Kanban.openBoard(full.id);
      } catch (e) {
        showToast("✗ Could not save board: " + e.message);
      }
      return;
    }

    const cols = baseCols.map((c, i) => ({ id: "col" + (i+1) + "_" + Date.now(), name: c.name, color: c.color }));
    const board = {
      id: "b" + (DATA.boards.length + 1),
      name, description: Forms.val("f_desc"), icon, background,
      color: (BOARD_BACKGROUNDS[background] || "").split(",")[0],
      starred: false, archived: false, visibility, createdAt: "2026-06-10",
      clientId, createdBy, createdByRole,
      members: [], columns: cols,
    };
    DATA.boards.push(board);
    closeModal();
    showToast(`✓ Board "${board.name}" created`);
    if (clientId) {
      if (typeof persistClientBoardLink === "function") persistClientBoardLink(board.id, clientId);
      Forms._notifyBoardCreated(board.id, board.name, clientId);
    }
    Kanban.openBoard(board.id);
  },

  // Push a "client created a board" notification for the sales team to see.
  _notifyBoardCreated(boardId, boardName, clientId) {
    const cl = (typeof clientById === "function") ? clientById(clientId) : (DATA.clients || []).find(c => c.id === clientId);
    if (!DATA.notifications) DATA.notifications = [];
    DATA.notifications.unshift({
      id: "NTF-" + Date.now(),
      type: "board",
      role: "sales",
      level: "info",
      boardId,
      clientId,
      text: `${cl?.name || "A client"} created a new order board: "${boardName}"`,
      unread: true,
      time: "Just now",
      createdAt: new Date().toISOString(),
    });
  },

  editBoard(boardId) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    const b = getBoard(boardId);
    if (!b) return;
    const bgOpts = Object.keys(BOARD_BACKGROUNDS).map(bg => `<option value="${bg}" ${bg === b.background ? "selected" : ""}>${bg}</option>`).join("");
    Forms.open(
      "Board Settings",
      b.name,
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Board Name</label>
            <input id="f_name" value="${b.name}" />
          </div>
          <div class="form-field full">
            <label>Description</label>
            <input id="f_desc" value="${b.description || ''}" />
          </div>
          <div class="form-field">
            <label>Icon</label>
            <input id="f_icon" value="${b.icon}" />
          </div>
          <div class="form-field">
            <label>Background</label>
            <select id="f_bg">${bgOpts}</select>
          </div>
          <div class="form-field">
            <label>Visibility</label>
            <select id="f_vis">
              <option value="private" ${b.visibility==="private"?"selected":""}>Private</option>
              <option value="internal" ${b.visibility==="internal"?"selected":""}>Internal</option>
              <option value="public" ${b.visibility==="public"?"selected":""}>Shared with clients</option>
            </select>
          </div>
          <div class="form-field">
            <label>Status</label>
            <select id="f_archived">
              <option value="false" ${!b.archived?"selected":""}>Active</option>
              <option value="true" ${b.archived?"selected":""}>Archived</option>
            </select>
          </div>
        </div>
        <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--color-border);display:flex;gap:8px;">
          <button type="button" class="btn" onclick="Forms.duplicateBoard('${boardId}')">📋 Duplicate Board</button>
          <button type="button" class="btn btn-danger" onclick="Forms.deleteBoard('${boardId}')">🗑 Delete Board</button>
        </div>
      `,
      "Save",
      `Forms.submitEditBoard('${boardId}')`
    );
  },

  async submitEditBoard(boardId) {
    const b = getBoard(boardId);
    if (!b) return;
    b.name = Forms.val("f_name");
    b.description = Forms.val("f_desc");
    b.icon = Forms.val("f_icon");
    b.background = Forms.val("f_bg");
    b.visibility = Forms.val("f_vis");
    b.archived = Forms.val("f_archived") === "true";
    if (window.__AURUM_LIVE__ && window.API && isUuid(boardId)) {
      try {
        await API.boards.update(boardId, {
          name: b.name, description: b.description, icon: b.icon,
          background: b.background, visibility: b.visibility, archived: b.archived,
        });
      } catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    closeModal();
    showToast("✓ Board updated");
    if (b.archived) Kanban.backToProjects();
    AppState.refresh();
  },

  async duplicateBoard(boardId) {
    const b = getBoard(boardId);
    if (!b) return;
    if (window.__AURUM_LIVE__ && window.API && isUuid(boardId)) {
      try {
        const row = await API.boards.duplicate(boardId);
        const full = await API.boards.get(row.id);
        DATA.boards.push({
          id: full.id, name: full.name, description: full.description, icon: full.icon,
          background: full.background, color: full.color, starred: false,
          archived: false, visibility: full.visibility, createdAt: (full.created_at||"").slice(0,10),
          members: (full.members || []).map(m => m.user_id),
          columns: (full.columns || []).sort((a,b)=>a.sort_order-b.sort_order).map(c => ({ id: c.id, name: c.name, color: c.color, wipLimit: c.wip_limit })),
        });
        closeModal();
        showToast(`✓ Duplicated as "${full.name}" (saved)`);
        Kanban.openBoard(full.id);
        return;
      } catch (e) { showToast("✗ " + e.message); return; }
    }
    const newBoard = {
      ...b, id: "b" + (DATA.boards.length + 1), name: b.name + " (copy)", starred: false,
      columns: b.columns.map(c => ({ ...c, id: c.id + "_" + Date.now() })),
    };
    DATA.boards.push(newBoard);
    closeModal();
    showToast(`✓ Duplicated as "${newBoard.name}"`);
    Kanban.openBoard(newBoard.id);
  },

  async deleteBoard(boardId) {
    const b = getBoard(boardId);
    if (!b) return;
    const cardCount = cardsOnBoard(boardId).length;
    if (!confirm(`Delete board "${b.name}" and its ${cardCount} card(s)? This cannot be undone.`)) return;
    const idx = DATA.boards.findIndex(x => x.id === boardId);
    if (idx >= 0) DATA.boards.splice(idx, 1);
    DATA.cards = DATA.cards.filter(c => c.boardId !== boardId);
    if (window.__AURUM_LIVE__ && window.API && isUuid(boardId)) {
      try { await API.boards.delete(boardId); } catch (e) { showToast("Deleted locally (" + e.message + ")"); }
    }
    closeModal();
    showToast("🗑 Board deleted");
    Kanban.backToProjects();
  },

  // ---------- New Column ----------
  newColumn(boardId) {
    if (typeof Session !== "undefined" && Session.blockPortalEdit && Session.blockPortalEdit()) return;
    Forms.open(
      "Add List",
      "Create a new list on this board",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>List name *</label>
            <input id="f_name" placeholder="e.g. In Review" required />
          </div>
          <div class="form-field">
            <label>Color</label>
            <select id="f_color">
              <option value="#6b7280">Gray</option>
              <option value="#1a5fb4">Blue</option>
              <option value="#b46b00">Amber</option>
              <option value="#117a4d">Green</option>
              <option value="#b3261e">Red</option>
              <option value="#6d28d9">Purple</option>
              <option value="#0f766e">Teal</option>
              <option value="#a87a1e">Bronze</option>
            </select>
          </div>
          <div class="form-field">
            <label>WIP Limit</label>
            <input id="f_wip" type="number" min="0" placeholder="optional" />
          </div>
        </div>
      `,
      "Add List",
      `Forms.submitColumn('${boardId}')`
    );
  },

  async submitColumn(boardId) {
    const board = getBoard(boardId);
    if (!board) return;
    const name = Forms.val("f_name");
    const color = Forms.val("f_color");
    const wipLimit = parseInt(Forms.val("f_wip")) || null;

    if (window.__AURUM_LIVE__ && window.API) {
      try {
        const row = await API.boards.columns.add(boardId, { name, color, wipLimit });
        board.columns.push({ id: row.id, name: row.name, color: row.color, wipLimit: row.wip_limit });
        closeModal();
        showToast(`✓ List "${name}" saved`);
        AppState.refresh();
      } catch (e) { showToast("✗ " + e.message); }
      return;
    }

    board.columns.push({
      id: name.toLowerCase().replace(/[^a-z0-9]+/g, "_") + "_" + Date.now(),
      name, color, wipLimit,
    });
    closeModal();
    showToast(`✓ List "${name}" added`);
    AppState.refresh();
  },

  // ---------- Add Member to Board ----------
  addBoardMember(boardId) {
    const board = getBoard(boardId);
    if (!board) return;
    const available = DATA.users.filter(u => !board.members.includes(u.id));
    const html = `
      <div class="modal-header">
        <div><h2 class="modal-title">Add Members</h2><div class="modal-subtitle">${board.name}</div></div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body">
        ${available.length === 0 ? '<div class="empty">All team members already on this board.</div>' : ""}
        ${available.map(u => `
          <div style="display:flex;gap:10px;padding:8px 0;align-items:center;border-bottom:1px solid var(--color-border);">
            <div class="kcard-avatar" style="background:${u.color};">${u.initials}</div>
            <div style="flex:1;">${u.name}<div style="font-size:11px;color:var(--color-text-muted);">${u.email} · ${u.role}</div></div>
            <button class="btn btn-sm btn-primary" onclick="Forms.confirmAddMember('${boardId}','${u.id}')">+ Add</button>
          </div>
        `).join("")}
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
    document.getElementById("modalBackdrop").hidden = false;
  },

  async confirmAddMember(boardId, userId) {
    const board = getBoard(boardId);
    if (!board) return;
    if (!board.members.includes(userId)) board.members.push(userId);
    if (window.__AURUM_LIVE__ && window.API && isUuid(boardId) && isUuid(userId)) {
      try { await API.boards.addMember(boardId, userId); }
      catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    const u = userById(userId);
    showToast(`✓ ${u?.name} added to board`);
    Forms.addBoardMember(boardId);
  },

  // =========================================================
  // ROLES - create, edit (with permissions), delete
  // =========================================================
  newRole() {
    const iconOpts = ROLE_ICONS.map(i => `<option>${i}</option>`).join("");
    const colorOpts = ROLE_COLORS.map(c => `<option value="${c}" style="color:${c};">${c}</option>`).join("");
    Forms.open(
      "Create New Role",
      "Define a custom role and pick which permissions it has",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Role Name *</label>
            <input id="f_name" placeholder="e.g. Junior Designer, Sales Manager - North" required />
          </div>
          <div class="form-field">
            <label>Icon</label>
            <select id="f_icon">${iconOpts}</select>
          </div>
          <div class="form-field">
            <label>Color</label>
            <select id="f_color">${colorOpts}</select>
          </div>
          <div class="form-field full">
            <label>Description</label>
            <input id="f_desc" placeholder="What does this role do?" />
          </div>
          <div class="form-field full">
            <label>Copy permissions from</label>
            <select id="f_copy_from">
              <option value="">Start blank (no permissions)</option>
              ${DATA.roles.map(r => `<option value="${r.id}">${r.icon} ${r.name} - ${r.permissions.length} permissions</option>`).join("")}
            </select>
          </div>
        </div>
        <div style="background:var(--color-primary-soft);padding:10px 12px;border-radius:8px;font-size:12px;margin-top:10px;">
          💡 After creating, you can fine-tune permissions in the <strong>Permission Matrix</strong> tab.
        </div>
      `,
      "Create Role",
      "Forms.submitRole"
    );
  },

  async submitRole() {
    const name = Forms.val("f_name");
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "_") + "_" + Date.now().toString(36).slice(-4);
    const copyFrom = Forms.val("f_copy_from");
    const perms = copyFrom ? [...(getRole(copyFrom)?.permissions || [])] : [];
    const role = {
      id, name,
      icon: Forms.val("f_icon") || "👤",
      color: Forms.val("f_color") || "#475569",
      description: Forms.val("f_desc") || "-",
      isSystem: false,
      permissions: perms,
    };
    if (window.__AURUM_LIVE__ && window.API) {
      try {
        await API.team.roles.create({ id, name, icon: role.icon, color: role.color, description: role.description, permissions: perms });
      } catch (e) { showToast("✗ " + e.message); return; }
    }
    DATA.roles.push(role);
    closeModal();
    showToast(`✓ Role "${role.name}" saved`);
    Team.setTab("matrix");
  },

  editRole(roleId) {
    const r = getRole(roleId);
    if (!r) return;
    const iconOpts = ROLE_ICONS.map(i => `<option ${i === r.icon ? 'selected' : ''}>${i}</option>`).join("");
    const colorOpts = ROLE_COLORS.map(c => `<option value="${c}" ${c === r.color ? 'selected' : ''} style="color:${c};">${c}</option>`).join("");

    const permBody = DATA.permissionCatalog.map(cat => `
      <div style="margin-top:14px;">
        <div style="font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:var(--color-text-soft);margin-bottom:8px;">
          ${cat.icon} ${cat.category}
        </div>
        ${cat.items.map(p => {
          const checked = r.permissions.includes(p.key);
          const locked = r.id === "owner";
          return `
            <label style="display:flex;gap:10px;padding:6px 8px;border-radius:6px;cursor:${locked ? 'not-allowed' : 'pointer'};${checked ? 'background:'+r.color+'15;' : ''}">
              <input type="checkbox" data-perm="${p.key}" ${checked ? 'checked' : ''} ${locked ? 'disabled' : ''} />
              <div style="flex:1;font-size:13px;">
                <div style="font-weight:500;">${p.label}${p.sensitive ? ' <span style="font-size:9px;color:var(--color-warning);font-weight:700;">⚠ SENSITIVE</span>' : ''}</div>
                <div style="font-size:10px;color:var(--color-text-muted);font-family:monospace;">${p.key}</div>
              </div>
            </label>
          `;
        }).join("")}
      </div>
    `).join("");

    Forms.open(
      `Edit Role: ${r.name}`,
      r.isSystem ? "System role - name/icon/color editable, owner permissions locked." : "Customize this role's name, color, and permissions.",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Role Name</label>
            <input id="f_name" value="${r.name}" ${r.id === "owner" ? "disabled" : ""} />
          </div>
          <div class="form-field">
            <label>Icon</label>
            <select id="f_icon">${iconOpts}</select>
          </div>
          <div class="form-field">
            <label>Color</label>
            <select id="f_color">${colorOpts}</select>
          </div>
          <div class="form-field full">
            <label>Description</label>
            <input id="f_desc" value="${r.description || ''}" />
          </div>
        </div>

        <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--color-border);">
          <h4 style="margin:0 0 8px;font-size:13px;">Permissions (${r.permissions.length} of ${allPermissionKeys().length})</h4>
          <div style="display:flex;gap:6px;margin-bottom:8px;">
            <button type="button" class="btn btn-sm" onclick="Forms.checkAllPerms(true)">Select all</button>
            <button type="button" class="btn btn-sm" onclick="Forms.checkAllPerms(false)">Clear all</button>
          </div>
          ${permBody}
        </div>
      `,
      "Save Role",
      `Forms.submitEditRole('${roleId}')`
    );
  },

  checkAllPerms(check) {
    document.querySelectorAll('#entityForm input[data-perm]').forEach(cb => {
      if (!cb.disabled) cb.checked = check;
    });
  },

  async submitEditRole(roleId) {
    const r = getRole(roleId);
    if (!r) return;
    if (r.id !== "owner") r.name = Forms.val("f_name");
    r.icon = Forms.val("f_icon");
    r.color = Forms.val("f_color");
    r.description = Forms.val("f_desc");
    if (r.id !== "owner") {
      const newPerms = [];
      document.querySelectorAll('#entityForm input[data-perm]:checked').forEach(cb => {
        newPerms.push(cb.getAttribute('data-perm'));
      });
      r.permissions = newPerms;
    }
    if (window.__AURUM_LIVE__ && window.API) {
      try {
        await API.team.roles.update(roleId, { name: r.name, icon: r.icon, color: r.color, description: r.description });
        if (r.id !== "owner") await API.team.roles.setPermissions(roleId, r.permissions);
      } catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    closeModal();
    showToast(`✓ ${r.name} updated`);
    AppState.refresh();
  },

  async deleteRole(roleId) {
    const r = getRole(roleId);
    if (!r) return;
    if (r.isSystem) { showToast("System roles can't be deleted"); return; }
    const users = usersInRole(roleId);
    if (users.length > 0) {
      alert(`Cannot delete "${r.name}" - ${users.length} member${users.length===1?'':'s'} still assigned to this role. Reassign them first.`);
      return;
    }
    if (!confirm(`Delete role "${r.name}"?`)) return;
    if (window.__AURUM_LIVE__ && window.API) {
      try { await API.team.roles.delete(roleId); }
      catch (e) { showToast("✗ " + e.message); return; }
    }
    DATA.roles = DATA.roles.filter(x => x.id !== roleId);
    showToast(`🗑 Role deleted`);
    AppState.refresh();
  },

  // =========================================================
  // DEPARTMENTS - create, edit, split, delete
  // =========================================================
  newDepartment() {
    const iconOpts = ROLE_ICONS.map(i => `<option>${i}</option>`).join("");
    const colorOpts = ROLE_COLORS.map(c => `<option value="${c}" style="color:${c};">${c}</option>`).join("");
    const mgrOpts = `<option value="">- None -</option>` + DATA.users.map(u => `<option value="${u.id}">${u.name}</option>`).join("");
    Forms.open(
      "Create Department",
      "Group team members by department / business unit",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Department Name *</label>
            <input id="f_name" placeholder="e.g. Sales - North Zone" required />
          </div>
          <div class="form-field">
            <label>Icon</label>
            <select id="f_icon">${iconOpts}</select>
          </div>
          <div class="form-field">
            <label>Color</label>
            <select id="f_color">${colorOpts}</select>
          </div>
          <div class="form-field full">
            <label>Description</label>
            <input id="f_desc" placeholder="What does this department do?" />
          </div>
          <div class="form-field full">
            <label>Manager</label>
            <select id="f_manager">${mgrOpts}</select>
          </div>
        </div>
      `,
      "Create Department",
      "Forms.submitDepartment"
    );
  },

  async submitDepartment() {
    const dept = {
      id: "d" + (DATA.departments.length + 1) + "_" + Date.now().toString(36).slice(-4),
      name: Forms.val("f_name"),
      icon: Forms.val("f_icon") || "🏢",
      color: Forms.val("f_color") || "#475569",
      description: Forms.val("f_desc") || "-",
      manager: Forms.val("f_manager") || null,
    };
    if (window.__AURUM_LIVE__ && window.API) {
      try {
        await API.team.departments.create({ id: dept.id, name: dept.name, icon: dept.icon, color: dept.color, description: dept.description, manager_id: dept.manager });
      } catch (e) { showToast("✗ " + e.message); return; }
    }
    DATA.departments.push(dept);
    closeModal();
    showToast(`✓ Department "${dept.name}" saved`);
    AppState.refresh();
  },

  editDepartment(deptId) {
    const d = getDepartment(deptId);
    if (!d) return;
    const iconOpts = ROLE_ICONS.map(i => `<option ${i === d.icon ? 'selected' : ''}>${i}</option>`).join("");
    const colorOpts = ROLE_COLORS.map(c => `<option value="${c}" ${c === d.color ? 'selected' : ''}>${c}</option>`).join("");
    const mgrOpts = `<option value="">- None -</option>` + DATA.users.map(u => `<option value="${u.id}" ${u.id === d.manager ? 'selected' : ''}>${u.name}</option>`).join("");

    const memberCheckboxes = DATA.users.map(u => `
      <label style="display:flex;gap:10px;padding:6px 8px;border-radius:6px;cursor:pointer;">
        <input type="checkbox" data-member="${u.id}" ${u.departmentId === deptId ? 'checked' : ''} />
        <div class="kcard-avatar" style="background:${u.color};border:none;width:24px;height:24px;font-size:10px;">${u.initials}</div>
        <span style="flex:1;font-size:13px;">${u.name} <span style="color:var(--color-text-muted);font-size:11px;">${u.email}</span></span>
      </label>
    `).join("");

    Forms.open(
      `Edit Department: ${d.name}`,
      "Update department details and members",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Department Name</label>
            <input id="f_name" value="${d.name}" />
          </div>
          <div class="form-field">
            <label>Icon</label>
            <select id="f_icon">${iconOpts}</select>
          </div>
          <div class="form-field">
            <label>Color</label>
            <select id="f_color">${colorOpts}</select>
          </div>
          <div class="form-field full">
            <label>Description</label>
            <input id="f_desc" value="${d.description || ''}" />
          </div>
          <div class="form-field full">
            <label>Manager</label>
            <select id="f_manager">${mgrOpts}</select>
          </div>
        </div>
        <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--color-border);">
          <h4 style="margin:0 0 8px;font-size:13px;">Members</h4>
          ${memberCheckboxes}
        </div>
      `,
      "Save",
      `Forms.submitEditDepartment('${deptId}')`
    );
  },

  async submitEditDepartment(deptId) {
    const d = getDepartment(deptId);
    if (!d) return;
    d.name = Forms.val("f_name");
    d.icon = Forms.val("f_icon");
    d.color = Forms.val("f_color");
    d.description = Forms.val("f_desc");
    d.manager = Forms.val("f_manager") || null;
    const live = window.__AURUM_LIVE__ && window.API;
    if (live) {
      try {
        await API.team.departments.update(deptId, {
          name: d.name, icon: d.icon, color: d.color, description: d.description,
          manager_id: isUuid(d.manager) ? d.manager : null,
        });
      } catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    const memberPatches = [];
    document.querySelectorAll('#entityForm input[data-member]').forEach(cb => {
      const uid = cb.getAttribute('data-member');
      const u = userById(uid);
      if (!u) return;
      const before = u.departmentId;
      if (cb.checked) u.departmentId = deptId;
      else if (u.departmentId === deptId) u.departmentId = null;
      if (live && before !== u.departmentId && isUuid(uid)) {
        memberPatches.push(API.team.members.update(uid, { department_id: u.departmentId }).catch(() => {}));
      }
    });
    await Promise.all(memberPatches);
    closeModal();
    showToast(`✓ ${d.name} updated`);
    AppState.refresh();
  },

  splitDepartment(deptId) {
    const d = getDepartment(deptId);
    if (!d) return;
    const members = usersInDepartment(deptId);
    if (members.length < 2) { alert("Need at least 2 members to split a department"); return; }

    const memberRadios = members.map(u => `
      <div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-bottom:1px solid var(--color-border);">
        <div class="kcard-avatar" style="background:${u.color};border:none;width:28px;height:28px;font-size:11px;">${u.initials}</div>
        <div style="flex:1;">
          <strong>${u.name}</strong>
          <div style="font-size:11px;color:var(--color-text-muted);">${u.email}</div>
        </div>
        <div style="display:flex;gap:10px;font-size:12px;">
          <label><input type="radio" name="split_${u.id}" value="A" checked> A</label>
          <label><input type="radio" name="split_${u.id}" value="B"> B</label>
        </div>
      </div>
    `).join("");

    Forms.open(
      `Split: ${d.name}`,
      `Split this department into two. Assign each member to A or B.`,
      `
        <div class="form-grid">
          <div class="form-field">
            <label>Department A name</label>
            <input id="f_a_name" value="${d.name} - A" required />
          </div>
          <div class="form-field">
            <label>Department B name</label>
            <input id="f_b_name" value="${d.name} - B" required />
          </div>
          <div class="form-field">
            <label>Manager A</label>
            <select id="f_a_mgr">${`<option value="">- None -</option>` + members.map(u => `<option value="${u.id}">${u.name}</option>`).join("")}</select>
          </div>
          <div class="form-field">
            <label>Manager B</label>
            <select id="f_b_mgr">${`<option value="">- None -</option>` + members.map(u => `<option value="${u.id}">${u.name}</option>`).join("")}</select>
          </div>
        </div>
        <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--color-border);">
          <h4 style="margin:0 0 8px;font-size:13px;">Assign Members</h4>
          ${memberRadios}
        </div>
        <div style="background:var(--color-warning-soft);padding:10px 12px;border-radius:8px;font-size:12px;margin-top:10px;color:var(--color-warning);">
          ⚠️ This will delete the original "${d.name}" department and create A &amp; B in its place.
        </div>
      `,
      "Split Department",
      `Forms.submitSplitDepartment('${deptId}')`
    );
  },

  async submitSplitDepartment(deptId) {
    const d = getDepartment(deptId);
    if (!d) return;
    const aName = Forms.val("f_a_name");
    const bName = Forms.val("f_b_name");
    const aMgr = Forms.val("f_a_mgr") || null;
    const bMgr = Forms.val("f_b_mgr") || null;

    const deptA = {
      id: "d" + Date.now().toString(36) + "_a",
      name: aName, icon: d.icon, color: d.color,
      description: d.description + " (split A)", manager: aMgr
    };
    const deptB = {
      id: "d" + Date.now().toString(36) + "_b",
      name: bName, icon: d.icon, color: ROLE_COLORS[(ROLE_COLORS.indexOf(d.color) + 1) % ROLE_COLORS.length],
      description: d.description + " (split B)", manager: bMgr
    };

    const assignments = {};
    document.querySelectorAll('#entityForm input[type=radio]:checked').forEach(rb => {
      assignments[rb.name.replace("split_", "")] = rb.value;
    });

    if (window.__AURUM_LIVE__ && window.API) {
      try {
        const uuidAssignments = {};
        for (const [uid, side] of Object.entries(assignments)) {
          if (isUuid(uid)) uuidAssignments[uid] = side;
        }
        await API.team.departments.split(deptId, {
          aId: deptA.id, aName, aManagerId: isUuid(aMgr) ? aMgr : null,
          bId: deptB.id, bName, bManagerId: isUuid(bMgr) ? bMgr : null,
          assignments: uuidAssignments,
        });
      } catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }

    DATA.departments.push(deptA, deptB);
    for (const [uid, side] of Object.entries(assignments)) {
      const u = userById(uid);
      if (u) u.departmentId = side === "A" ? deptA.id : deptB.id;
    }
    DATA.departments = DATA.departments.filter(x => x.id !== deptId);

    closeModal();
    showToast(`✓ ${d.name} split into "${aName}" and "${bName}"`);
    AppState.refresh();
  },

  async deleteDepartment(deptId) {
    const d = getDepartment(deptId);
    if (!d) return;
    const members = usersInDepartment(deptId);
    if (members.length > 0) {
      if (!confirm(`Delete department "${d.name}"? ${members.length} member${members.length===1?'':'s'} will be unassigned.`)) return;
      members.forEach(u => u.departmentId = null);
    } else {
      if (!confirm(`Delete department "${d.name}"?`)) return;
    }
    if (window.__AURUM_LIVE__ && window.API) {
      try { await API.team.departments.delete(deptId); }
      catch (e) { showToast("Deleted locally (" + e.message + ")"); }
    }
    DATA.departments = DATA.departments.filter(x => x.id !== deptId);
    showToast(`🗑 Department deleted`);
    AppState.refresh();
  },

  // =========================================================
  // EDIT USER - change role, department
  // =========================================================
  editUser(userId) {
    const u = userById(userId);
    if (!u) return;
    const roleOpts = DATA.roles.map(r => `<option value="${r.id}" ${(u.roleId || u.role) === r.id ? 'selected' : ''}>${r.icon} ${r.name}</option>`).join("");
    const deptOpts = `<option value="">- None -</option>` + DATA.departments.map(d => `<option value="${d.id}" ${u.departmentId === d.id ? 'selected' : ''}>${d.icon} ${d.name}</option>`).join("");

    Forms.open(
      `Edit Member: ${u.name}`,
      "Update role, department, and details",
      `
        <div class="form-grid">
          <div class="form-field">
            <label>Name</label>
            <input id="f_name" value="${u.name}" />
          </div>
          <div class="form-field">
            <label>Email</label>
            <input id="f_email" type="email" value="${u.email}" />
          </div>
          <div class="form-field">
            <label>Role</label>
            <select id="f_role">${roleOpts}</select>
          </div>
          <div class="form-field">
            <label>Department</label>
            <select id="f_dept">${deptOpts}</select>
          </div>
          <div class="form-field">
            <label>Hourly Rate ($)</label>
            <input id="f_rate" type="number" value="${u.hourlyCost || 0}" />
          </div>
          <div class="form-field">
            <label>Specialty (comma separated)</label>
            <input id="f_specialty" value="${(u.specialty || []).join(', ')}" />
          </div>
          <div class="form-field full">
            <label>Change password</label>
            <input id="f_password" type="text" minlength="6" autocomplete="new-password" placeholder="Leave blank to keep the current password" />
          </div>
          <div class="form-field full" style="font-size:12.5px;color:var(--color-text-soft);line-height:1.45;">
            Type a new password (at least 6 characters) to replace the current one. Leave it blank if you are not changing it. They can sign in with the new password right away.
          </div>
        </div>
      `,
      "Save",
      `Forms.submitEditUser('${userId}')`
    );
  },

  async submitEditUser(userId) {
    const u = userById(userId);
    if (!u) return;
    const patch = {
      name:          Forms.val("f_name"),
      email:         Forms.val("f_email"),
      role_id:       Forms.val("f_role"),
      department_id: Forms.val("f_dept") || null,
      hourly_cost:   parseFloat(Forms.val("f_rate")) || 0,
      specialty:     Forms.val("f_specialty").split(",").map(s => s.trim()).filter(Boolean),
    };
    const password = (Forms.val("f_password") || "").trim();
    if (password && password.length < 6) {
      showToast("Password must be at least 6 characters");
      return;
    }
    if (password) patch.password = password;

    if (window.__AURUM_LIVE__ && window.API) {
      try {
        await API.team.members.update(userId, patch);
      } catch (err) {
        showToast(`✗ Save failed: ${err.message}`);
        return;
      }
    }

    u.name         = patch.name;
    u.email        = patch.email;
    u.roleId       = patch.role_id;
    u.role         = patch.role_id;
    u.departmentId = patch.department_id;
    u.hourlyCost   = patch.hourly_cost;
    u.specialty    = patch.specialty;

    closeModal();
    showToast(password ? `✓ ${u.name} updated. New password is active.` : `✓ ${u.name} updated`);
    AppState.refresh();
  },

  // ---------- Remove (deactivate) a member ----------
  async removeMember(userId) {
    const u = userById(userId);
    if (!u) return;
    if (u.roleId === "owner" || u.role === "owner") {
      alert("You can't remove the Owner.");
      return;
    }
    if (!confirm(`Remove ${u.name}? Their account will be deactivated. This can be reversed by the Owner.`)) return;

    if (window.__AURUM_LIVE__ && window.API) {
      try {
        await API.team.members.remove(userId);
      } catch (err) {
        showToast(`✗ Remove failed: ${err.message}`);
        return;
      }
    }

    const idx = DATA.users.findIndex(x => x.id === userId);
    if (idx >= 0) DATA.users.splice(idx, 1);

    showToast(`✓ ${u.name} removed`);
    AppState.refresh();
  },

  // ---------- New Client ----------
  newClient() {
    const tierOpts = DATA.pricingTiers.map(t => `<option value="${t.id}">${t.name} (${t.discount}% off)</option>`).join("");
    Forms.open(
      "Add New Client",
      "Create a new client account with credit profile",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Company / Client Name *</label>
            <input id="f_name" placeholder="e.g. Lotus Jewels" required />
          </div>
          <div class="form-field">
            <label>Contact Person *</label>
            <input id="f_contact" placeholder="e.g. Rakesh Sharma" required />
          </div>
          <div class="form-field">
            <label>Phone</label>
            <input id="f_phone" placeholder="+91 98xxx xxxxx" />
          </div>
          <div class="form-field">
            <label>Email *</label>
            <input id="f_email" type="email" placeholder="contact@example.com" required />
          </div>
          <div class="form-field">
            <label>City</label>
            <input id="f_city" placeholder="Mumbai" />
          </div>
          <div class="form-field full">
            <label>Address</label>
            <textarea id="f_address" rows="2" placeholder="Street, building, area, PIN"></textarea>
          </div>
          <div class="form-field">
            <label>Pricing Tier</label>
            <select id="f_tier">${tierOpts}</select>
          </div>
          <div class="form-field">
            <label>Payment Terms</label>
            <select id="f_terms">
              <option>Advance only</option>
              <option>Net 15</option>
              <option selected>Net 30</option>
              <option>Net 45</option>
            </select>
          </div>
          <div class="form-field">
            <label>Credit Limit ($)</label>
            <input id="f_credit" type="number" placeholder="500000" value="0" />
          </div>
          <div class="form-field">
            <label>Login Password *</label>
            <input id="f_password" type="text" minlength="6" autocomplete="new-password" placeholder="At least 6 characters" required />
          </div>
          <div class="form-field full" style="font-size:12.5px;color:var(--color-text-soft);line-height:1.45;">
            They sign in with this company name or email, plus this password. They only see their own orders, invoices, and boards.
          </div>
        </div>
      `,
      "Create Client",
      "Forms.submitClient"
    );
  },

  async submitClient() {
    const rawTier = Forms.val("f_tier");
    const matchedTier = (DATA.pricingTiers || []).find(t => t.id === rawTier || t.name === rawTier);
    const tierVal = matchedTier ? matchedTier.id : (rawTier?.toLowerCase() || "retail");
    const fields = {
      name:    Forms.val("f_name"),
      contact: Forms.val("f_contact"),
      email:   Forms.val("f_email"),
      phone:   Forms.val("f_phone"),
      city:    Forms.val("f_city") || "-",
      address_line: (Forms.val("f_address") || "").trim(),
      tier:    tierVal,
      credit_limit: parseFloat(Forms.val("f_credit")) || 0,
      terms:   Forms.val("f_terms"),
    };
    const password = (Forms.val("f_password") || "").trim();

    if (!fields.name || !fields.contact || !fields.email) {
      showToast("Company name, contact person, and email are required");
      return;
    }
    if (password.length < 6) {
      showToast("Password must be at least 6 characters");
      return;
    }

    if (window.__AURUM_LIVE__ && window.API) {
      try {
        const row = await API.clients.create({ ...fields, password });
        DATA.clients.push({
          id: row.id, code: row.code, name: row.name, contact: row.contact,
          email: row.email, phone: row.phone, city: row.city,
          address: row.address_line || row.metadata?.address_line || fields.address_line || "",
          tier: (DATA.pricingTiers.find(t => t.id === row.tier)?.name) || row.tier,
          creditLimit: Number(row.credit_limit) || 0, outstanding: Number(row.outstanding) || 0,
          terms: row.terms, since: (row.since || "").slice(0,10) || "2026-06-10",
          status: row.status, subUsers: [],
        });
        closeModal();
        if (typeof announceClientAdded === "function") announceClientAdded(row);
        showToast(`✓ ${row.name} can sign in with "${row.name}" or ${row.email}`);
        AppState.refresh();
      } catch (e) { showToast("✗ " + e.message); }
      return;
    }

    const nextNum = String(DATA.clients.length + 1).padStart(3, "0");
    const cl = {
      id: "c" + (DATA.clients.length + 1), code: "CL-" + nextNum,
      name: fields.name, contact: fields.contact, email: fields.email, phone: fields.phone,
      city: fields.city, address: fields.address_line, tier: matchedTier?.name || fields.tier, creditLimit: fields.credit_limit, outstanding: 0,
      terms: fields.terms, since: "2026-06-10", status: "active", subUsers: [],
    };
    DATA.clients.push(cl);
    closeModal();
    if (typeof announceClientAdded === "function") announceClientAdded(cl);
    showToast(`✓ ${cl.name} added`);
    AppState.refresh();
  },

  // ---------- Edit Client (incl. credit limit & terms; Owner only) ----------
  editClient(clientId) {
    const cl = clientById(clientId);
    if (!cl) return;
    const tierOpts = DATA.pricingTiers.map(t =>
      `<option value="${t.id}" ${(cl.tier === t.name || cl.tier === t.id) ? "selected" : ""}>${t.name} (${t.discount}% off)</option>`).join("");
    Forms.open(
      `Edit Client: ${cl.name}`,
      `${cl.code} · changes are logged in the audit trail`,
      `
<div class="form-grid">
      <div class="form-field full"><label>Company / Client Name</label><input id="f_name" value="${cl.name}" /></div>
          <div class="form-field"><label>Contact Person</label><input id="f_contact" value="${cl.contact || ""}" /></div>
          <div class="form-field"><label>Phone</label><input id="f_phone" value="${cl.phone || ""}" /></div>
          <div class="form-field"><label>Email</label><input id="f_email" type="email" value="${cl.email || ""}" /></div>
          <div class="form-field"><label>City</label><input id="f_city" value="${cl.city || ""}" /></div>
          <div class="form-field full"><label>Address</label><textarea id="f_address" rows="2" placeholder="Street, building, area, PIN">${esc(cl.address || "")}</textarea></div>
          <div class="form-field"><label>Pricing Tier</label><select id="f_tier">${tierOpts}</select></div>
          <div class="form-field">
            <label>Payment Terms</label>
            <select id="f_terms">
              ${["Advance only","Net 15","Net 30","Net 45"].map(t => `<option ${cl.terms === t ? "selected" : ""}>${t}</option>`).join("")}
            </select>
          </div>
          <div class="form-field"><label>Credit Limit ($)</label><input id="f_credit" type="number" value="${cl.creditLimit || 0}" /></div>
          <div class="form-field full">
            <label>Login password</label>
            <input id="f_password" type="password" autocomplete="new-password" placeholder="Leave blank to keep the current password" />
          </div>
          <div class="form-field">
            <label>Status</label>
            <select id="f_cstatus">
              <option value="active" ${cl.status === "active" ? "selected" : ""}>Active</option>
              <option value="credit-hold" ${cl.status === "credit-hold" ? "selected" : ""}>Credit Hold</option>
              <option value="suspended" ${cl.status === "suspended" ? "selected" : ""}>Suspended</option>
            </select>
          </div>
        </div>                         <!-- ✅ FIX #1: was missing </div> to close form-grid -->
      `,
      "Save Changes",
      `Forms.submitEditClient('${clientId}')`
    );
  },

  async submitEditClient(clientId) {
    const cl = clientById(clientId);
    if (!cl) return;
    const tierId = Forms.val("f_tier");
    const tier = DATA.pricingTiers.find(t => t.id === tierId);
    const patch = {
      name: Forms.val("f_name"),
      contact: Forms.val("f_contact"),
      email: Forms.val("f_email"),
      phone: Forms.val("f_phone"),
      city: Forms.val("f_city"),
      address_line: (Forms.val("f_address") || "").trim(),
      tier: tierId,
      terms: Forms.val("f_terms"),
      credit_limit: parseFloat(Forms.val("f_credit")) || 0,
      status: Forms.val("f_cstatus"),
    };
    const password = (Forms.val("f_password") || "").trim();
    if (password && password.length < 6) {
      showToast("Password must be at least 6 characters");
      return;
    }
    if (password) patch.password = password;
    if (window.__AURUM_LIVE__ && window.API && isUuid(clientId)) {
      try { await API.clients.update(clientId, patch); }
      catch (e) {
        showToast(password ? ("✗ " + e.message) : ("Saved locally (" + e.message + ")"));
        if (password) return;
      }
    }
    cl.name = patch.name; cl.contact = patch.contact; cl.email = patch.email;
    cl.phone = patch.phone; cl.city = patch.city; cl.address = patch.address_line;
    cl.tier = tier?.name || tierId;
    cl.terms = patch.terms; cl.creditLimit = patch.credit_limit; cl.status = patch.status;
    closeModal();
    showToast(`✓ ${cl.name} updated`);
    AppState.refresh();
  },

  // ---------- Pricing Tiers ----------
  editPricingTier(tierId) {
    const t = (DATA.pricingTiers || []).find(x => x.id === tierId || x.name === tierId);
    if (!t) {
      showToast("Pricing tier not found");
      return;
    }
    Forms.open(
      "Edit Pricing Tier: " + (t.name || ""),
      "Set the automatic discount applied to clients in this tier.",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Tier Name</label>
            <input id="f_tier_name" value="${esc(t.name)}" required />
          </div>
          <div class="form-field full">
            <label>Discount (%)</label>
            <input id="f_tier_discount" type="number" min="0" max="100" step="0.5" value="${t.discount || 0}" required />
          </div>
        </div>
      `,
      "Save Tier",
      `Forms.submitEditPricingTier('${t.id}')`
    );
  },

  async submitEditPricingTier(tierId) {
    const t = (DATA.pricingTiers || []).find(x => x.id === tierId || x.name === tierId);
    if (!t) return;
    const name = (Forms.val("f_tier_name") || "").trim();
    const discount = parseFloat(Forms.val("f_tier_discount")) || 0;
    if (!name) {
      showToast("Tier name is required");
      return;
    }
    if (window.__AURUM_LIVE__ && window.API && isUuid(t.id)) {
      try {
        await API.catalog.pricingTiers.update(t.id, { name, discount_percent: discount });
      } catch (err) {
        showToast("Saved locally (" + err.message + ")");
      }
    }
    t.name = name;
    t.discount = discount;
    closeModal();
    showToast(`✓ Tier "${name}" updated`);
    AppState.refresh();
  },

  // ---------- New / Edit Product ----------
  newProduct() {
    Forms.productForm(null);
  },

  editProduct(productId) {
    Forms.productForm(productId);
  },

  productForm(productId) {
    const p = productId ? DATA.catalog.find(x => x.id === productId) : null;
    const isEdit = !!p;
    Forms._pendingProductImage = null;
    Forms._productImageRemoved = false;
    if (Forms._productPreviewUrl) {
      URL.revokeObjectURL(Forms._productPreviewUrl);
      Forms._productPreviewUrl = null;
    }
    const categoryOpts = DATA.catalogCategories.map(c =>
      `<option value="${c.id}" ${p?.categoryId === c.id ? 'selected' : ''}>${c.icon} ${c.name}</option>`
    ).join("");
    const metalOpts = metalOptions(p?.metal || "14k");
    const statusOpts = ["active","draft","archived"].map(s =>
      `<option value="${s}" ${p?.status === s ? 'selected' : ''}>${s.toUpperCase()}</option>`
    ).join("");

    Forms.open(
      isEdit ? `Edit Product: ${p.name}` : "Add New Product",
      isEdit ? `SKU ${p.sku} · last updated ${fmtDate(p.updatedAt)}` : "Quickly add a jewelry piece to your catalog",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Photo</label>
            <div class="order-photo" id="f_pimage_drop"
              onclick="Forms._pickProductPhoto()"
              ondragenter="Forms._productPhotoDrag(event)"
              ondragover="Forms._productPhotoDrag(event)"
              ondragleave="Forms._productPhotoLeave(event)"
              ondrop="Forms._productPhotoDrop(event)">
              <div id="f_pimage_preview" class="order-photo-preview">${p?.image ? `<img src="${String(p.image).replace(/"/g, "%22")}" alt="">` : ""}</div>
              <span id="f_pimage_hint" class="order-photo-hint">${p?.image ? "This photo shows on the catalog card" : "Add a photo so the piece can be recognized"}</span>
              <span class="order-photo-btn">Choose photo</span>
            </div>
            <input id="f_pimage" class="order-photo-input" type="file" accept="image/*" onchange="Forms._previewProductImage(this)" />
            <button type="button" class="btn btn-sm" id="f_pimage_remove" ${p?.image ? "" : "hidden"} style="margin-top:8px;" onclick="event.stopPropagation();Forms._clearProductImage()">Remove photo</button>
          </div>
          <div class="form-field full">
            <label>Product Name *</label>
            <input id="f_name" value="${p?.name || ''}" placeholder="e.g. Solitaire Diamond Ring" required autofocus />
          </div>

          <div class="form-field">
            <label>Category *</label>
            <select id="f_category" required>${categoryOpts}</select>
          </div>
          <div class="form-field">
            <label>Metal</label>
            <select id="f_metal">${metalOpts}</select>
          </div>

          <div class="form-field">
            <label>Price ($) *</label>
            <input id="f_price" type="number" value="${p?.basePrice || ''}" placeholder="e.g. 85000" required />
          </div>
          <div class="form-field">
            <label>In Stock (Qty)</label>
            <input id="f_inventory" type="number" value="${p?.inventory ?? 1}" min="0" placeholder="1" />
          </div>

          <div class="form-field full">
            <label>Description (Optional)</label>
            <textarea id="f_desc" rows="2" placeholder="Brief notes about the piece...">${p?.description || ''}</textarea>
          </div>
        </div>

        <details style="margin-top:14px;border:1px solid var(--color-border);border-radius:10px;padding:10px 14px;background:var(--color-bg,#fafafa);">
          <summary style="font-size:12.5px;font-weight:600;color:var(--color-text-soft);cursor:pointer;user-select:none;">
            ⚙️ Additional Details (SKU, Weight, Stones, Hallmark, Tags)
          </summary>
          <div class="form-grid" style="margin-top:12px;">
            <div class="form-field">
              <label>SKU (Auto-created if empty)</label>
              <input id="f_sku" value="${p?.sku || ''}" placeholder="e.g. AUR-R-099" />
            </div>
            <div class="form-field">
              <label>Status</label>
              <select id="f_status">${statusOpts}</select>
            </div>
            <div class="form-field">
              <label>Weight</label>
              <input id="f_weight" value="${p?.weight || ''}" placeholder="e.g. 5.2g" />
            </div>
            <div class="form-field">
              <label>Stones / Diamonds</label>
              <input id="f_stones" value="${p?.stones || ''}" placeholder="e.g. Lab Diamond 0.75ct" />
            </div>
            <div class="form-field">
              <label>Hallmark / Certification</label>
              <input id="f_hallmark" value="${p?.hallmark || ''}" placeholder="e.g. BIS 916 / IGI" />
            </div>
            <div class="form-field">
              <label>Tags (comma separated)</label>
              <input id="f_tags" value="${(p?.tags || []).join(', ')}" placeholder="bridal, engagement" />
            </div>
            <div class="form-field full" style="display:flex;gap:18px;flex-wrap:wrap;padding-top:4px;">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12.5px;">
                <input id="f_clientVisible" type="checkbox" ${p?.clientVisible !== false ? 'checked' : ''} />
                🌐 Visible in client catalog
              </label>
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12.5px;">
                <input id="f_featured" type="checkbox" ${p?.featured ? 'checked' : ''} />
                ⭐ Featured piece
              </label>
            </div>
          </div>
        </details>
      `,
      isEdit ? "Save Changes" : "Add to Catalog",
      isEdit ? `Forms.submitEditProduct('${productId}')` : "Forms.submitProduct"
    );
  },

  _pickProductPhoto() {
    document.getElementById("f_pimage")?.click();
  },

  _productPhotoDrag(event) {
    event.preventDefault();
    event.stopPropagation();
    document.getElementById("f_pimage_drop")?.classList.add("is-dragover");
  },

  _productPhotoLeave(event) {
    event.preventDefault();
    const box = document.getElementById("f_pimage_drop");
    if (!box) return;
    if (event.relatedTarget && box.contains(event.relatedTarget)) return;
    box.classList.remove("is-dragover");
  },

  _productPhotoDrop(event) {
    event.preventDefault();
    event.stopPropagation();
    document.getElementById("f_pimage_drop")?.classList.remove("is-dragover");
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    if (file.type && !file.type.startsWith("image/")) {
      showToast("Drop a photo of the piece");
      return;
    }
    const input = document.getElementById("f_pimage");
    try {
      const dt = new DataTransfer();
      dt.items.add(file);
      if (input) input.files = dt.files;
    } catch (e) { /* preview still uses the dropped file */ }
    Forms._previewProductImage(input?.files?.length ? input : { files: [file] });
  },

  _previewProductImage(input) {
    const file = input.files?.[0];
    const preview = document.getElementById("f_pimage_preview");
    const hint = document.getElementById("f_pimage_hint");
    const remove = document.getElementById("f_pimage_remove");
    if (!file) return;
    if (file.type && !file.type.startsWith("image/")) {
      showToast("Choose a photo");
      return;
    }
    if (Forms._productPreviewUrl) URL.revokeObjectURL(Forms._productPreviewUrl);
    const url = URL.createObjectURL(file);
    Forms._productPreviewUrl = url;
    const prepared = window.API?.files?.prepare ? API.files.prepare(file) : Promise.resolve(file);
    Forms._pendingProductImage = { name: file.name, dataUrl: url, file, prepared };
    Forms._productImageRemoved = false;
    prepared.then(small => {
      if (Forms._pendingProductImage?.prepared === prepared) Forms._pendingProductImage.file = small;
    }).catch(() => {});
    if (preview) preview.innerHTML = `<img src="${url}" alt="">`;
    if (hint) hint.textContent = file.name;
    if (remove) remove.hidden = false;
    const pending = Forms._pendingProductImage;
    Forms._ensureVisiblePreview(preview?.querySelector("img"), file, prepared, (dataUrl) => {
      if (Forms._pendingProductImage !== pending) return false;
      pending.dataUrl = dataUrl;
      return true;
    });
  },

  _clearProductImage() {
    if (Forms._productPreviewUrl) {
      URL.revokeObjectURL(Forms._productPreviewUrl);
      Forms._productPreviewUrl = null;
    }
    Forms._pendingProductImage = null;
    Forms._productImageRemoved = true;
    const preview = document.getElementById("f_pimage_preview");
    const hint = document.getElementById("f_pimage_hint");
    const input = document.getElementById("f_pimage");
    const remove = document.getElementById("f_pimage_remove");
    if (preview) preview.innerHTML = "";
    if (hint) hint.textContent = "Add a photo so the piece can be recognized";
    if (input) input.value = "";
    if (remove) remove.hidden = true;
  },

  _fileToDataUrl(file) {
    if (!file) return Promise.resolve("");
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => resolve("");
      reader.readAsDataURL(file);
    });
  },

  async _saveProductPhoto(product) {
    const pending = Forms._pendingProductImage;
    const removed = Forms._productImageRemoved;
    Forms._pendingProductImage = null;
    Forms._productImageRemoved = false;
    if (!product) return;
    if (pending?.file) {
      const file = await Forms._fileToUpload(pending);
      const dataUrl = await Forms._fileToDataUrl(file);
      if (window.__AURUM_LIVE__ && window.API && typeof isUuid === "function" && isUuid(product.id)) {
        try {
          const uploaded = await API.files.upload({
            file,
            ownerType: "catalog",
            ownerId: product.id,
            visibility: "public",
          });
          if (uploaded?.id) {
            await API.catalog.products.update(product.id, { cover_file_id: uploaded.id });
            product.coverFileId = uploaded.id;
          }
          product.image = uploaded?.url || dataUrl || "";
        } catch (e) {
          product.image = dataUrl || product.image || "";
          showToast("Piece saved, but the photo did not upload (" + e.message + ")");
        }
        return;
      }
      product.image = dataUrl || "";
      return;
    }
    if (removed) {
      product.image = "";
      product.coverFileId = null;
      if (window.__AURUM_LIVE__ && window.API && typeof isUuid === "function" && isUuid(product.id)) {
        try {
          await API.catalog.products.update(product.id, { cover_file_id: null });
        } catch (e) {
          showToast("Photo removed here (" + e.message + ")");
        }
      }
    }
  },

  _readProductFields() {
    const catId = Forms.val("f_category");
    const cat = getCategory(catId);
    let sku = Forms.val("f_sku")?.trim();
    if (!sku) {
      const pfx = (cat?.name || "PRD").slice(0, 3).toUpperCase();
      sku = `AUR-${pfx}-${Math.floor(100 + Math.random() * 900)}`;
    }
    const icon = cat?.icon || "💎";
    return {
      name: Forms.val("f_name"),
      sku: sku,
      categoryId: catId,
      metal: Forms.val("f_metal") || "14k",
      icon: icon,
      basePrice: parseFloat(Forms.val("f_price")) || 0,
      inventory: parseInt(Forms.val("f_inventory")) || 0,
      status: Forms.val("f_status") || "active",
      stones: Forms.val("f_stones") || "-",
      description: Forms.val("f_desc") || "",
      weight: Forms.val("f_weight") || "-",
      hallmark: Forms.val("f_hallmark") || "-",
      tags: Forms.val("f_tags") ? Forms.val("f_tags").split(",").map(s => s.trim()).filter(Boolean) : [],
      clientVisible: document.getElementById("f_clientVisible") ? document.getElementById("f_clientVisible").checked !== false : true,
      featured: document.getElementById("f_featured") ? document.getElementById("f_featured").checked === true : false,
    };
  },

  async submitProduct() {
    const fields = Forms._readProductFields();
    const cat = getCategory(fields.categoryId);

    if (window.__AURUM_LIVE__ && window.API) {
      try {
        const row = await API.catalog.products.create({
          sku: fields.sku, name: fields.name, category_id: fields.categoryId,
          metal: fields.metal, icon: fields.icon, base_price: fields.basePrice,
          stones: fields.stones, description: fields.description, weight: fields.weight,
          hallmark: fields.hallmark, tags: fields.tags, inventory: fields.inventory,
          status: fields.status, client_visible: fields.clientVisible, featured: fields.featured,
        });
        DATA.catalog.push({
          id: row.id, sku: row.sku, name: row.name, category: cat?.name || "-",
          categoryId: row.category_id, metal: row.metal, icon: row.icon,
          basePrice: Number(row.base_price), stones: row.stones, description: row.description,
          weight: row.weight, hallmark: row.hallmark, tags: row.tags || [], inventory: row.inventory,
          status: row.status, clientVisible: row.client_visible, featured: row.featured,
          createdAt: (row.created_at||"").slice(0,10), updatedAt: (row.updated_at||"").slice(0,10),
        });
        closeModal();
        showToast(`✓ ${row.name} saved${row.client_visible ? ' (shared with clients)' : ''}`);
        await Forms._saveProductPhoto(DATA.catalog[DATA.catalog.length - 1]);
        AppState.refresh();
      } catch (e) { showToast("✗ " + e.message); }
      return;
    }

    const created = {
      id: "p" + (DATA.catalog.length + 1) + "_" + Date.now().toString(36).slice(-4),
      category: cat?.name || "-", createdAt: "2026-06-10", updatedAt: "2026-06-10", ...fields,
    };
    DATA.catalog.push(created);
    closeModal();
    showToast(`✓ ${fields.name} added to catalog`);
    await Forms._saveProductPhoto(created);
    AppState.refresh();
  },

  async submitEditProduct(productId) {
    const p = DATA.catalog.find(x => x.id === productId);
    if (!p) return;
    const fields = Forms._readProductFields();
    if (window.__AURUM_LIVE__ && window.API && isUuid(productId)) {
      try {
        await API.catalog.products.update(productId, {
          sku: fields.sku, name: fields.name, category_id: fields.categoryId,
          metal: fields.metal, icon: fields.icon, base_price: fields.basePrice,
          stones: fields.stones, description: fields.description, weight: fields.weight,
          hallmark: fields.hallmark, tags: fields.tags, inventory: fields.inventory,
          status: fields.status, client_visible: fields.clientVisible, featured: fields.featured,
        });
      } catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    Object.assign(p, fields, { updatedAt: "2026-06-11", category: getCategory(fields.categoryId)?.name || p.category });
    closeModal();
    showToast(`✓ ${p.name} updated`);
    await Forms._saveProductPhoto(p);
    AppState.refresh();
  },

  // ---------- Category management ----------
  manageCategories() {
    const html = `
      <div class="modal-header">
        <div>
          <h2 class="modal-title">🗂 Manage Categories</h2>
          <div class="modal-subtitle">${DATA.catalogCategories.length} categories · drag to reorder</div>
        </div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body">
        ${DATA.catalogCategories.sort((a,b)=>a.order-b.order).map((c, idx) => {
          const count = productsByCategory(c.id).length;
          return `
            <div style="display:flex;gap:12px;align-items:center;padding:12px;border:1px solid var(--color-border);border-radius:10px;margin-bottom:8px;background:var(--color-surface);">
              <div style="font-size:24px;">${c.icon}</div>
              <div style="flex:1;">
                <div style="font-weight:700;">${c.name}</div>
                <div style="font-size:11px;color:var(--color-text-muted);">${c.description || '-'} · ${count} product(s)</div>
              </div>
              <button class="btn btn-sm" onclick="Forms.editCategory('${c.id}')">✎ Edit</button>
              <button class="btn btn-sm" onclick="Forms.moveCategory('${c.id}', -1)" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button class="btn btn-sm" onclick="Forms.moveCategory('${c.id}', 1)" ${idx === DATA.catalogCategories.length - 1 ? 'disabled' : ''}>↓</button>
              <button class="btn btn-sm" onclick="Forms.deleteCategory('${c.id}')" style="color:var(--color-danger);">🗑</button>
            </div>
          `;
        }).join("")}
        <button class="btn btn-primary" style="width:100%;margin-top:10px;" onclick="Forms.newCategory()">+ New Category</button>
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
    document.getElementById("modalBackdrop").hidden = false;
  },

  newCategory() {
    Forms.open(
      "New Category",
      "Add a new product category",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Category Name *</label>
            <input id="f_name" placeholder="e.g. Nose Pins, Anklets, Watches" required />
          </div>
          <div class="form-field">
            <label>Icon</label>
            <select id="f_icon">
              ${["💍","📿","👂","📍","💎","💠","✨","⌚","🧿","🌟"].map(i => `<option>${i}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label>Color</label>
            <select id="f_color">
              ${ROLE_COLORS.map(c => `<option value="${c}">${c}</option>`).join("")}
            </select>
          </div>
          <div class="form-field full">
            <label>Description (shown in client catalog)</label>
            <input id="f_desc" placeholder="Short description of the category" />
          </div>
        </div>
      `,
      "Create Category",
      "Forms.submitCategory"
    );
  },

  async submitCategory() {
    const name = Forms.val("f_name");
    const id = "cat_" + name.toLowerCase().replace(/[^a-z0-9]+/g, "_") + "_" + Date.now().toString(36).slice(-4);
    const cat = {
      id, name,
      icon: Forms.val("f_icon") || "💎",
      color: Forms.val("f_color") || "#475569",
      description: Forms.val("f_desc") || "",
      order: DATA.catalogCategories.length + 1,
    };
    if (window.__AURUM_LIVE__ && window.API) {
      try {
        await API.catalog.categories.create({ id, name, icon: cat.icon, color: cat.color, description: cat.description });
      } catch (e) { showToast("✗ " + e.message); return; }
    }
    DATA.catalogCategories.push(cat);
    closeModal();
    showToast(`✓ Category "${cat.name}" saved`);
    Forms.manageCategories();
  },
  // ✅ FIX #2: Removed dead duplicate submitEditCategory() (non-async version without API persistence)

  editCategory(catId) {
    const c = getCategory(catId);
    if (!c) return;
    Forms.open(
      `Edit: ${c.name}`,
      `${productsByCategory(catId).length} product(s) in this category`,
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Name</label>
            <input id="f_name" value="${c.name}" />
          </div>
          <div class="form-field">
            <label>Icon</label>
            <select id="f_icon">
              ${["💍","📿","👂","📍","💎","💠","✨","⌚","🧿","🌟"].map(i => `<option ${i === c.icon ? 'selected' : ''}>${i}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label>Color</label>
            <select id="f_color">
              ${ROLE_COLORS.map(col => `<option value="${col}" ${col === c.color ? 'selected' : ''}>${col}</option>`).join("")}
            </select>
          </div>
          <div class="form-field full">
            <label>Description</label>
            <input id="f_desc" value="${c.description || ''}" />
          </div>
        </div>
      `,
      "Save",
      `Forms.submitEditCategory('${categoryId}')`
    );
  },

  async submitEditCategory(categoryId) {
    const c = getCategory(categoryId);
    if (!c) return;
    c.name = Forms.val("f_name");
    c.icon = Forms.val("f_icon");
    c.color = Forms.val("f_color");
    c.description = Forms.val("f_desc");
    if (window.__AURUM_LIVE__ && window.API) {
      try { await API.catalog.categories.update(categoryId, { name: c.name, icon: c.icon, color: c.color, description: c.description }); }  // ✅ FIX #3: was catId (undefined)
      catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    closeModal();
    showToast(`✓ ${c.name} updated`);
    Forms.manageCategories();
  },

  moveCategory(catId, dir) {
    const sorted = DATA.catalogCategories.sort((a,b)=>a.order-b.order);
    const idx = sorted.findIndex(c => c.id === catId);
    if (idx < 0) return;
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= sorted.length) return;
    [sorted[idx].order, sorted[newIdx].order] = [sorted[newIdx].order, sorted[idx].order];
    if (window.__AURUM_LIVE__ && window.API) {
      const order = sorted.map((c, i) => ({ id: c.id, sortOrder: i + 1 }));
      API.catalog.categories.reorder(order).catch(() => {});
    }
    Forms.manageCategories();
  },

  async deleteCategory(catId) {
    const c = getCategory(catId);
    if (!c) return;
    const products = productsByCategory(catId);
    if (products.length > 0) {
      alert(`Cannot delete "${c.name}" - ${products.length} product(s) still in this category. Move or delete them first.`);
      return;
    }
    if (!confirm(`Delete category "${c.name}"?`)) return;
    if (window.__AURUM_LIVE__ && window.API) {
      try { await API.catalog.categories.delete(catId); }
      catch (e) { showToast("✗ " + e.message); return; }
    }
    DATA.catalogCategories = DATA.catalogCategories.filter(x => x.id !== catId);
    showToast(`🗑 Category deleted`);
    Forms.manageCategories();
  },

  // ---------- New Invoice ----------
  _invoiceFiles: [],

  _handleInvoiceFiles(fileList) {
    if (!fileList || !fileList.length) return;
    const newFiles = Array.from(fileList).filter(f => f.type.startsWith("image/"));
    if (!newFiles.length) {
      showToast("Please select valid image files (JPG, PNG, WEBP)");
      return;
    }
    Forms._invoiceFiles = (Forms._invoiceFiles || []).concat(newFiles);
    Forms._renderInvoicePreviews();
  },

  _removeInvoiceFile(index) {
    if (!Forms._invoiceFiles) return;
    Forms._invoiceFiles.splice(index, 1);
    Forms._renderInvoicePreviews();
  },

  _renderInvoicePreviews() {
    const container = document.getElementById("invoice-preview-container");
    if (!container) return;
    const files = Forms._invoiceFiles || [];
    if (!files.length) {
      container.innerHTML = "";
      container.style.display = "none";
      return;
    }
    container.style.display = "grid";
    container.innerHTML = files.map((file, idx) => {
      const url = URL.createObjectURL(file);
      const sizeStr = file.size > 1024 * 1024
        ? (file.size / (1024 * 1024)).toFixed(1) + " MB"
        : (file.size / 1024).toFixed(0) + " KB";
      return `
        <div class="aurum-preview-card">
          <img src="${url}" class="aurum-preview-thumb" alt="${esc(file.name)}" />
          <button type="button" class="aurum-preview-remove" title="Remove image" onclick="Forms._removeInvoiceFile(${idx})">×</button>
          <div class="aurum-preview-info">
            <div class="aurum-preview-name" title="${esc(file.name)}">${esc(file.name)}</div>
            <div class="aurum-preview-size">${sizeStr}</div>
          </div>
        </div>
      `;
    }).join("");
  },

  _money2(n) {
    return "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },

  _dueFromTerms(issue, terms) {
    const days = /45/.test(terms || "") ? 45 : /30/.test(terms || "") ? 30 : /15/.test(terms || "") ? 15 : 0;
    const d = new Date((issue || new Date().toISOString().slice(0, 10)) + "T00:00:00");
    d.setDate(d.getDate() + days);
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  },

  _productKind(card) {
    const labels = card.labels || [];
    const kinds = ["ring", "pendant", "pendent", "necklace", "earring", "bracelet", "bangle", "chain"];
    const hit = labels.find(l => kinds.includes(String(l).toLowerCase()));
    return String(hit || labels[0] || "Jewelry").toUpperCase();
  },

  _blankInvoiceLine() {
    return { item: "", description: "", qty: 1, unit: "pcs", rate: 0, imageUrl: "", imageName: "", imageFile: null, imageFileId: "" };
  },

  _usableImageUrl(url) {
    const s = String(url || "");
    if (/^https?:\/\//i.test(s) || /^data:image\//i.test(s) || s.startsWith("blob:")) return s;
    return "";
  },

  _revokeLineBlob(line) {
    if (line?.imageUrl && String(line.imageUrl).startsWith("blob:")) URL.revokeObjectURL(line.imageUrl);
  },

  _revokeLineBlobs(lines) {
    (lines || []).forEach(line => Forms._revokeLineBlob(line));
  },

  _clientKeys(clientId) {
    const client = typeof clientById === "function" ? clientById(clientId) : null;
    const keys = new Set();
    [clientId, client?.id, client?.code, client?.name].forEach(v => {
      const s = String(v || "").trim().toLowerCase();
      if (!s) return;
      keys.add(s);
      const digits = s.replace(/^cl-/, "").replace(/^0+/, "");
      if (digits) keys.add(digits);
    });
    return keys;
  },

  _cardMatchesClient(card, clientId) {
    if (!card || card.archived || !clientId) return false;
    const keys = Forms._clientKeys(clientId);
    const vals = [card.clientId, card.clientCode, card.clientName];
    if (vals.some(v => {
      const s = String(v || "").trim().toLowerCase();
      if (!s) return false;
      if (keys.has(s)) return true;
      const digits = s.replace(/^cl-/, "").replace(/^0+/, "");
      return !!(digits && keys.has(digits));
    })) return true;
    const board = typeof getBoard === "function" ? getBoard(card.boardId) : null;
    return !!(board && board.clientId === clientId);
  },

  // One row per real order. Designer copies and production hand-offs of the
  // same order are the same piece, so they stay out of the list.
  _clientOrdersForInvoice(clientId) {
    const cards = (DATA.cards || []).filter(c => Forms._cardMatchesClient(c, clientId));
    const ids = new Set(cards.map(c => c.id));
    const dbIds = new Set(cards.map(c => c.dbId).filter(Boolean));
    return cards.filter(c => {
      if (c.sourceCardId && (ids.has(c.sourceCardId) || dbIds.has(c.sourceCardId))) return false;
      if (/-DES$|-PROD$/.test(String(c.id || ""))) {
        const src = c.sourceCardId || String(c.id).replace(/-DES$|-PROD$/, "");
        if (ids.has(src)) return false;
      }
      const marker = (c.labels || []).find(l => String(l).startsWith("handoff:"));
      if (marker) {
        const sourceDb = String(marker).slice("handoff:".length);
        if (cards.some(other => other !== c && (other.dbId === sourceDb || other.id === sourceDb))) return false;
      }
      return true;
    }).sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")) || String(a.title || "").localeCompare(String(b.title || "")));
  },

  _orderSummary(card) {
    const od = card.orderDetails || {};
    const bits = [
      card.id,
      od.metalType || (card.metal && card.metal !== "-" ? card.metal : ""),
      od.metalTone,
      od.stoneType || (card.diamondType && card.diamondType !== "-" ? card.diamondType : ""),
      od.stoneClarity,
      od.size || od.ringSize || (card.size && card.size !== "-" ? card.size : ""),
      od.weight || card.weight,
      card.description && card.description !== card.title ? card.description : "",
    ];
    const seen = new Set();
    return bits.map(v => String(v || "").trim()).filter(v => {
      if (!v || v === "-") return false;
      const key = v.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).join(" · ");
  },

  _lineFromOrder(card) {
    const price = Number(card.finalPrice || card.budget || 0);
    const imageUrl = Forms._usableImageUrl(card.coverImage);
    const summary = Forms._orderSummary(card);
    const title = card.title || card.id || "Order";
    return {
      orderId: card.id,
      item: Forms._productKind(card),
      description: summary && !summary.startsWith(title) ? `${title} · ${summary}` : (summary || title),
      qty: 1,
      unit: "pcs",
      rate: price > 0 ? price : 0,
      imageUrl,
      imageName: imageUrl ? title : "",
      imageFile: null,
      imageFileId: /^[0-9a-f-]{36}$/i.test(card.coverFileId || "") ? card.coverFileId : "",
    };
  },

  _clientProductLines(clientId) {
    const lines = Forms._clientOrdersForInvoice(clientId).map(c => Forms._lineFromOrder(c));
    return lines.length ? lines : [Forms._blankInvoiceLine()];
  },

  _onInvoiceClient() {
    const clientId = Forms.val("f_client");
    const client = typeof clientById === "function" ? clientById(clientId) : null;
    const terms = client?.terms || "Due on Receipt";
    const termsEl = document.getElementById("f_terms");
    if (termsEl) {
      const match = Array.from(termsEl.options).find(o => o.value === terms);
      termsEl.value = match ? terms : "Due on Receipt";
    }
    Forms._syncInvoiceDue();
    const search = document.getElementById("invOrderSearch");
    if (search) search.value = "";
    Forms._orderPickActive = 0;
    Forms._applyInvoiceLines();
  },

  _setInvoiceStart(mode) {
    Forms._invoiceStart = mode === "blank" ? "blank" : "orders";
    Forms._applyInvoiceLines();
  },

  _applyInvoiceLines() {
    const blank = Forms._invoiceStart === "blank";
    document.getElementById("invStartOrders")?.classList.toggle("active", !blank);
    document.getElementById("invStartBlank")?.classList.toggle("active", blank);
    const hint = document.getElementById("invStartHint");
    if (hint) {
      hint.textContent = blank
        ? "Blank invoice. None of this client's orders are listed. Add each product yourself. Amount is quantity × rate."
        : "Every order for this client is in the list. Search, select one, and it is added below. Select another and it stays with the rest.";
    }
    const pick = document.getElementById("invOrderPick");
    if (pick) pick.hidden = !!blank;
    Forms._revokeLineBlobs(Forms._invoiceLines);
    Forms._invoiceLines = blank ? [Forms._blankInvoiceLine()] : [];
    Forms._renderInvoiceLines();
    if (!blank) Forms._showClientOrders(true);
  },

  _syncInvoiceDue() {
    const due = document.getElementById("f_due");
    if (due) due.value = Forms._dueFromTerms(Forms.val("f_date"), Forms.val("f_terms"));
  },

  _readInvoiceLines() {
    const rows = document.querySelectorAll("#invLineBody .inv-line");
    const prev = Forms._invoiceLines || [];
    const lines = [];
    rows.forEach((tr, i) => {
      const old = prev[i] || {};
      lines.push({
        item: tr.querySelector("[data-f=item]")?.value?.trim() || "",
        description: tr.querySelector("[data-f=desc]")?.value?.trim() || "",
        qty: parseFloat(tr.querySelector("[data-f=qty]")?.value) || 0,
        unit: tr.querySelector("[data-f=unit]")?.value?.trim() || "pcs",
        rate: parseFloat(tr.querySelector("[data-f=rate]")?.value) || 0,
        imageUrl: old.imageUrl || "",
        imageName: old.imageName || "",
        imageFile: old.imageFile || null,
        imageFileId: old.imageFileId || "",
        orderId: old.orderId || "",
      });
    });
    Forms._invoiceLines = lines;
    rows.forEach((tr, i) => {
      const cell = tr.querySelector("[data-amt]");
      if (cell) cell.textContent = Forms._money2((lines[i].qty || 0) * (lines[i].rate || 0));
    });
    Forms._paintInvoiceTotals();
    return lines;
  },

  _invoicePhotoCell(line, i) {
    const src = Forms._usableImageUrl(line.imageUrl);
    return `<div class="inv-photo">
        <div class="inv-photo-wrap">
          <div class="inv-photo-pick" title="${src ? "Change this product photo" : "Add a photo for this product"}">
            ${src ? `<img src="${esc(src)}" alt="" />` : `<span class="inv-photo-plus">+</span>`}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onchange="Forms._setInvoiceLineImage(${i}, this)" />
          </div>
          ${src ? `<button type="button" class="inv-photo-clear" title="Remove photo" onclick="Forms._clearInvoiceLineImage(${i})">×</button>` : ""}
        </div>
      </div>`;
  },

  _setInvoiceLineImage(index, input) {
    const file = input?.files && input.files[0];
    if (!file) return;
    if (!file.type || !file.type.startsWith("image/")) {
      showToast("Choose a photo (JPG, PNG, or WEBP)");
      input.value = "";
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showToast("Photo must be 10 MB or smaller");
      input.value = "";
      return;
    }
    Forms._readInvoiceLines();
    const line = Forms._invoiceLines[index];
    if (!line) return;
    Forms._revokeLineBlob(line);
    line.imageFile = file;
    line.imageName = file.name || "Product photo";
    line.imageUrl = URL.createObjectURL(file);
    line.imageFileId = "";
    Forms._renderInvoiceLines();
  },

  _clearInvoiceLineImage(index) {
    Forms._readInvoiceLines();
    const line = Forms._invoiceLines[index];
    if (!line) return;
    Forms._revokeLineBlob(line);
    line.imageFile = null;
    line.imageName = "";
    line.imageUrl = "";
    line.imageFileId = "";
    Forms._renderInvoiceLines();
  },

  _bindOrderPicker() {
    if (Forms._orderPickerBound) return;
    Forms._orderPickerBound = true;
    document.addEventListener("mousedown", (e) => {
      const box = document.getElementById("invOrderPick");
      if (!box || box.hidden || box.contains(e.target)) return;
      const menu = document.getElementById("invOrderMenu");
      if (menu) menu.hidden = true;
    });
  },

  _showClientOrders(resetActive) {
    const menu = document.getElementById("invOrderMenu");
    const countEl = document.getElementById("invOrderCount");
    if (!menu || Forms._invoiceStart === "blank") return;
    const orders = Forms._clientOrdersForInvoice(Forms.val("f_client"));
    const q = String(document.getElementById("invOrderSearch")?.value || "").trim().toLowerCase();
    const added = new Set((Forms._invoiceLines || []).map(l => l.orderId).filter(Boolean));
    const rows = orders.filter(c => {
      if (!q) return true;
      const hay = [c.id, c.title, c.description, Forms._orderSummary(c), Forms._productKind(c)].join(" ").toLowerCase();
      return hay.includes(q);
    });
    Forms._orderPickRows = rows;
    if (resetActive) Forms._orderPickActive = 0;
    if (Forms._orderPickActive >= rows.length) Forms._orderPickActive = 0;
    if (countEl) {
      countEl.textContent = orders.length
        ? `${orders.length} order${orders.length === 1 ? "" : "s"} for this client. Select one to add it.`
        : "This client has no orders yet.";
    }
    menu.hidden = false;
    if (!rows.length) {
      menu.innerHTML = `<div class="inv-order-empty-list">${orders.length ? "No orders match that search." : "No orders are linked to this client yet."}</div>`;
      return;
    }
    menu.innerHTML = rows.map((c, i) => {
      const price = Number(c.finalPrice || c.budget || 0);
      const photo = Forms._usableImageUrl(c.coverImage);
      const onInvoice = added.has(c.id);
      return `<button type="button" class="inv-order-option${i === Forms._orderPickActive ? " active" : ""}${onInvoice ? " added" : ""}" onmousedown="event.preventDefault(); Forms._addClientOrder(${i})">
        ${photo ? `<img class="inv-order-thumb" src="${esc(photo)}" alt="" />` : `<span class="inv-order-thumb inv-order-thumb-empty">${esc((c.icon || "💎").slice(0, 2))}</span>`}
        <span class="inv-order-main">
          <span class="inv-order-title">${esc(c.title || c.id || "Order")}</span>
          <span class="inv-order-meta">${esc(Forms._orderSummary(c) || c.id || "")}</span>
        </span>
        <span class="inv-order-price">${onInvoice ? "Added" : (price > 0 ? Forms._money2(price) : "No price")}</span>
      </button>`;
    }).join("");
    menu.querySelector(".inv-order-option.active")?.scrollIntoView({ block: "nearest" });
  },

  _orderPickKey(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter") event.preventDefault();
    if (event.key === "Escape") {
      const menu = document.getElementById("invOrderMenu");
      if (menu) menu.hidden = true;
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Enter") return;
    Forms._showClientOrders(false);
    const total = (Forms._orderPickRows || []).length;
    if (!total) return;
    if (event.key === "ArrowDown") Forms._orderPickActive = Math.min((Forms._orderPickActive || 0) + 1, total - 1);
    if (event.key === "ArrowUp") Forms._orderPickActive = Math.max((Forms._orderPickActive || 0) - 1, 0);
    if (event.key === "Enter") {
      Forms._addClientOrder(Forms._orderPickActive || 0);
      return;
    }
    Forms._showClientOrders(false);
  },

  _addClientOrder(index) {
    const card = (Forms._orderPickRows || [])[index];
    if (!card) return;
    Forms._readInvoiceLines();
    Forms._invoiceLines = (Forms._invoiceLines || []).filter(l => l.orderId || l.item || l.description || Number(l.rate) || l.imageUrl);
    if ((Forms._invoiceLines || []).some(l => l.orderId && l.orderId === card.id)) {
      showToast("That order is already on this invoice");
      Forms._showClientOrders(false);
      return;
    }
    Forms._invoiceLines.push(Forms._lineFromOrder(card));
    Forms._renderInvoiceLines();
    Forms._showClientOrders(false);
  },

  _renderInvoiceLines() {
    const body = document.getElementById("invLineBody");
    if (!body) return;
    const lines = Forms._invoiceLines || [];
    if (!lines.length) {
      body.innerHTML = `<div class="inv-order-empty">Nothing added yet. Select an order above and it will show here.</div>`;
      Forms._paintInvoiceTotals();
      return;
    }
    body.innerHTML = lines.map((line, i) => `
      <div class="inv-line">
        <div class="inv-line-num">${i + 1}</div>
        ${Forms._invoicePhotoCell(line, i)}
        <label class="inv-line-item"><span>Item</span><input data-f="item" value="${esc(line.item || "")}" placeholder="RING" oninput="Forms._readInvoiceLines()" /></label>
        <label class="inv-line-desc"><span>Description</span><input data-f="desc" value="${esc(line.description || "")}" placeholder="Style name" oninput="Forms._readInvoiceLines()" /></label>
        <label class="inv-line-qty"><span>Qty</span><input data-f="qty" type="number" min="0" step="0.001" inputmode="decimal" value="${line.qty ?? 1}" oninput="Forms._readInvoiceLines()" /></label>
        <label class="inv-line-unit"><span>Unit</span><input data-f="unit" value="${esc(line.unit || "pcs")}" oninput="Forms._readInvoiceLines()" /></label>
        <label class="inv-line-rate"><span>Rate</span><input data-f="rate" type="number" min="0" step="0.01" inputmode="decimal" value="${line.rate || ""}" placeholder="0.00" oninput="Forms._readInvoiceLines()" /></label>
        <div class="inv-line-amt"><span>Amount</span><strong class="amt" data-amt>${Forms._money2((line.qty || 0) * (line.rate || 0))}</strong></div>
        <button type="button" class="btn btn-sm inv-line-remove" title="Remove" onclick="Forms._removeInvoiceLine(${i})">×</button>
      </div>`).join("");
    Forms._paintInvoiceTotals();
  },

  _paintInvoiceTotals() {
    const seq = (Forms._taxSeq = (Forms._taxSeq || 0) + 1);
    const box = document.getElementById("invTotals");
    if (!box) return;
    const lines = Forms._invoiceLines || [];
    const subtotal = Math.round(lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.rate) || 0), 0) * 100) / 100;
    const shipping = Math.round((parseFloat(document.getElementById("f_shipping")?.value) || 0) * 100) / 100;
    const clientId = Forms.val("f_client");
    const cl = typeof clientById === "function" ? clientById(clientId) : null;
    const state = String(cl?.state || "").trim().toUpperCase();
    const needsQuote = !!(window.__AURUM_LIVE__ && window.API?.commerce?.taxQuote && state.length >= 2);
    const paint = (stateTax, localTax, settled) => {
      if (seq !== Forms._taxSeq || !document.getElementById("invTotals")) return;
      const total = Math.round((subtotal + shipping + stateTax + localTax) * 100) / 100;
      Forms._invoiceTax = { clientId, subtotal, shipping, stateTax, localTax, settled: !!settled, failed: false };
      const taxRows = window.__AURUM_LIVE__
        ? `<div><span>State sales tax</span><span>${Forms._money2(stateTax)}</span></div>
           <div><span>Local sales tax</span><span>${Forms._money2(localTax)}</span></div>`
        : "";
      document.getElementById("invTotals").innerHTML = `
        <div><span>Sub Total</span><span>${Forms._money2(subtotal)}</span></div>
        <div><span>Shipping charge</span><span>${Forms._money2(shipping)}</span></div>
        ${taxRows}
        <div class="grand"><span>Total</span><span>${Forms._money2(total)}</span></div>
        <div class="grand"><span>Balance Due</span><span>${Forms._money2(total)}</span></div>`;
    };
    const cached = Forms._invoiceTax;
    const same = cached && cached.settled && !cached.failed && cached.clientId === clientId
      && Math.abs(cached.subtotal - subtotal) < 0.001
      && Math.abs(cached.shipping - shipping) < 0.001;
    if (same || !needsQuote) {
      paint(same ? cached.stateTax : 0, same ? cached.localTax : 0, true);
      Forms._taxWait = null;
      return;
    }
    document.getElementById("invTotals").innerHTML = `
      <div><span>Sub Total</span><span>${Forms._money2(subtotal)}</span></div>
      <div><span>Shipping charge</span><span>${Forms._money2(shipping)}</span></div>
      <div><span>State sales tax</span><span>…</span></div>
      <div><span>Local sales tax</span><span>…</span></div>
      <div class="grand"><span>Total</span><span>…</span></div>`;
    Forms._invoiceTax = { clientId, subtotal, shipping, stateTax: 0, localTax: 0, settled: false, failed: false };
    const wait = API.commerce.taxQuote({
      state: state.slice(0, 2),
      postal: String(cl?.postal || ""),
      amount: subtotal,
      shipping,
    }).then((tax) => {
      paint(Number(tax?.stateTax) || 0, Number(tax?.localTax) || 0, true);
    }).catch(() => {
      if (seq !== Forms._taxSeq) return;
      Forms._invoiceTax = { clientId, subtotal, shipping, stateTax: 0, localTax: 0, settled: false, failed: true };
    });
    Forms._taxWait = wait;
  },

  async _waitForInvoiceTax() {
    let guard = 0;
    while (Forms._taxWait && guard < 5) {
      const pending = Forms._taxWait;
      try { await pending; } catch (e) {}
      guard += 1;
      if (Forms._taxWait === pending) {
        Forms._taxWait = null;
        break;
      }
    }
  },

  _addInvoiceLine() {
    Forms._readInvoiceLines();
    Forms._invoiceLines.push(Forms._blankInvoiceLine());
    Forms._renderInvoiceLines();
  },

  _removeInvoiceLine(index) {
    Forms._readInvoiceLines();
    const [removed] = Forms._invoiceLines.splice(index, 1);
    Forms._revokeLineBlob(removed);
    if (!Forms._invoiceLines.length && Forms._invoiceStart !== "orders") Forms._invoiceLines.push(Forms._blankInvoiceLine());
    Forms._renderInvoiceLines();
  },

  _resolveClientId(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    const clients = DATA.clients || [];
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const direct = clients.find(c => c.id === s);
    if (direct && uuid.test(direct.id)) return direct.id;
    if (uuid.test(s)) return s;
    const demo = /^c(\d+)$/i.exec(s);
    const code = demo ? `CL-${String(demo[1]).padStart(3, "0")}` : s;
    const byCode = clients.find(c => c.code === code);
    if (byCode) return byCode.id;
    const label = document.getElementById("f_client")?.selectedOptions?.[0]?.text || "";
    const name = label.replace(/\s*\([^)]*\)\s*$/, "").trim();
    const byName = clients.find(c => c.name === name || c.code === name);
    return byName?.id || s;
  },

  async _invoiceDraft() {
    const lines = Forms._readInvoiceLines().filter(l => (l.item || l.description) && l.qty > 0 && l.rate > 0);
    if (!lines.length) {
      showToast("Add at least one product with a quantity and price");
      return null;
    }
    const clientId = Forms._resolveClientId(Forms.val("f_client"));
    if (!clientId) { showToast("Choose a client"); return null; }
    const subtotal = Math.round(lines.reduce((s, l) => s + l.qty * l.rate, 0) * 100) / 100;
    const shipping = Math.round((parseFloat(Forms.val("f_shipping")) || 0) * 100) / 100;
    await Forms._waitForInvoiceTax();
    const cl = typeof clientById === "function" ? clientById(clientId) : null;
    const state = String(cl?.state || "").trim().toUpperCase();
    const needsQuote = !!(window.__AURUM_LIVE__ && window.API?.commerce?.taxQuote && state.length >= 2);
    const formClient = Forms.val("f_client");
    let tax = Forms._invoiceTax;
    let taxMatches = tax && tax.settled && !tax.failed
      && (tax.clientId === clientId || tax.clientId === formClient)
      && Math.abs(tax.subtotal - subtotal) < 0.001
      && Math.abs(tax.shipping - shipping) < 0.001;
    if (needsQuote && !taxMatches) {
      try {
        const quoted = await API.commerce.taxQuote({
          state: state.slice(0, 2),
          postal: String(cl?.postal || ""),
          amount: subtotal,
          shipping,
        });
        tax = {
          clientId: formClient,
          subtotal,
          shipping,
          stateTax: Number(quoted?.stateTax) || 0,
          localTax: Number(quoted?.localTax) || 0,
          settled: true,
          failed: false,
        };
        Forms._invoiceTax = tax;
        taxMatches = true;
        Forms._paintInvoiceTotals();
      } catch (e) {
        showToast("Sales tax is not ready yet. Wait a moment, then save again.");
        return null;
      }
    }
    const stateTax = taxMatches ? Math.round((Number(tax.stateTax) || 0) * 100) / 100 : 0;
    const localTax = taxMatches ? Math.round((Number(tax.localTax) || 0) * 100) / 100 : 0;
    const amount = Math.round((subtotal + shipping + stateTax + localTax) * 100) / 100;
    return {
      clientId,
      date: Forms.val("f_date"),
      dueDate: Forms.val("f_due"),
      terms: Forms.val("f_terms") || "Due on Receipt",
      po: (Forms.val("f_po") || "").trim(),
      notes: Forms.val("f_notes") || "",
      shipping,
      subtotal,
      stateTax,
      localTax,
      amount,
      lines,
    };
  },

  async _lineImageForPrint(line) {
    if (line.imageFile) return Forms._imageToDataUrl(line.imageFile, 640);
    return Forms._usableImageUrl(line.imageUrl);
  },

  async previewInvoice() {
    const draft = await Forms._invoiceDraft();
    if (!draft) return;
    const cl = typeof clientById === "function" ? clientById(draft.clientId) : null;
    const lines = [];
    for (const l of draft.lines) {
      lines.push({
        item: l.item || "Item",
        description: l.description,
        quantity: l.qty,
        unit: l.unit || "pcs",
        rate: l.rate,
        total: Math.round(l.qty * l.rate * 100) / 100,
        image: await Forms._lineImageForPrint(l),
      });
    }
    const model = Exporter.invoiceFromRecord({
      id: "DRAFT",
      clientId: draft.clientId,
      clientName: cl?.name || "",
      date: draft.date,
      dueDate: draft.dueDate,
      termsLabel: draft.terms,
      poNumber: draft.po,
      notes: draft.notes,
      shipping: draft.shipping,
      stateTax: draft.stateTax,
      localTax: draft.localTax,
      amount: draft.amount,
      paid: 0,
      lines,
    });
    Exporter.print("Invoice draft", Exporter.invoiceHtml(model), { bare: true });
  },

  newInvoice(preselectId) {
    Forms._revokeLineBlobs(Forms._invoiceLines);
    Forms._invoiceStart = "orders";
    Forms._invoiceFiles = [];
    const clientOpts = DATA.clients.map(c => `<option value="${c.id}" ${c.id === preselectId ? "selected" : ""}>${clientLabel(c.id)} (${c.tier})</option>`).join("");
    const todayStr = new Date().toISOString().slice(0, 10);
    const firstId = preselectId || DATA.clients[0]?.id || "";
    const first = typeof clientById === "function" ? clientById(firstId) : null;
    const terms = first?.terms || "Due on Receipt";
    const termChoices = ["Due on Receipt", "Advance only", "Net 15", "Net 30", "Net 45"];
    if (terms && !termChoices.includes(terms)) termChoices.push(terms);
    const defaultDue = Forms._dueFromTerms(todayStr, terms);
    Forms._invoiceLines = [];

    Forms.open(
      "New Invoice",
      "One invoice for this client, with every product, quantity, and price",
      `
        <div class="form-grid inv-form">
          <div class="form-field full">
            <label>Client *</label>
            <select id="f_client" required onchange="Forms._onInvoiceClient()">${clientOpts}</select>
          </div>
          <div class="form-field">
            <label>Invoice Date</label>
            <input id="f_date" type="date" value="${todayStr}" required onchange="Forms._syncInvoiceDue()" />
          </div>
          <div class="form-field">
            <label>Due Date *</label>
            <input id="f_due" type="date" value="${defaultDue}" required />
          </div>
          <div class="form-field">
            <label>Terms</label>
            <select id="f_terms" onchange="Forms._syncInvoiceDue()">
              ${termChoices.map(t => `<option ${t === terms ? "selected" : ""}>${esc(t)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label>P.O.#</label>
            <input id="f_po" type="text" placeholder="Optional" />
          </div>

          <div class="form-field full">
            <label>Products</label>
            <div class="chip-group inv-start">
              <button type="button" id="invStartOrders" class="chip active" onclick="Forms._setInvoiceStart('orders')">From this client's orders</button>
              <button type="button" id="invStartBlank" class="chip" onclick="Forms._setInvoiceStart('blank')">Blank invoice</button>
            </div>
            <div id="invStartHint" class="inv-start-hint">Every order for this client is in the list. Search, select one, and it is added below. Select another and it stays with the rest.</div>
            <div id="invOrderPick" class="inv-order-pick">
              <div id="invOrderCount" class="inv-order-count"></div>
              <input id="invOrderSearch" type="search" placeholder="Search orders, then select one to add" autocomplete="off" onfocus="Forms._showClientOrders(false)" oninput="Forms._showClientOrders(true)" onkeydown="Forms._orderPickKey(event)" />
              <div id="invOrderMenu" class="inv-order-menu" hidden></div>
            </div>
            <div class="inv-lines">
              <div class="inv-editor">
                <div class="inv-head">
                  <span>#</span><span>Photo</span><span>Item</span><span>Description</span><span>Qty</span><span>Unit</span><span>Rate</span><span>Amount</span><span></span>
                </div>
                <div id="invLineBody"></div>
              </div>
            </div>
            <button type="button" class="btn btn-sm inv-add-product" onclick="Forms._addInvoiceLine()">+ Add product</button>
          </div>

          <div class="form-field">
            <label>Shipping charge ($)</label>
            <input id="f_shipping" type="number" min="0" step="0.01" value="0" oninput="Forms._paintInvoiceTotals()" />
          </div>
          <div class="form-field">
            <div id="invTotals" class="inv-totals"></div>
          </div>

          <div class="form-field full">
            <label>Design Photos &amp; Attachments</label>
            <div class="aurum-dropzone" id="invoiceDropzone" onclick="document.getElementById('f_invoice_files').click()">
              <div class="aurum-dropzone-icon">📷</div>
              <div class="aurum-dropzone-title">Click to upload or drag &amp; drop design photos</div>
              <div class="aurum-dropzone-sub">Supports JPG, PNG, WEBP (Up to 10MB each)</div>
              <input type="file" id="f_invoice_files" multiple accept="image/*" style="display:none;" onchange="Forms._handleInvoiceFiles(this.files)" />
            </div>
            <div id="invoice-preview-container" class="aurum-preview-grid" style="display:none;"></div>
          </div>

          <div class="form-field full">
            <label>Notes</label>
            <textarea id="f_notes" rows="2" placeholder="Optional note printed on the invoice"></textarea>
          </div>
          <div class="form-field full">
            <button type="button" class="btn" onclick="Forms.previewInvoice()">Preview PDF</button>
          </div>
        </div>
      `,
      "Create Invoice",
      "Forms.submitInvoice"
    );
    setTimeout(() => {
      Forms._bindOrderPicker();
      Forms._renderInvoiceLines();
      Forms._showClientOrders(true);
    }, 0);

    // Setup drag and drop events on dropzone
    setTimeout(() => {
      const dropzone = document.getElementById("invoiceDropzone");
      if (dropzone) {
        ["dragenter", "dragover"].forEach(evt => {
          dropzone.addEventListener(evt, e => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.classList.add("dragover");
          });
        });
        ["dragleave", "drop"].forEach(evt => {
          dropzone.addEventListener(evt, e => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.classList.remove("dragover");
          });
        });
        dropzone.addEventListener("drop", e => {
          if (e.dataTransfer && e.dataTransfer.files) {
            Forms._handleInvoiceFiles(e.dataTransfer.files);
          }
        });
      }
    }, 50);
  },

  async _uploadInvoicePhotos(invoiceId, files) {
    const names = [];
    const urls = [];
    const failed = [];
    for (const file of files) {
      try {
        const uploaded = await API.files.upload({
          file,
          ownerType: "invoice",
          ownerId: invoiceId,
          visibility: "private",
        });
        if (uploaded?.url) {
          names.push(uploaded.filename || file.name);
          urls.push(uploaded.url);
        } else {
          failed.push(file.name || "image");
        }
      } catch (err) {
        console.error("[invoice photo]", file.name, err);
        failed.push(file.name || "image");
      }
    }
    return { names, urls, failed };
  },

  _savedInvoiceLines(lines, images) {
    return lines.map((l, i) => ({
      item: l.item || "Item",
      description: l.description || "",
      quantity: l.qty,
      unit: l.unit || "pcs",
      rate: l.rate,
      total: Math.round(l.qty * l.rate * 100) / 100,
      image: (images && images[i]) || "",
    }));
  },

  async _saveLinePhotos(invoiceId, lines) {
    const urls = [];
    const ids = [];
    const failed = [];
    for (const line of lines) {
      if (line.imageFile && window.API?.files?.upload) {
        try {
          const uploaded = await API.files.upload({
            file: line.imageFile,
            ownerType: "invoice",
            ownerId: invoiceId,
            visibility: "private",
          });
          if (uploaded?.url) {
            urls.push(uploaded.url);
            ids.push(uploaded.id || "");
          } else {
            urls.push("");
            ids.push("");
            failed.push(line.imageName || "photo");
          }
        } catch (err) {
          console.error("[invoice line photo]", line.imageName, err);
          urls.push("");
          ids.push("");
          failed.push(line.imageName || "photo");
        }
      } else if (/^https?:\/\//i.test(line.imageUrl || "")) {
        urls.push(line.imageUrl);
        ids.push(/^[0-9a-f-]{36}$/i.test(line.imageFileId || "") ? line.imageFileId : "");
      } else {
        urls.push("");
        ids.push("");
      }
    }
    const uploadedOne = lines.some(line => line.imageFile);
    if (uploadedOne && window.API?.invoices?.update) {
      try {
        await API.invoices.update(invoiceId, { line_images: urls, line_image_ids: ids });
      } catch (err) {
        console.error("[invoice line photo]", err);
        failed.push("could not attach the product photo");
      }
    }
    return { urls, ids, failed };
  },

  async submitInvoice() {
    const draft = await Forms._invoiceDraft();
    if (!draft) return;
    const client = clientById(draft.clientId);
    const clientId = draft.clientId;
    const amount = draft.amount;
    const notes = draft.notes;
    const description = draft.lines.map(l => [l.item, l.description].filter(Boolean).join(" ")).join("; ");
    const items = draft.lines.reduce((s, l) => s + (Number(l.qty) || 0), 0);

    const invoiceFiles = Forms._invoiceFiles || [];

    let createdInvoiceId = null;

    if (window.__AURUM_LIVE__ && window.API) {
      try {
        const row = await API.invoices.create({
          client_id: clientId,
          issue_date: draft.date || undefined,
          due_date: draft.dueDate,
          amount,
          shipping: draft.shipping,
          po_number: draft.po || undefined,
          terms: draft.terms || undefined,
          notes: notes || undefined,
          lines: draft.lines.map(l => ({
            item: l.item,
            description: l.description,
            quantity: l.qty,
            unit: l.unit || "pcs",
            rate: l.rate,
            image_url: (!l.imageFile && /^https?:\/\//i.test(l.imageUrl || "")) ? l.imageUrl : undefined,
            image_file_id: (!l.imageFile && /^[0-9a-f-]{36}$/i.test(l.imageFileId || "")) ? l.imageFileId : undefined,
          })),
        });
        let invoicePhotoNames = [];
        let invoicePhotoUrls = [];
        let photoFailures = [];
        if (invoiceFiles.length && row.id && window.API.files?.upload) {
          const photos = await Forms._uploadInvoicePhotos(row.id, invoiceFiles);
          invoicePhotoNames = photos.names;
          invoicePhotoUrls = photos.urls;
          photoFailures = photos.failed;
        }
        const linePhotos = row.id ? await Forms._saveLinePhotos(row.id, draft.lines) : { urls: [], failed: [] };
        photoFailures = photoFailures.concat(linePhotos.failed || []);
        const savedLines = Forms._savedInvoiceLines(draft.lines, linePhotos.urls);
        createdInvoiceId = row.invoice_number;
        DATA.invoices.push({
          id: row.invoice_number,
          dbId: row.id,
          clientId: row.client_id,
          clientName: row.client?.name || client?.name || "",
          date: row.issue_date,
          dueDate: row.due_date,
          amount: Number(row.amount),
          paid: Number(row.paid) || 0,
          status: row.status,
          items,
          description,
          notes,
          shipping: draft.shipping,
          poNumber: draft.po,
          termsLabel: draft.terms,
          subtotal: Number(row.subtotal) || draft.subtotal,
          stateTax: Number(row.state_tax) || 0,
          localTax: Number(row.local_tax) || 0,
          lines: savedLines,
          invoicePhotoNames,
          invoicePhotoUrls
        });
        if (client) client.outstanding += Number(row.amount) || amount;
        closeModal();
        showToast(photoFailures.length
          ? `Invoice ${row.invoice_number} saved, but a photo was not saved: ${photoFailures.join(", ")}`
          : `✓ Invoice ${row.invoice_number} created successfully`);
        AppState.refresh();
        if (createdInvoiceId) {
          setTimeout(() => Finance.viewInvoice(createdInvoiceId), 250);
        }
      } catch (e) {
        showToast("✗ " + e.message);
      }
      return;
    }

    const invoicePhotoNames = invoiceFiles.map(file => file.name);
    const invoicePhotoUrls = await Promise.all(invoiceFiles.map(file => Forms._imageToDataUrl(file)));
    const localImages = [];
    for (const line of draft.lines) localImages.push(await Forms._lineImageForPrint(line));
    const savedLines = Forms._savedInvoiceLines(draft.lines, localImages);

    const nextNum = String(DATA.invoices.length + 40).padStart(4, "0");
    createdInvoiceId = "INV-2026-" + nextNum;
    const inv = {
      id: createdInvoiceId,
      clientId,
      clientName: client?.name || "",
      date: draft.date,
      dueDate: draft.dueDate,
      amount,
      paid: 0,
      status: "unpaid",
      items,
      description,
      notes,
      shipping: draft.shipping,
      poNumber: draft.po,
      termsLabel: draft.terms,
      subtotal: draft.subtotal,
      lines: savedLines,
      invoicePhotoNames,
      invoicePhotoUrls
    };
    DATA.invoices.push(inv);
    if (client) client.outstanding += amount;
    closeModal();
    showToast(`✓ Invoice ${inv.id} created successfully`);
    AppState.refresh();
    setTimeout(() => Finance.viewInvoice(createdInvoiceId), 250);
  },
  // Downscale to max 1200px and re-encode as JPEG so several designs fit in memory.
  _imageToDataUrl(file, max = 1200) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onerror = () => resolve("");
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(reader.result);
        img.onload = () => {
          let { width, height } = img;
          if (width > max || height > max) {
            const s = max / Math.max(width, height);
            width = Math.round(width * s); height = Math.round(height * s);
          }
          const canvas = document.createElement("canvas");
          canvas.width = width; canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.85));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  },

  async downloadInvoicePDFPreview() {
  
  const win = window.open("", "_blank");
if (!win) {
  showToast("Popup blocked.");
  return;
}
const previewImages = Array.from(document.getElementById("invoicePhoto")?.files || [])
  .filter(f => f.type.startsWith("image/"));
const previewDesignUrls = await Promise.all(previewImages.map(f => Forms._imageToDataUrl(f)));
const client =
  document.getElementById("f_client")?.selectedOptions[0]?.text || "";

const invoiceDate =
  document.getElementById("f_date")?.value || "";

const dueDate =
  document.getElementById("f_due")?.value || "";

const qty =
  document.getElementById("f_items")?.value || "1";
const description =
    document.getElementById("f_description")?.value || "Jewellery Order";
const total = document.getElementById("f_amount")?.value || "";
const notes = document.getElementById("invoiceNotes")?.value || "";
const year = new Date().getFullYear();

let invoiceCounter =
  Number(localStorage.getItem("invoiceCounter") || "0");

invoiceCounter++;

localStorage.setItem("invoiceCounter", invoiceCounter);

const invoiceNo =
  `INV-${year}-${String(invoiceCounter).padStart(4, "0")}`;

win.document.write(`
<html>
<head>
<title>Invoice</title>

<style>
body{
    font-family:Arial;
    padding:40px;
}

table{
    width:100%;
    border-collapse:collapse;
    margin-top:20px;
}

th,td{
    border:1px solid #ccc;
    padding:10px;
}

h1{
    text-align:center;
}
${Exporter.DESIGN_CSS}
</style>

</head>

<body>

<h1>INVOICE</h1>

<hr>

<p><b>Invoice No :</b> ${invoiceNo}</p>

<p><b>Client :</b> ${client}</p>

<p><b>Invoice Date :</b> ${invoiceDate}</p>

<p><b>Due Date :</b> ${dueDate}</p>

<table>

<tr>

<th>Description</th>

<th>Qty</th>

<th>Rate</th>

<th>Total</th>

<th>Design</th>

</tr>
<tr>

<td>${description}</td>

<td>${qty}</td>

<td>${Number(total).toLocaleString("en-US", {
  style: "currency",
  currency: "USD"
})}</td>

<td>${Number(total).toLocaleString("en-US", {
  style: "currency",
  currency: "USD"
})}</td>

<td>${Exporter.designCell(previewDesignUrls)}</td>

</tr>
</table>
<br>

<b>Notes</b>

<p>${notes}</p>

${Exporter.DESIGN_LIGHTBOX}

<script>

window.onload=function(){

window.print();

}

<\/script>

</body>

</html>
`);

win.document.close();
},

downloadInvoiceJPGPreview() {
  const files = Array.from(document.getElementById("invoicePhoto")?.files || []);
  if (!files.length) {
    showToast("Please upload at least one invoice image first");
    return;
  }

  const imageFiles = files.filter(file => file.type.startsWith("image/"));
  if (!imageFiles.length) {
    showToast("No image found to download");
    return;
  }

  imageFiles.forEach(file => {
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name || "invoice-image.jpg";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  showToast("Invoice image download started");
},

shareInvoicePreview() {
  const files = Array.from(document.getElementById("invoicePhoto")?.files || []);
  if (!files.length) {
    showToast("Please upload at least one invoice image first");
    return;
  }

  const imageFiles = files.filter(file => file.type.startsWith("image/"));
  if (!imageFiles.length) {
    showToast("No image available to share");
    return;
  }

  if (navigator.share && navigator.canShare && navigator.canShare({ files: imageFiles })) {
    navigator.share({
      title: "Invoice",
      text: "Sharing invoice image(s)",
      files: imageFiles
    }).catch(() => {});
    return;
  }

  const fileNames = imageFiles.map(f => f.name).join(", ");
  navigator.clipboard.writeText(fileNames)
    .then(() => showToast("Share not supported here. File names copied instead."))
    .catch(() => showToast("Share not supported on this device/browser"));
},

  // ---------- Record Payment ----------
  _paymentProofFiles: [],

  _handlePaymentFiles(fileList) {
    if (!fileList || !fileList.length) return;
    const newFiles = Array.from(fileList).filter(f => f.type.startsWith("image/") || f.type === "application/pdf" || f.name.endsWith(".pdf"));
    if (!newFiles.length) {
      showToast("Please select valid image or PDF files");
      return;
    }
    Forms._paymentProofFiles = (Forms._paymentProofFiles || []).concat(newFiles);
    Forms._renderPaymentPreviews();
  },

  _removePaymentFile(index) {
    if (!Forms._paymentProofFiles) return;
    Forms._paymentProofFiles.splice(index, 1);
    Forms._renderPaymentPreviews();
  },

  _renderPaymentPreviews() {
    const container = document.getElementById("payment-preview-container");
    if (!container) return;
    const files = Forms._paymentProofFiles || [];
    if (!files.length) {
      container.innerHTML = "";
      container.style.display = "none";
      return;
    }
    container.style.display = "grid";
    container.innerHTML = files.map((file, idx) => {
      const isPdf = file.type === "application/pdf" || file.name.endsWith(".pdf");
      const url = isPdf ? "" : URL.createObjectURL(file);
      const sizeStr = file.size > 1024 * 1024
        ? (file.size / (1024 * 1024)).toFixed(1) + " MB"
        : (file.size / 1024).toFixed(0) + " KB";
      return `
        <div class="aurum-preview-card">
          ${isPdf ? `<div style="height:85px;display:flex;align-items:center;justify-content:center;background:#f8fafc;font-size:28px;">📄</div>` : `<img src="${url}" class="aurum-preview-thumb" alt="${esc(file.name)}" />`}
          <button type="button" class="aurum-preview-remove" title="Remove attachment" onclick="Forms._removePaymentFile(${idx})">×</button>
          <div class="aurum-preview-info">
            <div class="aurum-preview-name" title="${esc(file.name)}">${esc(file.name)}</div>
            <div class="aurum-preview-size">${sizeStr}</div>
          </div>
        </div>
      `;
    }).join("");
  },

  _onPaymentInvoiceChange(invId) {
    const sel = DATA.invoices.find(i => i.id === invId);
    if (sel) {
      const bal = Math.max(0, (sel.amount || 0) - (sel.paid || 0));
      const amtEl = document.getElementById("f_amount");
      if (amtEl) amtEl.value = bal;
      const balChip = document.getElementById("f_balance_info");
      if (balChip) balChip.innerHTML = `Balance due: <strong>${inr(bal)}</strong> (Total: ${inr(sel.amount)})`;
    }
  },

  newPayment(presetInvoiceId = null) {
    Forms._paymentProofFiles = [];
    const unpaidInvs = DATA.invoices.filter(i => (i.amount || 0) > (i.paid || 0));
    const targetInv = presetInvoiceId ? DATA.invoices.find(i => i.id === presetInvoiceId) : unpaidInvs[0];
    const initialBal = targetInv ? Math.max(0, (targetInv.amount || 0) - (targetInv.paid || 0)) : "";
    const todayStr = new Date().toISOString().slice(0, 10);
    const invOpts = unpaidInvs.map(i =>
      `<option value="${i.id}" ${presetInvoiceId && i.id === presetInvoiceId ? "selected" : ""}>${i.id} - ${i.clientName} - Balance ${inr(i.amount - i.paid)}</option>`
    ).join("");

    Forms.open(
      "Record Payment",
      "Log a payment received against an invoice",
      `
        <div class="form-grid">
          <div class="form-field full">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
              <label style="margin:0;">Invoice *</label>
              <span id="f_balance_info" style="font-size:11.5px;color:var(--color-primary);">
                ${targetInv ? `Balance due: <strong>${inr(initialBal)}</strong> (Total: ${inr(targetInv.amount)})` : ""}
              </span>
            </div>
            <select id="f_invoice" required onchange="Forms._onPaymentInvoiceChange(this.value)">${invOpts}</select>
          </div>

          <div class="form-field">
            <label>Payment Date *</label>
            <input id="f_date" type="date" value="${todayStr}" required />
          </div>

          <div class="form-field">
            <label>Payment Mode *</label>
            <select id="f_mode">
              <option value="Bank Transfer">🏦 Bank Transfer</option>
              <option value="UPI">📱 UPI</option>
              <option value="Cash">💵 Cash</option>
              <option value="Cheque">📝 Cheque</option>
              <option value="Card">💳 Card</option>
              <option value="Online Gateway">🌐 Online Gateway</option>
            </select>
          </div>

          <div class="form-field">
            <label>Amount ($) *</label>
            <input id="f_amount" type="number" value="${initialBal}" placeholder="e.g. 50000" required />
          </div>

          <div class="form-field">
            <label>Reference / UTR / Cheque No.</label>
            <input id="f_reference" type="text" placeholder="e.g. UTR-98234123" />
          </div>

          <div class="form-field full">
            <label>Payment Proof / Receipt Screenshot</label>
            <div class="aurum-dropzone" id="paymentDropzone" onclick="document.getElementById('paymentProof').click()">
              <div class="aurum-dropzone-icon">🧾</div>
              <div class="aurum-dropzone-title">Click to upload or drag &amp; drop payment screenshot / receipt</div>
              <div class="aurum-dropzone-sub">Supports JPG, PNG, WEBP, PDF (Up to 10MB)</div>
              <input type="file" id="paymentProof" multiple accept="image/*,.pdf" style="display:none;" onchange="Forms._handlePaymentFiles(this.files)" />
            </div>
            <div id="payment-preview-container" class="aurum-preview-grid" style="display:none;"></div>
          </div>

          <div class="form-field full">
            <label>Notes &amp; Remarks</label>
            <textarea id="paymentNotes" rows="3" placeholder="Add notes about this payment..."></textarea>
          </div>
        </div>
      `,
      "Record Payment",
      "Forms.submitPayment"
    );

    // Setup drag and drop events on dropzone
    setTimeout(() => {
      const dropzone = document.getElementById("paymentDropzone");
      if (dropzone) {
        ["dragenter", "dragover"].forEach(evt => {
          dropzone.addEventListener(evt, e => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.classList.add("dragover");
          });
        });
        ["dragleave", "drop"].forEach(evt => {
          dropzone.addEventListener(evt, e => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.classList.remove("dragover");
          });
        });
        dropzone.addEventListener("drop", e => {
          if (e.dataTransfer && e.dataTransfer.files) {
            Forms._handlePaymentFiles(e.dataTransfer.files);
          }
        });
      }
    }, 50);
  },

  async submitPayment() {
    const invId = Forms.val("f_invoice");
    const inv = DATA.invoices.find(i => i.id === invId);
    const amount = parseFloat(Forms.val("f_amount"));
    const notes = document.getElementById("paymentNotes")?.value?.trim() || "";
    const reference = Forms.val("f_reference")?.trim() || "";
    if (!inv) { closeModal(); return; }

    const paymentFiles = Forms._paymentProofFiles || [];
    const imageFiles = paymentFiles.filter(f => f.type.startsWith("image/"));
    const proofUrls = await Promise.all(imageFiles.map(f => Forms._imageToDataUrl(f)));

    const modeMap = {
      "Cash": "cash", "Bank Transfer": "bank_transfer", "UPI": "upi",
      "Cheque": "cheque", "Card": "card", "Online Gateway": "online_gateway",
    };
    const modeLabel = Forms.val("f_mode");

    if (window.__AURUM_LIVE__ && window.API && inv.dbId) {
      try {
        const res = await API.invoices.recordPayment(inv.dbId, {
          amount,
          mode: modeMap[modeLabel] || "bank_transfer",
          paid_at: Forms.val("f_date") ? new Date(Forms.val("f_date")).toISOString() : undefined,
        });
        DATA.payments.push({
          id: res.payment?.receipt_number || res.payment?.id?.slice(0, 8) || "PAY-NEW",
          date: Forms.val("f_date"), clientId: inv.clientId, clientName: inv.clientName,
          amount, mode: modeLabel, invoice: invId, reference, notes, screenshots: proofUrls,
        });
        inv.paid = res.newPaid;
        inv.status = res.newStatus;
        const cl = clientById(inv.clientId);
        if (cl) {
          cl.outstanding = Math.max(0, cl.outstanding - amount);
          if (cl.status === "credit-hold" && cl.outstanding <= cl.creditLimit) cl.status = "active";
        }
        closeModal();
        showToast(`✓ Payment of ${inr(amount)} recorded successfully`);
        AppState.refresh();
      } catch (e) { showToast("✗ " + e.message); }
      return;
    }

    const p = {
      id: "PAY-" + String(DATA.payments.length + 1).padStart(3, "0"),
      date: Forms.val("f_date"),
      clientId: inv.clientId,
      clientName: inv.clientName,
      amount,
      mode: modeLabel,
      invoice: invId,
      reference,
      notes,
      screenshots: proofUrls,
      status: "Approved",
    };
    DATA.payments.push(p);

    inv.paid = (inv.paid || 0) + amount;
    if (inv.paid >= inv.amount) {
      inv.status = "paid";
    } else if (inv.paid > 0) {
      inv.status = "partial";
    }

    const cl = clientById(inv.clientId);
    if (cl) {
      cl.outstanding = Math.max(0, cl.outstanding - amount);
      if (cl.status === "credit-hold" && cl.outstanding <= cl.creditLimit) {
        cl.status = "active";
        showToast(`✓ ${cl.name} auto-released from credit hold`);
      }
    }

    closeModal();
    showToast(`✓ Payment ${p.id} of ${inr(amount)} recorded`);
    AppState.refresh();
  },


  // ---------- Invite Member ----------
  newMember() {
    const roleOpts = (DATA.roles || []).filter(r => r.id !== "client").map(r =>
      `<option value="${r.id}">${r.icon} ${r.name}</option>`).join("");
    const deptOpts = `<option value="">- None -</option>` + (DATA.departments || []).map(d =>
      `<option value="${d.id}">${d.icon} ${d.name}</option>`).join("");
    Forms.open(
      "Invite Team Member",
      "Send an invitation to a new team member",
      `
        <div class="form-grid">
          <div class="form-field">
            <label>Full Name *</label>
            <input id="f_name" placeholder="e.g. Aditi Patel" required />
          </div>
          <div class="form-field">
            <label>Email *</label>
            <input id="f_email" type="email" placeholder="email@aurumjewels.in" required />
          </div>
          <div class="form-field">
            <label>Role *</label>
            <select id="f_role">${roleOpts}</select>
          </div>
          <div class="form-field">
            <label>Department</label>
            <select id="f_dept">${deptOpts}</select>
          </div>
          <div class="form-field">
            <label>Hourly Rate ($) <span style="color:var(--color-text-muted);font-size:10px;">if applicable</span></label>
            <input id="f_rate" type="number" placeholder="800" value="800" />
          </div>
          <div class="form-field">
            <label>Specialty (comma separated)</label>
            <input id="f_specialty" placeholder="rings, bridal" />
          </div>
          <div class="form-field full">
            <label>Password *</label>
            <input id="f_password" type="text" value="Aurum@2026" minlength="6" autocomplete="new-password" placeholder="Type the password they will use" required />
          </div>
          <div class="form-field full" style="font-size:12.5px;color:var(--color-text-soft);line-height:1.45;">
            Replace the suggested password with any password you want (at least 6 characters). They sign in with this email and that password.
          </div>
        </div>
      `,
      "Send Invitation",
      "Forms.submitMember"
    );
  },

  async submitMember() {
    const password = (Forms.val("f_password") || "").trim();
    if (password.length < 6) {
      showToast("Password must be at least 6 characters");
      return;
    }
    const fields = {
      name:         Forms.val("f_name"),
      email:        Forms.val("f_email"),
      password,
      roleId:       Forms.val("f_role"),
      departmentId: Forms.val("f_dept") || undefined,
      hourlyCost:   parseFloat(Forms.val("f_rate")) || 0,
      specialty:    Forms.val("f_specialty").split(",").map(s => s.trim()).filter(Boolean),
    };
    const initials = fields.name.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
    const colors   = ["#1e2a5e", "#b46b00", "#6d28d9", "#117a4d", "#1a5fb4", "#b3261e", "#0f766e", "#a87a1e"];
    const color    = colors[DATA.users.length % colors.length];

    if (window.__AURUM_LIVE__ && window.API) {
      try {
        const profile = await API.team.members.invite(fields);
        DATA.users.push({
          id:           profile.id,
          code:         profile.code,
          name:         profile.name,
          email:        profile.email,
          role:         profile.role_id,
          roleId:       profile.role_id,
          departmentId: profile.department_id,
          initials:     profile.initials || initials,
          color:        profile.avatar_color || color,
          hourlyCost:   Number(profile.hourly_cost) || 0,
          specialty:    profile.specialty ?? [],
        });
        closeModal();
        showToast(`✓ ${profile.name} invited`);
        AppState.refresh();
      } catch (err) {
        showToast(`✗ Could not invite: ${err.message}`);
      }
      return;
    }

    DATA.users.push({
      id: "u" + (DATA.users.length + 1) + "_" + Date.now().toString(36).slice(-4),
      name: fields.name,
      role: fields.roleId,
      roleId: fields.roleId,
      departmentId: fields.departmentId,
      initials,
      color,
      email: fields.email,
      specialty: fields.specialty,
      hourlyCost: fields.hourlyCost,
    });
    closeModal();
    showToast(`✓ Invitation sent to ${fields.name}`);
    AppState.refresh();
  },

  // ---------- Invite Client Sub-User (in client portal) ----------
  newSubUser() {
    const perms = [
      { id: "perm_view",    label: "View",    icon: "👁", desc: "See orders, catalog, and status", checked: true },
      { id: "perm_editor",  label: "Editor",  icon: "✏️", desc: "Submit and edit design requests" },
      { id: "perm_delete",  label: "Delete",  icon: "🗑", desc: "Cancel a pending design request" },
      { id: "perm_payment", label: "Payment", icon: "💳", desc: "Make payments on invoices" },
      { id: "perm_invoice", label: "Invoice", icon: "🧾", desc: "See invoices and payment history" },
      { id: "perm_archive", label: "Archive", icon: "📥", desc: "Archive completed or shipped orders" },
    ];
    Forms.open(
      "Add Team Member",
      "Create a login for your employee — you choose what they can access",
      `
        <div class="subuser-form">
          <div class="form-grid">
            <div class="form-field full">
              <label>Name *</label>
              <input id="f_name" placeholder="Employee name" required />
            </div>
            <div class="form-field">
              <label>Email (their login ID) *</label>
              <input id="f_email" type="email" placeholder="email@company.com" required />
            </div>
            <div class="form-field">
              <label>Password *</label>
              <input id="f_password" type="text" placeholder="At least 6 characters" autocomplete="new-password" required />
            </div>
          </div>
          <div class="perm-section">
            <div class="perm-section-label">Permissions</div>
            <div class="perm-grid">
              ${perms.map(p => `
                <label class="perm-card">
                  <input type="checkbox" id="${p.id}" ${p.checked ? "checked" : ""} />
                  <span class="perm-card-icon" aria-hidden="true">${p.icon}</span>
                  <span class="perm-card-text">
                    <span class="perm-card-name">${p.label}</span>
                    <span class="perm-card-desc">${p.desc}</span>
                  </span>
                </label>
              `).join("")}
            </div>
          </div>
          <div class="perm-note">
            <span aria-hidden="true">🔒</span>
            <div>They sign in with this email and password from the <strong>Sign in as a team member</strong> link on the login page. They only ever see their own permissions — never anyone else's, and never Gateway of Diamonds' internal factory cost or margin data.</div>
          </div>
        </div>
      `,
      "Create Login",
      "Forms.submitSubUser"
    );
  },

  async submitSubUser() {
    const cl = ClientPortal.getClient();
    if (!cl) return;
    const name = String(Forms.val("f_name") || "").trim();
    const email = String(Forms.val("f_email") || "").trim();
    const password = String(Forms.val("f_password") || "").trim();
    if (!name || !email || !password) {
      showToast("✗ Name, email and password are required");
      return;
    }
    if (password.length < 6) {
      showToast("✗ Password must be at least 6 characters");
      return;
    }
    cl.subUsers = cl.subUsers || [];
    if (cl.subUsers.some(s => (s.email || "").toLowerCase() === email.toLowerCase())) {
      showToast("✗ A team member with that email already exists");
      return;
    }
    const perm = id => document.getElementById(id)?.checked || false;
    const permissions = {
      view:    perm("perm_view"),
      editor:  perm("perm_editor"),
      delete:  perm("perm_delete"),
      payment: perm("perm_payment"),
      invoice: perm("perm_invoice"),
      archive: perm("perm_archive"),
    };
    let created = null;
    let serverError = "";

    if (window.__AURUM_LIVE__ && window.API && API.clients?.subUsers?.add) {
      try {
        created = await API.clients.subUsers.add(cl.id, { name, email, password, permissions });
        if (!created?.loginReady && !created?.auth_user_id) {
          serverError = "The server did not create a sign-in for this email.";
          created = null;
        }
      } catch (err) {
        console.warn("[Forms.submitSubUser] backend add failed:", err);
        serverError = err.message || "Could not create the login.";
      }
    }

    const loginReady = !!(created?.loginReady || created?.auth_user_id);
    if (window.__AURUM_LIVE__ && !loginReady) {
      showToast("✗ " + (serverError || "Could not create that login. Try again."));
      return;
    }
    cl.subUsers.push({
      id: created?.id || ("su_" + Date.now()),
      name,
      email,
      password: window.__AURUM_LIVE__ ? undefined : password,
      permissions,
      active: true,
      authLinked: loginReady,
      createdAt: new Date().toISOString().slice(0, 10),
    });
    closeModal();
    if (typeof persistClientSubUsers === "function") persistClientSubUsers(cl.id);
    showToast(`✓ ${name}'s login has been created`);
    AppState.refresh();
  },

  // ---------- Assign a task to a client's team member ----------
  newClientTask() {
    const cl = ClientPortal.getClient();
    if (!cl) return;
    const members = cl.subUsers || [];
    if (members.length === 0) {
      showToast("Add a team member first");
      return;
    }
    Forms.open(
      "Assign Task",
      "Give a team member something to do - they'll see it on their dashboard",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Task title *</label>
            <input id="f_title" placeholder="e.g. Approve the new necklace design" required />
          </div>
          <div class="form-field full">
            <label>Description</label>
            <textarea id="f_desc" rows="2" placeholder="Any extra detail"></textarea>
          </div>
          <div class="form-field">
            <label>Assign to *</label>
            <select id="f_assignee">
              ${members.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label>Requires permission</label>
            <select id="f_permission">
              <option value="view">👁 View</option>
              <option value="editor">✏️ Editor</option>
              <option value="delete">🗑 Delete</option>
              <option value="payment">💳 Payment</option>
              <option value="invoice">🧾 Invoice</option>
              <option value="archive">📥 Archive</option>
            </select>
          </div>
          <div class="form-field full">
            <label>Due date</label>
            <input id="f_due" type="date" min="${todayISODate()}" />
          </div>
        </div>
        <div style="background:var(--color-warning-soft);padding:10px 12px;border-radius:8px;font-size:12px;margin-top:10px;color:var(--color-warning);">
          ⚠ The assignee must already have the selected permission - grant it on the Team page first if needed.
        </div>
      `,
      "Assign Task",
      "Forms.submitClientTask"
    );
  },

  submitClientTask() {
    const cl = ClientPortal.getClient();
    if (!cl) return;
    const result = ClientPortal.assignTask({
      clientId: cl.id,
      title: Forms.val("f_title"),
      description: Forms.val("f_desc"),
      assignedTo: Forms.val("f_assignee"),
      requiredPermission: Forms.val("f_permission"),
      dueDate: Forms.val("f_due"),
    });
    if (!result.ok) {
      showToast("✗ " + result.error);
      return;
    }
    closeModal();
    showToast(`✓ Task assigned to ${result.task ? (cl.subUsers.find(s => s.id === result.task.assignedTo)?.name || "team member") : "team member"}`);
    AppState.refresh();
  },
  payInvoice(invoiceId) {
    const invoice = (DATA.invoices || []).find(i => i.id === invoiceId || i.dbId === invoiceId);
    if (!invoice) {
      showToast("Invoice not found");
      return;
    }
    const bal = Math.max(0, (invoice.amount || 0) - (invoice.paid || 0));
    if (bal <= 0) {
      showToast("This invoice is already paid");
      return;
    }
    Forms._cashInvoiceId = invoice.id;
    Forms._cashReceiptFile = null;
    Forms.open(
      "Pay now",
      `${invoice.id} · Balance ${inr(bal)}`,
      `
        <div class="pay-method-choice">
          <button type="button" class="btn" id="payChoiceBank" onclick="Forms.choosePayMethod('bank')">🏦 Bank transfer</button>
          <button type="button" class="btn" id="payChoiceCash" onclick="Forms.choosePayMethod('cash')">💵 Cash</button>
        </div>
        <div id="cashPayBox" hidden>
          <div class="form-grid" style="margin-top:16px;">
            <div class="form-field full">
              <label>Cash amount ($) *</label>
              <input id="f_cash_amount" type="number" min="0.01" step="0.01" value="${bal}" />
            </div>
            <div class="form-field full">
              <label>Cash receipt *</label>
              <input id="f_cash_receipt" type="file" accept="image/*"
                onchange="Forms._cashReceiptFile = this.files && this.files[0]" />
              <div style="font-size:13px;color:var(--color-text-soft);margin-top:6px;">Add a photo of the receipt when the customer paid cash.</div>
            </div>
          </div>
        </div>
      `,
      "Record cash",
      "Forms.submitCashPayment"
    );
    const submitBtn = document.getElementById("modalSubmitBtn");
    if (submitBtn) submitBtn.hidden = true;
  },

  choosePayMethod(mode) {
    if (mode === "bank") {
      Forms.payInvoiceOnline(Forms._cashInvoiceId);
      return;
    }
    const box = document.getElementById("cashPayBox");
    const btn = document.getElementById("modalSubmitBtn");
    const cashBtn = document.getElementById("payChoiceCash");
    const bankBtn = document.getElementById("payChoiceBank");
    if (box) box.hidden = false;
    if (btn) btn.hidden = false;
    if (cashBtn) cashBtn.classList.add("btn-primary");
    if (bankBtn) bankBtn.classList.remove("btn-primary");
  },

  async submitCashPayment() {
    const invoice = (DATA.invoices || []).find(i => i.id === Forms._cashInvoiceId);
    const amount = parseFloat(Forms.val("f_cash_amount"));
    const file = Forms._cashReceiptFile || document.getElementById("f_cash_receipt")?.files?.[0];
    if (!invoice) { closeModal(); return; }
    const bal = Math.max(0, (invoice.amount || 0) - (invoice.paid || 0));
    if (!amount || amount <= 0) { showToast("Enter the cash amount"); return; }
    if (amount > bal + 0.009) { showToast("Amount is more than the balance"); return; }
    if (!file || !(file.type || "").startsWith("image/")) {
      showToast("Add a photo of the cash receipt");
      return;
    }

    const applyLocal = (paymentId, proofUrl) => {
      DATA.payments = DATA.payments || [];
      DATA.payments.push({
        id: paymentId,
        date: new Date().toISOString().slice(0, 10),
        clientId: invoice.clientId,
        clientName: invoice.clientName,
        amount,
        mode: "Cash",
        invoice: invoice.id,
        notes: proofUrl,
        screenshots: proofUrl ? [proofUrl] : [],
        status: "Approved",
      });
      invoice.paid = (invoice.paid || 0) + amount;
      invoice.status = invoice.paid >= invoice.amount - 0.009 ? "paid" : "partial";
      const cl = typeof clientById === "function" ? clientById(invoice.clientId) : null;
      if (cl) cl.outstanding = Math.max(0, (cl.outstanding || 0) - amount);
    };

    try {
      if (window.__AURUM_LIVE__ && window.API && invoice.dbId) {
        const uploaded = await API.files.upload({
          file, ownerType: "invoice", ownerId: invoice.dbId, visibility: "private",
        });
        const proofUrl = uploaded.url || "";
        if (!proofUrl) throw new Error("Receipt photo did not upload");
        const res = await API.invoices.cash(invoice.dbId, { amount, receipt_url: proofUrl });
        invoice.paid = res.newPaid;
        invoice.status = res.newStatus;
        const cl = typeof clientById === "function" ? clientById(invoice.clientId) : null;
        if (cl) cl.outstanding = Math.max(0, (cl.outstanding || 0) - amount);
        DATA.payments = DATA.payments || [];
        DATA.payments.push({
          id: res.payment?.receipt_number || res.payment?.id?.slice(0, 8) || "PAY-NEW",
          date: new Date().toISOString().slice(0, 10),
          clientId: invoice.clientId,
          clientName: invoice.clientName,
          amount,
          mode: "Cash",
          invoice: invoice.id,
          notes: `Cash receipt: ${proofUrl}`,
          screenshots: [proofUrl],
          status: "Approved",
        });
      } else {
        const proofUrl = await Forms._imageToDataUrl(file);
        applyLocal("PAY-" + String((DATA.payments || []).length + 1).padStart(3, "0"), proofUrl);
      }
      closeModal();
      showToast(`✓ Cash payment of ${inr(amount)} recorded with receipt`);
      AppState.refresh();
    } catch (err) {
      showToast(err.message || "Cash payment could not be saved");
    }
  },

  async payInvoiceOnline(invoiceId) {
    const invoice = (DATA.invoices || []).find(i => i.id === invoiceId || i.dbId === invoiceId);
    if (!invoice) {
      showToast("Invoice not found");
      return;
    }
    const id = invoice.dbId || invoiceId;
    closeModal();
    try {
      showToast("Opening Razorpay…");
      const order = await API.commerce.checkout(id);
      await loadRazorpayCheckout();
      const rzp = new Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency || "USD",
        name: order.company || "Gateway of Diamonds",
        description: order.description || invoice.id,
        order_id: order.orderId,
        prefill: {
          name: order.customerName || "",
          email: order.email || "",
          contact: order.phone || "",
        },
        theme: { color: "#111827" },
        handler: async (response) => {
          try {
            const res = await API.commerce.confirmRazorpay(id, response);
            if (res.newPaid != null) {
              invoice.paid = res.newPaid;
              invoice.status = res.newStatus;
            }
            showToast(res.duplicate ? "Payment was already recorded" : "Payment recorded");
            AppState.refresh();
          } catch (err) {
            showToast(err.message || "Payment could not be recorded");
          }
        },
      });
      rzp.on("payment.failed", (resp) => {
        showToast(resp?.error?.description || "Payment failed");
      });
      rzp.open();
    } catch (err) {
      showToast(err.message || "Razorpay could not start");
    }
  },
approvePayment(paymentId) {

    const payment = DATA.payments.find(p => p.id === paymentId);

    if (!payment) {
        showToast("Payment not found");
        return;
    }

    // Already approved?
    if (payment.status === "Approved") {
        showToast("Payment already approved");
        return;
    }

    payment.status = "Approved";

    const inv = DATA.invoices.find(i => i.id === payment.invoice);

    if (inv) {

        inv.paid += payment.amount;

        if (inv.paid >= inv.amount) {
            inv.status = "paid";
        } else {
            inv.status = "partial";
        }
    }

    const client = clientById(payment.clientId);

    if (client) {
        client.outstanding -= payment.amount;

        if (client.outstanding < 0)
            client.outstanding = 0;
    }

    DATA.notifications.unshift({
        id: "NTF-" + Date.now(),
        title: "Payment Approved",
        text: `Your payment for Invoice ${payment.invoice} has been approved.`,
        recipient: "client",
        clientId: payment.clientId,
        unread: true
    });

    showToast("Payment Approved");

    AppState.refresh();
},
rejectPayment(paymentId) {

    const payment = DATA.payments.find(p => p.id === paymentId);

    if (!payment) {
        showToast("Payment not found");
        return;
    }

    if (payment.status === "Rejected") {
        showToast("Payment already rejected");
        return;
    }

    payment.status = "Rejected";

    const invoice = DATA.invoices.find(i => i.id === payment.invoice);

    if (invoice) {
        invoice.status = "payment_pending";
    }

    if (!DATA.notifications)
        DATA.notifications = [];

    DATA.notifications.unshift({
        id: "NTF-" + Date.now(),
        title: "Payment Rejected",
        text: `Your payment for Invoice ${payment.invoice} has been rejected. Please upload a new payment proof.`,
        recipient: "client",
        clientId: payment.clientId,
        unread: true
    });

    showToast("Payment Rejected");

    AppState.refresh();

},
};

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Razorpay checkout could not load. Check the network and try again."));
    document.head.appendChild(s);
  });
}