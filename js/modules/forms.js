/* ===========================================
   Forms Module — Add New entities
   =========================================== */

// Small inline audio player for an existing voice note on a card. Was
// referenced from editAndResubmitOrder() but never actually defined —
// opening "Edit & Resubmit" on any order that already had a voice note
// threw a ReferenceError instead of showing the recording.
// Converts an ISO date string ("YYYY-MM-DD", what <input type="date"> always
// stores/returns) into the MM-DD-YY display format the client should see.
// Never touches the underlying stored value — display only.
function formatDateMMDDYY(isoDate) {
  if (!isoDate) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return "";
  const [, yyyy, mm, dd] = m;
  return `${mm}-${dd}-${yyyy.slice(2)}`;
}

// Builds a date field that LOOKS like MM-DD-YY but still uses the browser's
// native calendar picker underneath. A plain <input type="date"> can't be
// told to display "MM-DD-YY" — its display format is fixed by the browser's
// locale (e.g. dd-mm-yyyy), not something HTML/CSS can override. Instead,
// this renders two stacked inputs: a real <input type="date"> (kept at the
// given `id`, so Forms.val(id) / existing read-write code needs ZERO
// changes) sitting invisibly on top of a visible read-only text field that
// always mirrors it in MM-DD-YY. Clicking anywhere on the visible field
// opens the real native calendar via showPicker().
function mmddyyDateFieldHTML(id, isoValue = "", extraAttrs = "") {
  const displayId = `${id}_display`;
  const isDisabled = /disabled/.test(extraAttrs);
  return `
    <div style="position:relative;">
      <input id="${displayId}" type="text" readonly placeholder="mm-dd-yy"
             value="${formatDateMMDDYY(isoValue)}"
             ${isDisabled ? "disabled" : `onclick="Forms._openDatePicker('${id}')"`}
             style="cursor:${isDisabled ? "not-allowed" : "pointer"};" />
      <input id="${id}" type="date" value="${isoValue || ""}" ${extraAttrs}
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
        <form id="entityForm" onsubmit="event.preventDefault(); ${submitExpr}">
          ${bodyHtml}
          <div style="display:flex; gap:8px; justify-content:flex-end; margin-top:18px; padding-top:14px; border-top:1px solid var(--color-border);">
            <button type="button" class="btn" onclick="closeModal()">Cancel</button>
            <button type="submit" class="btn btn-primary">${submitLabel}</button>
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
    display.value = formatDateMMDDYY(el.value);
  },

  // ---------- New Design Card ----------
  newCard(presetStatus = null, boardId = null) {
    const targetBoardId = boardId || Kanban.currentBoardId || DATA.boards?.[0]?.id;
    const board = DATA.boards.find(b => b.id === targetBoardId);
    const firstCol = board && board.columns && board.columns.length ? board.columns[0].id : "new";
    presetStatus = presetStatus || firstCol;

    const clientOpts = `<option value="">— Internal —</option>` + DATA.clients.map(c => `<option value="${c.id}">${clientLabel(c.id)}</option>`).join("");
    const designerOpts = DATA.users.filter(u => u.role === "designer").map(u => `<option value="${u.id}">${u.name}</option>`).join("");
    const boardOpts = DATA.boards.map(b => `<option value="${b.id}" ${b.id === targetBoardId ? "selected" : ""}>${b.icon} ${b.name}</option>`).join("");
    const statusOpts = (board?.columns || []).map(col => `<option value="${col.id}" ${col.id === presetStatus ? "selected" : ""}>${col.name}</option>`).join("");
    Forms.open(
      "New Card",
      "Create a new card. Set board, list, and details.",
      `
        <div class="form-grid">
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
          <div class="form-field">
            <label>Client</label>
            <select id="f_client">${clientOpts}</select>
          </div>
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
              <option value="yellow">Yellow Gold</option>
              <option value="white">White Gold</option>
              <option value="rose">Rose Gold</option>
              <option value="platinum">Platinum</option>
              <option value="silver">Silver</option>
            </select>
          </div>
          <div class="form-field">
            <label>Diamond Type</label>
            <select id="f_diamond">
              <option>Natural</option>
              <option>Lab-grown</option>
              <option>Polki</option>
              <option>Moissanite</option>
              <option>None</option>
            </select>
          </div>
          <div class="form-field">
            <label>Gemstone</label>
            <input id="f_gemstone" placeholder="e.g. Emerald" value="None" />
          </div>
          <div class="form-field">
            <label>Size / Measurements</label>
            <input id="f_size" placeholder="e.g. US 6.5, 18&quot; chain" />
          </div>
          <div class="form-field">
            <label>Budget ($) *</label>
            <input id="f_budget" type="number" placeholder="150000" required />
          </div>
          <div class="form-field">
            <label>Estimated Hours</label>
            <input id="f_hours" type="number" placeholder="12" value="10" />
          </div>
          <div class="form-field">
            <label>Due Date *</label>
            <input id="f_due" type="date" required />
          </div>
          <div class="form-field">
            <label>Opportunity %</label>
            <input id="f_opp" type="number" placeholder="50" value="50" min="0" max="100" />
          </div>
          <div class="form-field full">
            <label>Assign to Designer (optional)</label>
            <select id="f_designer"><option value="">Unassigned</option>${designerOpts}</select>
          </div>
          <div class="form-field full">
            <label>Description</label>
            <textarea id="f_desc" rows="3" placeholder="Describe the design requirements..."></textarea>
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
    document.getElementById("f_status").innerHTML = board.columns.map(s => `<option value="${s.id}">${s.name}</option>`).join("");
  },

  // ---------- New Order Card (client boards) ----------
  // A clear, customer-friendly card form for a client's own order board.
  // Stores everything in card.orderDetails so the card detail view can
  // show it back nicely, and supports attaching one reference image.
  newClientOrderCard(colId, boardId) {
    Forms._pendingOrderImage = null; // holds { name, dataUrl } until submit
    const board = getBoard(boardId);
    const col = board?.columns?.find(c => c.id === colId);

    Forms.open(
      "New Order",
      col ? `Adding to "${col.name}"` : "Tell us about the piece you'd like",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>✅ Order Description *</label>
            <textarea id="f_odesc" rows="3" placeholder="Describe what you'd like made..." required></textarea>
          </div>
          <div class="form-field">
            <label>✅ Sales Person / Affiliate</label>
            <input id="f_osales" placeholder="Name (if referred)" />
          </div>
          <div class="form-field">
            <label>✅ Budget</label>
            <input id="f_oprice" type="number" min="0" placeholder="e.g. 150000" />
          </div>
          <div class="form-field">
            <label>✅ Metal Type</label>
            <select id="f_ometal">
              <option>Gold</option><option>Platinum</option><option>Silver</option><option>White Gold</option><option>Rose Gold</option>
            </select>
          </div>
          <div class="form-field">
            <label>✅ Metal Tone</label>
            <select id="f_otone">
              <option>Yellow</option><option>White</option><option>Rose</option><option>Two-Tone</option>
            </select>
          </div>
          <div class="form-field">
            <label>✅ Stone Type</label>
            <input id="f_ostone" placeholder="e.g. Diamond, Ruby, Emerald" />
          </div>
          <div class="form-field">
            <label>✅ Stone Clarity</label>
            <input id="f_oclarity" placeholder="e.g. VS1, SI2" />
          </div>
          <div class="form-field">
            <label>✅ Pendant Type</label>
            <input id="f_opendtype" placeholder="e.g. Solitaire, Cluster" />
          </div>
          <div class="form-field">
            <label>✅ Pendant Height</label>
            <input id="f_opendheight" placeholder="e.g. 15mm" />
          </div>
          <div class="form-field">
            <label>✅ Length</label>
            <input id="f_olength" placeholder="e.g. 18 inch" />
          </div>
          <div class="form-field">
            <label>✅ Width</label>
            <input id="f_owidth" placeholder="e.g. 4mm" />
          </div>
          <div class="form-field">
            <label>✅ Ring Size</label>
            <input id="f_oringsize" placeholder="e.g. US 6.5" />
          </div>
          <div class="form-field">
            <label>✅ Grill Type</label>
            <input id="f_ogrill" placeholder="e.g. Open back, Closed back" />
          </div>
          <div class="form-field">
            <label>✅ Due Date</label>
            ${mmddyyDateFieldHTML("f_oduedate")}
          </div>
          <div class="form-field full">
            <label>Reference Image</label>
            <div id="f_oimage_preview" style="margin-bottom:8px;"></div>
            <input id="f_oimage" type="file" accept="image/*" onchange="Forms._previewOrderImage(this)" />
          </div>
          <div class="form-field full">
            <label>🎙️ Voice Instructions</label>
            <div id="voiceRecorderBox" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <button type="button" class="btn" id="newOrderMicBtn" onclick="Forms.startVoiceCapture()">🎤 Record</button>
              <button type="button" class="btn" id="playOrderVoiceBtn" onclick="Forms.playPendingOrderVoice()" hidden>▶ Play</button>
              <button type="button" class="btn" id="removeOrderVoiceBtn" onclick="Forms.removePendingOrderVoice()" hidden>✕ Remove</button>
              <span id="newOrderVoiceStatus" style="font-size:12px;color:var(--color-text-muted);">No recording yet</span>
            </div>
          </div>
        </div>
      `,
      "Add Card",
      `Forms.submitClientOrderCard('${esc(colId)}','${esc(boardId)}')`
    );
  },

  // ---------- Voice instructions recorder (New Order modal) ----------
  _voiceChunks: [],
  _voiceBlob: null,

  async startVoiceCapture() {
    const btn = document.getElementById("newOrderMicBtn");
    const status = document.getElementById("newOrderVoiceStatus");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      Forms._voiceRecorder = new MediaRecorder(stream);
      Forms._voiceChunks = [];
      Forms._voiceRecorder.ondataavailable = e => Forms._voiceChunks.push(e.data);
      Forms._voiceRecorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        Forms._voiceBlob = new Blob(Forms._voiceChunks, { type: "audio/webm" });
        if (status) status.textContent = "✓ Recording captured";
        if (btn) {
          btn.textContent = "🎤 Re-record";
          btn.onclick = () => Forms.startVoiceCapture();
        }
        const playBtn = document.getElementById("playOrderVoiceBtn");
        const removeBtn = document.getElementById("removeOrderVoiceBtn");
        if (playBtn) {
          playBtn.hidden = false;
          playBtn.textContent = "▶ Play";
        }
        if (removeBtn) {
          removeBtn.hidden = false;
        }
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

  _previewOrderImage(input) {
    const file = input.files?.[0];
    const preview = document.getElementById("f_oimage_preview");
    if (!file) { Forms._pendingOrderImage = null; if (preview) preview.innerHTML = ""; return; }
    const reader = new FileReader();
    reader.onload = () => {
      Forms._pendingOrderImage = { name: file.name, dataUrl: reader.result, file };
      if (preview) preview.innerHTML = `<img src="${reader.result}" style="max-height:120px;border-radius:8px;border:1px solid var(--color-border);" />`;
    };
    reader.readAsDataURL(file);
  },

  playPendingOrderVoice() {
    if (!Forms._voiceBlob) {
      showToast("No recording to play yet");
      return;
    }
    if (Forms._currentVoiceAudio) {
      Forms._currentVoiceAudio.pause();
      Forms._currentVoiceAudio = null;
      showToast("⏹ Stopped playback");
      return;
    }
    Forms._currentVoiceAudio = new Audio(URL.createObjectURL(Forms._voiceBlob));
    Forms._currentVoiceAudio.onended = () => { Forms._currentVoiceAudio = null; };
    Forms._currentVoiceAudio.play().then(() => showToast("▶ Playing recording")).catch(() => showToast("Could not play recording"));
  },

  removePendingOrderVoice() {
    Forms._voiceBlob = null;
    Forms._voiceChunks = [];
    if (Forms._currentVoiceAudio) {
      Forms._currentVoiceAudio.pause();
      Forms._currentVoiceAudio = null;
    }
    const playBtn = document.getElementById("playOrderVoiceBtn");
    const removeBtn = document.getElementById("removeOrderVoiceBtn");
    const status = document.getElementById("newOrderVoiceStatus");
    if (playBtn) playBtn.hidden = true;
    if (removeBtn) removeBtn.hidden = true;
    if (status) status.textContent = "No recording yet";
    const btn = document.getElementById("newOrderMicBtn");
    if (btn) {
      btn.textContent = "🎤 Record";
      btn.onclick = () => Forms.startVoiceCapture();
    }
    showToast("✓ Recording removed");
  },

  playVoiceNote(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) { showToast("No card found"); return; }
    const voiceUrl = c.voiceNote || (c.attachments || []).find(a => a.type === "voice")?.dataUrl;
    if (!voiceUrl) { showToast("No voice note available"); return; }
    if (Forms._currentVoiceAudio) {
      Forms._currentVoiceAudio.pause();
      Forms._currentVoiceAudio = null;
      showToast("⏹ Stopped playback");
      return;
    }
    Forms._currentVoiceAudio = new Audio(voiceUrl);
    Forms._currentVoiceAudio.onended = () => { Forms._currentVoiceAudio = null; };
    Forms._currentVoiceAudio.play().then(() => showToast("▶ Playing voice note")).catch(() => showToast("Could not play voice note"));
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
      length:        Forms.val("f_olength"),
      width:         Forms.val("f_owidth"),
      ringSize:      Forms.val("f_oringsize"),
      grillType:     Forms.val("f_ogrill"),
    };
    const price = parseFloat(Forms.val("f_oprice")) || 0;
    const dueDate = Forms.val("f_oduedate") || null;
    const title = description.length > 60 ? description.slice(0, 57) + "…" : description;
    const image = Forms._pendingOrderImage;
    Forms._pendingOrderImage = null;
    const voiceBlob = Forms._voiceBlob;
    Forms._voiceBlob = null;

    if (window.__AURUM_LIVE__ && window.API && /^[0-9a-f-]{36}$/i.test(colId)) {
      try {
        const row = await API.cards.create({
          boardId: board.id, columnId: colId, title, description,
          priority: "medium", metal: (orderDetails.metalType || "yellow").toLowerCase(),
          icon: "💍", clientId: board.clientId, budget: price, dueDate,
        });
        const local = (typeof mapApiCardToLocal === "function") ? mapApiCardToLocal(row) : row;
        local.orderDetails = orderDetails;
        local.clientCode = clientById(board.clientId)?.code || null;
        local.approvalStatus = "pending"; // pending | approved | rejected
        DATA.cards.push(local);

        // ROOT-CAUSE FIX: API.cards.create() has no approval_status field —
        // the line above only ever set it in memory. Without this follow-up
        // save, a brand-new client design would come back from the backend
        // with approval_status still null after any refresh, silently
        // dropping it off the Owner/Sales "pending approval" dashboard even
        // though the card itself still exists. Same pattern as the
        // cover_file_id link-back below — create, then patch.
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
            const uploadedImg = await API.files.upload({ file: image.file, ownerType: "card", ownerId: ownerIdForUpload, visibility: "private" });
            // Persist the reference so every OTHER session (Owner/Sales/Designer)
            // also sees the cover photo, not just the browser that submitted it.
            // NOTE: backend's PATCH /api/cards/:id schema expects "cover_file_id"
            // (snake_case, sent as-is) — not "imageFileId".
            await API.cards.update(row.id, { cover_file_id: uploadedImg.id });
            // ROOT-CAUSE FIX: this used to leave local.coverImage as the raw
            // base64 dataUrl forever, even after a real backend URL existed —
            // meaning any cache of it (persistClientCardMedia) would try to
            // write a multi-MB string to localStorage instead of a short URL,
            // the same bug already fixed in voice-order.js. Swap to the real
            // URL now that upload succeeded, then cache THAT.
            local.coverImage = uploadedImg.url || local.coverImage;
            if (typeof persistClientCardMedia === "function") persistClientCardMedia(local);
          } catch (imgErr) {
            showToast("✓ Order created — image upload failed: " + imgErr.message);
          }
        }
        if (voiceBlob && window.API.files?.upload) {
          try {
            const ownerIdForUpload = row.id || row.code || row?.dbId || row?.code;
            const voiceFile = new File([voiceBlob], `voice-note-${ownerIdForUpload}.webm`, { type: "audio/webm" });
            const uploaded = await API.files.upload({ file: voiceFile, ownerType: "card", ownerId: ownerIdForUpload, visibility: "private" });
            const voiceUrl = uploaded.url || (await API.files.getUrl(uploaded.id)).url;
            local.voiceNote = voiceUrl;
            await API.cards.update(row.id, { voiceNoteFileId: uploaded.id });
            if (typeof VoiceOrder !== "undefined" && VoiceOrder._persistVoiceNoteLocally) {
              VoiceOrder._persistVoiceNoteLocally(local.id, voiceUrl);
            }
          } catch (voiceErr) {
            showToast("✓ Order created — voice note upload failed: " + voiceErr.message);
          }
        }
        if (typeof notifyRoles === "function") {
          notifyRoles(["owner", "sales"], {
            type: "design_request",
            level: "info",
            cardId: local.id,
            clientId: board.clientId,
            text: `New order "${local.title}" (${local.id}) submitted by client — awaiting review`,
          });
        }
        closeModal();
        showToast(`✓ Order added`);
        Kanban.render();
      } catch (e) {
        showToast("✗ Could not create order: " + e.message);
      }
      return;
    }

    // Local fallback — keeps the image inline as a data URL for preview.
    const prefix = (board.name || "ORD").split(/[\s-]/)[0].slice(0, 3).toUpperCase();
    const card = {
      id: prefix + "-" + (500 + DATA.cards.length),
      boardId: board.id, title, clientId: board.clientId || null, clientName: "Client",
      status: colId, priority: "medium", metal: (orderDetails.metalType || "yellow").toLowerCase(), icon: "💍",
      labels: [], assignees: [], opportunity: 0, budget: price, dueDate,
      createdAt: new Date().toISOString().slice(0, 10), description, diamondType: orderDetails.stoneType || "—",
      gemstone: orderDetails.stoneType || "—", size: orderDetails.ringSize || orderDetails.length || "—",
      estimateHrs: 0, comments: [], attachments: [],
      coverImage: image?.dataUrl || null, // show the submitted photo as the card's cover only — not also listed in Attachments
      checklists: [], watchers: [], archived: false, orderDetails,
      clientCode: clientById(board.clientId)?.code || null,
      approvalStatus: "pending", // pending | approved | rejected
      voiceNote: voiceBlob ? URL.createObjectURL(voiceBlob) : null,
      activity: [{ time: "just now", text: "Order submitted by client" }],
    };
    DATA.cards.push(card);
    if (typeof notifyRoles === "function") {
      notifyRoles(["owner", "sales"], {
        type: "design_request",
        level: "info",
        cardId: card.id,
        clientId: card.clientId,
        text: `New order "${card.title}" (${card.id}) submitted by client — awaiting review`,
      });
    }
    closeModal();
    showToast(`✓ Order added`);
    Kanban.render();
  },

  // ── Edit a rejected client order (only the description — the field that
  //    caused the rejection), then send it back for review. Everything else
  //    stays exactly as originally submitted. ──
  // Maps each editable field to keywords that, if found in the rejection
  // reason text, mean Owner/Sales asked the client to change THAT field.
  // Only matched fields stay editable — everything else is locked as-is.
  _rejectionFieldKeywords: {
    f_odesc:       ["description", "design", "detail"],
    f_osales:      ["sales person", "affiliate", "referred"],
    f_oprice:      ["price", "cost", "budget", "amount"],
    f_ometal:      ["metal type", "metal"],
    f_otone:       ["metal tone", "tone", "colour", "color"],
    f_ostone:      ["stone type", "stone", "diamond", "ruby", "emerald", "gem"],
    f_oclarity:    ["clarity"],
    f_opendtype:   ["pendant type", "pendant"],
    f_opendheight: ["pendant height"],
    f_olength:     ["length"],
    f_owidth:      ["width"],
    f_oringsize:   ["ring size", "size"],
    f_ogrill:      ["grill"],
    f_oduedate:    ["due date", "deadline", "delivery date"],
    f_oimage:      ["photo", "image", "picture", "reference"],
    f_ovoice:      ["voice", "audio", "recording"],
  },

  _isFieldEditable(fieldId, reason) {
    const r = (reason || "").toLowerCase();
    if (!r.trim()) return true; // no reason text given — allow editing everything
    const keywords = Forms._rejectionFieldKeywords[fieldId] || [];
    return keywords.some(k => r.includes(k));
  },

  editAndResubmitOrder(cardId) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    Forms._pendingOrderImage = null;
    Forms._voiceBlob = null;
    const od = c.orderDetails || {};
    const reason = c.rejectionReason || "";
    const canEdit = fid => Forms._isFieldEditable(fid, reason);
    const dis = fid => canEdit(fid) ? "" : "disabled";
    const lockNote = fid => canEdit(fid) ? "" : ` <span style="font-size:10.5px;color:var(--color-text-muted);font-weight:400;">(not requested)</span>`;
    Forms.open(
      "Edit &amp; Resubmit Order",
      `${esc(c.title || c.id)} — ${esc(c.id)}`,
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
              ${["Gold","Platinum","Silver","White Gold","Rose Gold"].map(o => `<option ${od.metalType === o ? "selected" : ""}>${o}</option>`).join("")}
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
            <input id="f_ostone" value="${esc(od.stoneType || "")}" placeholder="e.g. Diamond, Ruby, Emerald" ${dis("f_ostone")} />
          </div>
          <div class="form-field">
            <label>✅ Stone Clarity${lockNote("f_oclarity")}</label>
            <input id="f_oclarity" value="${esc(od.stoneClarity || "")}" placeholder="e.g. VS1, SI2" ${dis("f_oclarity")} />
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
            <label>✅ Length${lockNote("f_olength")}</label>
            <input id="f_olength" value="${esc(od.length || "")}" placeholder="e.g. 18 inch" ${dis("f_olength")} />
          </div>
          <div class="form-field">
            <label>✅ Width${lockNote("f_owidth")}</label>
            <input id="f_owidth" value="${esc(od.width || "")}" placeholder="e.g. 4mm" ${dis("f_owidth")} />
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
              : `<div style="font-size:12px;color:var(--color-text-muted);">Not requested — keeping existing image</div>`}
          </div>
          <div class="form-field full">
            <label>🎙️ Voice Instructions${lockNote("f_ovoice")}</label>
            ${canEdit("f_ovoice") ? `
              <div id="voiceRecorderBox" style="display:flex;align-items:center;gap:10px;">
                <button type="button" class="btn" id="newOrderMicBtn" onclick="Forms.startVoiceCapture()">🎤 Record</button>
                <span id="newOrderVoiceStatus" style="font-size:12px;color:var(--color-text-muted);">${c.voiceNote ? "✓ Existing recording — record to replace" : "No recording yet"}</span>
              </div>
              ${c.voiceNote ? voiceNotePlayer(c) : ""}
            ` : `
              ${c.voiceNote ? voiceNotePlayer(c) : `<div style="font-size:12px;color:var(--color-text-muted);">No recording — not requested</div>`}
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
      length:        Forms.val("f_olength"),
      width:         Forms.val("f_owidth"),
      ringSize:      Forms.val("f_oringsize"),
      grillType:     Forms.val("f_ogrill"),
    };
    const price = parseFloat(Forms.val("f_oprice")) || 0;
    const dueDate = Forms.val("f_oduedate") || null;
    const image = Forms._pendingOrderImage;
    Forms._pendingOrderImage = null;
    const voiceBlob = Forms._voiceBlob;
    Forms._voiceBlob = null;

    c.description = description;
    c.title = title;
    c.orderDetails = orderDetails;
    c.budget = price;
    c.dueDate = dueDate;
    c.rejectionReason = null;
    c.resubmitted = true; // lets Owner/Sales see this isn't a first-time request
    c.approvalStatus = "pending";
    c.activity = c.activity || [];
    const who = (typeof Session !== "undefined" && Session.display) ? Session.display().name : "Client";
    c.activity.unshift({ time: "just now", text: `Edited and resubmitted by ${who} for review` });

    if (image?.dataUrl) {
      c.coverImage = image.dataUrl; // replace the old design photo with the new one
    }

    if (window.__AURUM_LIVE__ && window.API && c.dbId) {
      // ROOT-CAUSE FIX: resetting approvalStatus to "pending" above only ever
      // changed the in-memory object — approval_status is now a real column
      // (migration 0002), so a resubmitted design needs this sent to the
      // backend too, or it silently reverts to "rejected" after a refresh.
      API.cards.update(c.dbId, {
        title, description, budget: price, dueDate,
        approval_status: "pending", rejection_reason: null,
        _activity: "card_resubmitted",
      }).catch(e => showToast("Saved locally (" + e.message + ")"));
      if (image?.file && window.API.files?.upload) {
        API.files.upload({ file: image.file, ownerType: "card", ownerId: c.dbId, visibility: "private" })
          .then(uploadedImg => {
            // Same fix as the create path above: cache the real URL, not the
            // base64 preview, once the upload actually confirms.
            c.coverImage = uploadedImg.url || c.coverImage;
            if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
            return API.cards.update(c.dbId, { cover_file_id: uploadedImg.id });
          })
          .catch(e => showToast("Image upload failed: " + e.message));
      }
      if (voiceBlob && window.API.files?.upload) {
        const voiceFile = new File([voiceBlob], `voice-note-${c.dbId}.webm`, { type: "audio/webm" });
        API.files.upload({ file: voiceFile, ownerType: "card", ownerId: c.dbId, visibility: "private" })
          .then(async uploaded => {
            const voiceUrl = uploaded.url || (await API.files.getUrl(uploaded.id)).url;
            c.voiceNote = voiceUrl;
            await API.cards.update(c.dbId, { voiceNoteFileId: uploaded.id });
            if (typeof VoiceOrder !== "undefined" && VoiceOrder._persistVoiceNoteLocally) {
              VoiceOrder._persistVoiceNoteLocally(c.id, voiceUrl);
            }
            AppState.refresh();
          })
          .catch(e => showToast("Voice note upload failed: " + e.message));
      }
    } else if (voiceBlob) {
      c.voiceNote = URL.createObjectURL(voiceBlob); // demo mode
    }

    if (typeof _persistClientOrderDecisionForCard === "function") _persistClientOrderDecisionForCard(c);
    else if (typeof persistClientOrderDecision === "function") persistClientOrderDecision(c.id);

    if (typeof notifyRoles === "function") {
      notifyRoles(["owner", "sales"], {
        type: "design_request",
        level: "info",
        cardId: c.id,
        clientId: c.clientId,
        text: `${who} edited and resubmitted design request "${c.title}" (${c.id}) — awaiting review`,
      });
    }

    closeModal();
    showToast(`✓ ${cardId} resubmitted for review`);
    AppState.refresh();
  },

  async submitCard() {
    const icons = { Ring: "💍", Necklace: "📿", Earring: "👂", Pendant: "📍", Bracelet: "💎" };
    const cat = Forms.val("f_category");
    const clientId = Forms.val("f_client") || null;
    const client = clientById(clientId);
    const designer = Forms.val("f_designer") || null;
    const boardId = Forms.val("f_board");
    const board = getBoard(boardId);

    const common = {
      title:        Forms.val("f_title"),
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
      estimateHrs:  parseFloat(Forms.val("f_hours")) || 0,
    };

    if (window.__AURUM_LIVE__ && window.API) {
      try {
        const row = await API.cards.create({
          boardId,
          columnId:        Forms.val("f_status"),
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
          opportunityPct:  common.opportunity,
          assignees:       designer ? [designer] : [],
        });
        const localCard = mapApiCardToLocal(row);
        localCard.assignees = designer ? [designer] : [];
        localCard.watchers = designer ? [designer] : [];
        DATA.cards.push(localCard);
        closeModal();
        showToast(`✓ ${row.code || "Card"} created & saved`);
        AppState.refresh();
      } catch (e) {
        showToast("✗ Could not save: " + e.message);
      }
      return;
    }

    const prefix = (board?.name || "CARD").split(/[\s-]/)[0].slice(0, 3).toUpperCase();
    const nextId = prefix + "-" + (500 + DATA.cards.length);
    DATA.cards.push({
      id: nextId, boardId, clientId, clientName: client?.name || "Internal",
      status: Forms.val("f_status"), assignees: designer ? [designer] : [],
      watchers: designer ? [designer] : [], createdAt: "2026-06-10",
      comments: [], attachments: [], checklists: [], archived: false,
      activity: [{ time: "just now", text: "Card created" }],
      ...common,
    });
    closeModal();
    showToast(`✓ ${nextId} created`);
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
  // ROLES — create, edit (with permissions), delete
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
            <input id="f_name" placeholder="e.g. Junior Designer, Sales Manager — North" required />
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
              ${DATA.roles.map(r => `<option value="${r.id}">${r.icon} ${r.name} — ${r.permissions.length} permissions</option>`).join("")}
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
      description: Forms.val("f_desc") || "—",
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
      r.isSystem ? "System role — name/icon/color editable, owner permissions locked." : "Customize this role's name, color, and permissions.",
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
      alert(`Cannot delete "${r.name}" — ${users.length} member${users.length===1?'':'s'} still assigned to this role. Reassign them first.`);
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
  // DEPARTMENTS — create, edit, split, delete
  // =========================================================
  newDepartment() {
    const iconOpts = ROLE_ICONS.map(i => `<option>${i}</option>`).join("");
    const colorOpts = ROLE_COLORS.map(c => `<option value="${c}" style="color:${c};">${c}</option>`).join("");
    const mgrOpts = `<option value="">— None —</option>` + DATA.users.map(u => `<option value="${u.id}">${u.name}</option>`).join("");
    Forms.open(
      "Create Department",
      "Group team members by department / business unit",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Department Name *</label>
            <input id="f_name" placeholder="e.g. Sales — North Zone" required />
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
      description: Forms.val("f_desc") || "—",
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
    const mgrOpts = `<option value="">— None —</option>` + DATA.users.map(u => `<option value="${u.id}" ${u.id === d.manager ? 'selected' : ''}>${u.name}</option>`).join("");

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
            <input id="f_a_name" value="${d.name} — A" required />
          </div>
          <div class="form-field">
            <label>Department B name</label>
            <input id="f_b_name" value="${d.name} — B" required />
          </div>
          <div class="form-field">
            <label>Manager A</label>
            <select id="f_a_mgr">${`<option value="">— None —</option>` + members.map(u => `<option value="${u.id}">${u.name}</option>`).join("")}</select>
          </div>
          <div class="form-field">
            <label>Manager B</label>
            <select id="f_b_mgr">${`<option value="">— None —</option>` + members.map(u => `<option value="${u.id}">${u.name}</option>`).join("")}</select>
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
  // EDIT USER — change role, department
  // =========================================================
  editUser(userId) {
    const u = userById(userId);
    if (!u) return;
    const roleOpts = DATA.roles.map(r => `<option value="${r.id}" ${(u.roleId || u.role) === r.id ? 'selected' : ''}>${r.icon} ${r.name}</option>`).join("");
    const deptOpts = `<option value="">— None —</option>` + DATA.departments.map(d => `<option value="${d.id}" ${u.departmentId === d.id ? 'selected' : ''}>${d.icon} ${d.name}</option>`).join("");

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
    showToast(`✓ ${u.name} updated`);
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
    const tierOpts = DATA.pricingTiers.map(t => `<option value="${t.name}">${t.name} (${t.discount}% off)</option>`).join("");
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
        </div>
      `,
      "Create Client",
      "Forms.submitClient"
    );
  },

  async submitClient() {
    const tierVal = Forms.val("f_tier");
    const fields = {
      name:    Forms.val("f_name"),
      contact: Forms.val("f_contact"),
      email:   Forms.val("f_email"),
      phone:   Forms.val("f_phone"),
      city:    Forms.val("f_city") || "—",
      tier:    tierVal,
      credit_limit: parseFloat(Forms.val("f_credit")) || 0,
      terms:   Forms.val("f_terms"),
    };

    if (window.__AURUM_LIVE__ && window.API) {
      try {
        const row = await API.clients.create(fields);
        DATA.clients.push({
          id: row.id, code: row.code, name: row.name, contact: row.contact,
          email: row.email, phone: row.phone, city: row.city,
          tier: (DATA.pricingTiers.find(t => t.id === row.tier)?.name) || row.tier,
          creditLimit: Number(row.credit_limit) || 0, outstanding: Number(row.outstanding) || 0,
          terms: row.terms, since: (row.since || "").slice(0,10) || "2026-06-10",
          status: row.status, subUsers: [],
        });
        closeModal();
        showToast(`✓ ${row.name} saved (${row.code})`);
        AppState.refresh();
      } catch (e) { showToast("✗ " + e.message); }
      return;
    }

    const nextNum = String(DATA.clients.length + 1).padStart(3, "0");
    const cl = {
      id: "c" + (DATA.clients.length + 1), code: "CL-" + nextNum,
      name: fields.name, contact: fields.contact, email: fields.email, phone: fields.phone,
      city: fields.city, tier: fields.tier, creditLimit: fields.credit_limit, outstanding: 0,
      terms: fields.terms, since: "2026-06-10", status: "active", subUsers: [],
    };
    DATA.clients.push(cl);
    closeModal();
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
          <div class="form-field"><label>Pricing Tier</label><select id="f_tier">${tierOpts}</select></div>
          <div class="form-field">
            <label>Payment Terms</label>
            <select id="f_terms">
              ${["Advance only","Net 15","Net 30","Net 45"].map(t => `<option ${cl.terms === t ? "selected" : ""}>${t}</option>`).join("")}
            </select>
          </div>
          <div class="form-field"><label>Credit Limit ($)</label><input id="f_credit" type="number" value="${cl.creditLimit || 0}" /></div>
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
      tier: tierId,
      terms: Forms.val("f_terms"),
      credit_limit: parseFloat(Forms.val("f_credit")) || 0,
      status: Forms.val("f_cstatus"),
    };
    if (window.__AURUM_LIVE__ && window.API && isUuid(clientId)) {
      try { await API.clients.update(clientId, patch); }
      catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    cl.name = patch.name; cl.contact = patch.contact; cl.email = patch.email;
    cl.phone = patch.phone; cl.city = patch.city;
    cl.tier = tier?.name || tierId;
    cl.terms = patch.terms; cl.creditLimit = patch.credit_limit; cl.status = patch.status;
    closeModal();
    showToast(`✓ ${cl.name} updated`);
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
    const categoryOpts = DATA.catalogCategories.map(c =>
      `<option value="${c.id}" ${p?.categoryId === c.id ? 'selected' : ''}>${c.icon} ${c.name}</option>`
    ).join("");
    const metalOpts = ["yellow","white","rose","platinum","silver"].map(m =>
      `<option value="${m}" ${p?.metal === m ? 'selected' : ''}>${m.charAt(0).toUpperCase() + m.slice(1)} gold</option>`
    ).join("");
    const statusOpts = ["active","draft","archived"].map(s =>
      `<option value="${s}" ${p?.status === s ? 'selected' : ''}>${s.toUpperCase()}</option>`
    ).join("");

    Forms.open(
      isEdit ? `Edit Product: ${p.name}` : "Add New Product",
      isEdit ? `SKU ${p.sku} · last updated ${fmtDate(p.updatedAt)}` : "Add a product to your catalog",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Product Name *</label>
            <input id="f_name" value="${p?.name || ''}" placeholder="e.g. Solitaire Halo Ring" required />
          </div>
          <div class="form-field">
            <label>SKU *</label>
            <input id="f_sku" value="${p?.sku || ''}" placeholder="AUR-R-099" required />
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
            <label>Icon emoji</label>
            <select id="f_icon">
              ${["💍","📿","👂","📍","💎","💠","✨","🔶","🔸","💫"].map(i => `<option ${p?.icon === i ? 'selected' : ''}>${i}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label>Base Price ($) *</label>
            <input id="f_price" type="number" value="${p?.basePrice || ''}" placeholder="85000" required />
          </div>
          <div class="form-field">
            <label>In Stock</label>
            <input id="f_inventory" type="number" value="${p?.inventory ?? 0}" placeholder="10" />
          </div>
          <div class="form-field">
            <label>Status</label>
            <select id="f_status">${statusOpts}</select>
          </div>
          <div class="form-field full">
            <label>Stones / Materials</label>
            <input id="f_stones" value="${p?.stones || ''}" placeholder="e.g. Lab Diamond 0.75ct" />
          </div>
          <div class="form-field full">
            <label>Description</label>
            <textarea id="f_desc" rows="3" placeholder="Describe the product for clients...">${p?.description || ''}</textarea>
          </div>
          <div class="form-field">
            <label>Weight</label>
            <input id="f_weight" value="${p?.weight || ''}" placeholder="e.g. 5.2g" />
          </div>
          <div class="form-field">
            <label>Hallmark / Certification</label>
            <input id="f_hallmark" value="${p?.hallmark || ''}" placeholder="e.g. BIS 916 / IGI" />
          </div>
          <div class="form-field full">
            <label>Tags (comma separated)</label>
            <input id="f_tags" value="${(p?.tags || []).join(', ')}" placeholder="bridal, engagement, statement" />
          </div>
        </div>

        <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--color-border);display:flex;gap:18px;flex-wrap:wrap;">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;">
            <input id="f_clientVisible" type="checkbox" ${p?.clientVisible !== false ? 'checked' : ''} />
            🌐 Share with clients (visible in client catalog)
          </label>
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;">
            <input id="f_featured" type="checkbox" ${p?.featured ? 'checked' : ''} />
            ⭐ Featured (show in "Featured" section)
          </label>
        </div>
      `,
      isEdit ? "Save Changes" : "Add to Catalog",
      isEdit ? `Forms.submitEditProduct('${productId}')` : "Forms.submitProduct"
    );
  },

  _readProductFields() {
    return {
      name: Forms.val("f_name"),
      sku: Forms.val("f_sku"),
      categoryId: Forms.val("f_category"),
      metal: Forms.val("f_metal"),
      icon: Forms.val("f_icon"),
      basePrice: parseFloat(Forms.val("f_price")) || 0,
      inventory: parseInt(Forms.val("f_inventory")) || 0,
      status: Forms.val("f_status"),
      stones: Forms.val("f_stones") || "—",
      description: Forms.val("f_desc") || "",
      weight: Forms.val("f_weight") || "—",
      hallmark: Forms.val("f_hallmark") || "—",
      tags: Forms.val("f_tags").split(",").map(s => s.trim()).filter(Boolean),
      clientVisible: document.getElementById("f_clientVisible")?.checked !== false,
      featured: document.getElementById("f_featured")?.checked === true,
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
          id: row.id, sku: row.sku, name: row.name, category: cat?.name || "—",
          categoryId: row.category_id, metal: row.metal, icon: row.icon,
          basePrice: Number(row.base_price), stones: row.stones, description: row.description,
          weight: row.weight, hallmark: row.hallmark, tags: row.tags || [], inventory: row.inventory,
          status: row.status, clientVisible: row.client_visible, featured: row.featured,
          createdAt: (row.created_at||"").slice(0,10), updatedAt: (row.updated_at||"").slice(0,10),
        });
        closeModal();
        showToast(`✓ ${row.name} saved${row.client_visible ? ' (shared with clients)' : ''}`);
        AppState.refresh();
      } catch (e) { showToast("✗ " + e.message); }
      return;
    }

    DATA.catalog.push({
      id: "p" + (DATA.catalog.length + 1) + "_" + Date.now().toString(36).slice(-4),
      category: cat?.name || "—", createdAt: "2026-06-10", updatedAt: "2026-06-10", ...fields,
    });
    closeModal();
    showToast(`✓ ${fields.name} added to catalog`);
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
                <div style="font-size:11px;color:var(--color-text-muted);">${c.description || '—'} · ${count} product(s)</div>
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
      alert(`Cannot delete "${c.name}" — ${products.length} product(s) still in this category. Move or delete them first.`);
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
  newInvoice() {
    const clientOpts = DATA.clients.map(c => `<option value="${c.id}">${clientLabel(c.id)} (${c.tier})</option>`).join("");
    Forms.open(
      "New Invoice",
      "Create an invoice for a client",
      `
        <div class="form-grid">
          <div class="form-field">
            <label>Client *</label>
            <select id="f_client" required>${clientOpts}</select>
          </div>
          <div class="form-field">
            <label>Invoice Date</label>
            <input id="f_date" type="date" value="2026-05-15" />
          </div>
          <div class="form-field">
            <label>Due Date *</label>
            <input id="f_due" type="date" required />
          </div>
          <div class="form-field">
            <label>Number of items</label>
            <input id="f_items" type="number" value="1" min="1" />
          </div>
          <div class="form-field full">
            <label>Amount ($) *</label>
            <input id="f_amount" type="number" placeholder="125000" required />
          </div>
          <div class="form-field full">
    <label>Description</label>

    <input
        id="f_description"
        type="text"
        placeholder="Example: Gold Ring / Necklace / Pendant"
    />
</div>
          <div class="form-field full">
  <label>Invoice Photo</label>

  <div style="
    border:1px dashed var(--color-border);
    border-radius:18px;
    padding:16px;
    background:var(--color-surface);
  ">
    <input
      type="file"
      id="invoicePhoto"
      multiple
      accept="image/*,.pdf"
      style="margin-bottom:10px;"
    />

    <div style="font-size:12px;color:var(--color-text-muted);margin-bottom:14px;">
      JPG, PNG, PDF (Max 10MB each)
    </div>

    <div id="invoice-preview" style="
      display:grid;
      grid-template-columns:repeat(auto-fit,minmax(160px,1fr));
      gap:12px;
    ">
      <!-- preview cards will come here -->
    </div>
  </div>
</div>

<div class="form-field full">
  <label>Notes</label>
  <textarea
    id="f_notes"
    rows="4"
    placeholder="Optional invoice notes..."
    style="
      width:100%;
      min-height:110px;
      padding:14px 16px;
      border:1px solid var(--color-border);
      border-radius:16px;
      background:var(--color-surface);
      color:var(--color-text);
      font:inherit;
      resize:vertical;
      box-sizing:border-box;
      outline:none;
    "
  ></textarea>
</div>

<div class="form-field full">
  <label>Actions</label>

  <div style="
    display:flex;
    gap:12px;
    flex-wrap:wrap;
    margin-top:8px;
  ">
    <button type="button" class="btn" onclick="Forms.downloadInvoicePDFPreview()">
      Download PDF
    </button>

    <button type="button" class="btn" onclick="Forms.downloadInvoiceJPGPreview()">
      Download JPG
    </button>

    <button type="button" class="btn btn-primary" onclick="Forms.shareInvoicePreview()">
      Share Invoice
    </button>
  </div>

  <div style="
    margin-top:14px;
    background:#eef4ff;
    border:1px solid #d8e4ff;
    color:#3b5bcc;
    border-radius:12px;
    padding:12px 14px;
    font-size:13px;
  ">
    You can download the invoice in PDF or JPG format, or share it directly.
  </div>
</div>
      `,
      "Create Invoice",
      "Forms.submitInvoice"
    );
  },

  async submitInvoice() {
    const clientId = Forms.val("f_client");
    const client = clientById(clientId);
    const amount = parseFloat(Forms.val("f_amount"));
    const items = parseInt(Forms.val("f_items")) || 1;

    // Only images can be shown as a design in the invoice PDF. Store them as
    // (resized) data URLs — blob: URLs die on refresh and can't be relied on
    // inside the separate print window the PDF opens in.
    const invoiceFiles = Array.from(document.getElementById("invoicePhoto")?.files || [])
      .filter(file => file.type.startsWith("image/"));
    const invoicePhotoNames = invoiceFiles.map(file => file.name);
    const invoicePhotoUrls = await Promise.all(invoiceFiles.map(file => Forms._imageToDataUrl(file)));
    if (window.__AURUM_LIVE__ && window.API) {
      try {
        const row = await API.invoices.create({
          client_id: clientId,
          issue_date: Forms.val("f_date") || undefined,
          due_date: Forms.val("f_due"),
          amount, items,
          notes: Forms.val("f_notes") || undefined,
        });
        DATA.invoices.push({
        id: row.invoice_number,
        clientId: row.client_id,
        clientName: row.client?.name || client?.name || "",
        date: row.issue_date,
        dueDate: row.due_date,
        amount: Number(row.amount),
         paid: Number(row.paid) || 0,
         status: row.status,
         items,
         notes: Forms.val("f_notes") || "",
         invoicePhotoNames,
         invoicePhotoUrls
        });
        if (client) client.outstanding += amount;
        closeModal();
        showToast(`✓ Invoice ${row.invoice_number} saved`);
        AppState.refresh();
      } catch (e) { showToast("✗ " + e.message); }
      return;
    }

    const nextNum = String(DATA.invoices.length + 40).padStart(4, "0");
    const inv = {
  id: "INV-2026-" + nextNum,
  clientId,
  clientName: client?.name || "",
  date: Forms.val("f_date"),
  dueDate: Forms.val("f_due"),
  amount,
  paid: 0,
  status: "unpaid",
  items,
  notes: Forms.val("f_notes") || "",
  invoicePhotoNames,
  invoicePhotoUrls
};
    DATA.invoices.push(inv);
    if (client) client.outstanding += amount;
    closeModal();
    showToast(`✓ Invoice ${inv.id} created`);
    AppState.refresh();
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
  newPayment() {
    const unpaidInvs = DATA.invoices.filter(i => i.paid < i.amount);
    const invOpts = unpaidInvs.map(i =>
      `<option value="${i.id}">${i.id} — ${i.clientName} — Balance ${inr(i.amount - i.paid)}</option>`
    ).join("");
    Forms.open(
      "Record Payment",
      "Log a payment received against an invoice",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Invoice *</label>
            <select id="f_invoice" required>${invOpts}</select>
          </div>
          <div class="form-field">
            <label>Date</label>
            <input id="f_date" type="date" value="2026-05-15" />
          </div>
          <div class="form-field">
            <label>Mode</label>
            <select id="f_mode">
              <option>Bank Transfer</option>
              <option>UPI</option>
              <option>Cash</option>
              <option>Cheque</option>
              <option>Online Gateway</option>
              <option>Card</option>
            </select>
          </div>
          <div class="form-field full">
            <label>Amount ($) *</label>
            <input id="f_amount" type="number" placeholder="50000" required />
          </div>
        </div>
        <div class="field" style="margin-top:16px;">
  <label class="field-label">Notes</label>
  <textarea
    id="paymentNotes"
    rows="4"
    placeholder="Add notes about this payment..."
    style="
      width:100%;
      min-height:110px;
      padding:14px 16px;
      border:1px solid var(--color-border);
      border-radius:16px;
      background:var(--color-surface);
      color:var(--color-text);
      font:inherit;
      resize:vertical;
      box-sizing:border-box;
      outline:none;
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.35);
    "
  ></textarea>
</div>
 <div class="field" style="margin-top:16px;">
  <label class="field-label">Upload Payment Screenshot</label>
  <input
    type="file"
    id="paymentProof"
    accept="image/*,.pdf" multiple
    style="
      width:100%;
      padding:14px 16px;
      border:1px solid var(--color-border);
      border-radius:16px;
      background:var(--color-surface);
      color:var(--color-text);
      font:inherit;
      box-sizing:border-box;
      cursor:pointer;
    "
  />
  <div style="font-size:12px;color:var(--color-text-muted);margin-top:8px;">
    Upload screenshot / receipt / payment proof
  </div>
</div>

        
      `,
      "Record Payment",
      "Forms.submitPayment"
    );
  },

  async submitPayment() {
    const invId = Forms.val("f_invoice");
    const inv = DATA.invoices.find(i => i.id === invId);
    const amount = parseFloat(Forms.val("f_amount"));
    const notes = document.getElementById("paymentNotes")?.value?.trim() || "";
    const paymentProofFile = document.getElementById("paymentProof")?.files?.[0] || null;
    if (!inv) { closeModal(); return; }
    // Image proofs → resized data URLs so they can be shown inside the invoice PDF
    const proofImages = Array.from(document.getElementById("paymentProof")?.files || [])
      .filter(f => f.type.startsWith("image/"));
    const proofUrls = await Promise.all(proofImages.map(f => Forms._imageToDataUrl(f)));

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
          amount, mode: modeLabel, invoice: invId, screenshots: proofUrls,
        });
        inv.paid = res.newPaid;
        inv.status = res.newStatus;
        const cl = clientById(inv.clientId);
        if (cl) {
          cl.outstanding = Math.max(0, cl.outstanding - amount);
          if (cl.status === "credit-hold" && cl.outstanding <= cl.creditLimit) cl.status = "active";
        }
        closeModal();
        showToast(`✓ Payment ${DATA.payments[DATA.payments.length-1].id} saved`);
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
    };
    p.status = "Pending";
p.screenshots = proofUrls;
p.screenshot =
    document.getElementById("paymentProof")?.files?.[0] || null;

DATA.payments.push(p);
if (!DATA.notifications)
    DATA.notifications = [];

DATA.notifications.unshift({

    id: "NTF-" + Date.now(),

    type: "payment",

    paymentId: p.id,

    invoiceId: invId,

    clientId: inv.clientId,

    title: "Payment Approval Required",

    text: `${inv.clientName} submitted a payment of $${amount} for Invoice ${invId}.`,

    unread: true,

    status: "Pending",

    createdAt: new Date().toISOString()

});
inv.status = "payment_pending";
   if (!DATA.notifications)
    DATA.notifications = [];

DATA.notifications.unshift({

    id: "NTF-" + Date.now(),

    type: "payment",

    invoiceId: invId,

    paymentId: p.id,

    clientId: inv.clientId,

    title: "Payment Approval Required",

    text:
        `${inv.clientName} submitted a payment of $${amount} for Invoice ${invId}.`,

    unread: true,

    status: "Pending",

    createdAt: new Date().toISOString()

});
p.status = "Pending";

inv.status = "payment_pending";
    const cl = clientById(inv.clientId);
    if (cl) {
      cl.outstanding = Math.max(0, cl.outstanding - amount);
      if (cl.status === "credit-hold" && cl.outstanding <= cl.creditLimit) {
        cl.status = "active";
        showToast(`✓ ${cl.name} auto-released from credit hold`);
      }
    }

    closeModal();
    showToast(`✓ Payment ${p.id} recorded`);
    AppState.refresh();
  },


  // ---------- Invite Member ----------
  newMember() {
    const roleOpts = (DATA.roles || []).filter(r => r.id !== "client").map(r =>
      `<option value="${r.id}">${r.icon} ${r.name}</option>`).join("");
    const deptOpts = `<option value="">— None —</option>` + (DATA.departments || []).map(d =>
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
        </div>
        <div style="background:var(--color-primary-soft);padding:10px 12px;border-radius:8px;font-size:12px;margin-top:10px;">
          📧 An invitation email will be sent. They'll set their own password on first login.
        </div>
      `,
      "Send Invitation",
      "Forms.submitMember"
    );
  },

  async submitMember() {
    const fields = {
      name:         Forms.val("f_name"),
      email:        Forms.val("f_email"),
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
        showToast(`✓ ${profile.name} invited — saved to Supabase`);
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
    Forms.open(
      "Add Team Member",
      "Create a login for your employee — you choose what they can access",
      `
        <div class="form-grid">
          <div class="form-field full">
            <label>Name *</label>
            <input id="f_name" placeholder="Employee name" required />
          </div>
          <div class="form-field">
            <label>Email (used as their login ID) *</label>
            <input id="f_email" type="email" placeholder="email@company.com" required />
          </div>
          <div class="form-field">
            <label>Password *</label>
            <input id="f_password" type="text" placeholder="Set a password for them" required />
          </div>
        </div>
        <div class="form-field full" style="margin-top:10px;">
          <label>Permissions</label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px;">
            <label style="font-size:13px;display:flex;align-items:center;gap:6px;"><input type="checkbox" id="perm_view" checked /> 👁 View</label>
            <label style="font-size:13px;display:flex;align-items:center;gap:6px;"><input type="checkbox" id="perm_editor" /> ✏️ Editor</label>
            <label style="font-size:13px;display:flex;align-items:center;gap:6px;"><input type="checkbox" id="perm_delete" /> 🗑 Delete</label>
            <label style="font-size:13px;display:flex;align-items:center;gap:6px;"><input type="checkbox" id="perm_payment" /> 💳 Payment</label>
            <label style="font-size:13px;display:flex;align-items:center;gap:6px;"><input type="checkbox" id="perm_invoice" /> 🧾 Invoice</label>
            <label style="font-size:13px;display:flex;align-items:center;gap:6px;"><input type="checkbox" id="perm_archive" /> 📥 Archive</label>
          </div>
        </div>
        <div style="background:var(--color-success-soft);padding:10px 12px;border-radius:8px;font-size:12px;margin-top:10px;color:var(--color-success);">
          🔒 They'll sign in with this email + password from the "Sign in as a team member" link on the login page.
          They'll only ever see their own permissions here — never anyone else's, and never Aurum's internal factory cost or margin data.
        </div>
      `,
      "Create Login",
      "Forms.submitSubUser"
    );
  },

  submitSubUser() {
    const cl = ClientPortal.getClient();
    if (!cl) return;
    const name = Forms.val("f_name");
    const email = Forms.val("f_email");
    const password = Forms.val("f_password");
    if (!name || !email || !password) {
      showToast("✗ Name, email and password are required");
      return;
    }
    cl.subUsers = cl.subUsers || [];
    if (cl.subUsers.some(s => (s.email || "").toLowerCase() === email.toLowerCase())) {
      showToast("✗ A team member with that email already exists");
      return;
    }
    const perm = id => document.getElementById(id)?.checked || false;
    cl.subUsers.push({
      id: "su_" + Date.now(),
      name, email, password,
      permissions: {
        view:    perm("perm_view"),
        editor:  perm("perm_editor"),
        delete:  perm("perm_delete"),
        payment: perm("perm_payment"),
        invoice: perm("perm_invoice"),
        archive: perm("perm_archive"),
      },
      active: true,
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
      "Give a team member something to do — they'll see it on their dashboard",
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
            <input id="f_due" type="date" />
          </div>
        </div>
        <div style="background:var(--color-warning-soft);padding:10px 12px;border-radius:8px;font-size:12px;margin-top:10px;color:var(--color-warning);">
          ⚠ The assignee must already have the selected permission — grant it on the Team page first if needed.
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

    const invoice = DATA.invoices.find(i => i.id === invoiceId);

    if (!invoice) {
        showToast("Invoice not found");
        return;
    }

    this.newPayment();

    setTimeout(() => {

        document.getElementById("f_invoice").value = invoice.id;

        document.getElementById("f_invoice").disabled = true;

        document.getElementById("f_amount").value =
            invoice.amount - invoice.paid;

    },100);
    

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
};// TEST 12345