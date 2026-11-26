/* ===========================================
   Voice Order Module
   =========================================== */

const VoiceOrder = {
  step: 1, // 1=record, 2=transcribing, 3=form, 4=submitted

  render(role) {
    if (VoiceOrder.step === 1) return VoiceOrder.renderRecord();
    if (VoiceOrder.step === 2) return VoiceOrder.renderTranscribing();
    if (VoiceOrder.step === 3) return VoiceOrder.renderForm();
    if (VoiceOrder.step === 4) return VoiceOrder.renderSuccess();
  },

  renderRecord() {
    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Custom Order - Voice Submission</h1>
          <div class="page-sub">Just speak your requirements. We'll fill the form for you.</div>
        </div>
      </div>

      <div class="voice-card">
        <div style="font-size:13px;color:var(--color-text-soft);margin-bottom:6px;">Step 1 of 3</div>
        <h2 style="margin:0 0 6px;font-size:22px;letter-spacing:-0.3px;">Tap the mic and describe your design</h2>
        <p style="color:var(--color-text-muted);margin:0 0 12px;font-size:13px;">Speak naturally in English, Hindi, or Gujarati. Include metal, stones, budget, and size if you can.</p>

        <button class="mic-button" id="micBtn" onclick="VoiceOrder.startRecording()">🎤</button>

        <div style="font-size:12px;color:var(--color-text-muted);margin-top:8px;">
          🌐 Auto-detect: English / हिन्दी / ગુજરાતી
        </div>

        <div style="background:var(--color-surface-2);border-radius:10px;padding:16px;margin-top:24px;text-align:left;font-size:13px;">
          <strong style="font-size:12px;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:0.5px;">💡 Example you could say:</strong>
          <p style="margin:8px 0 0;color:var(--color-text-soft);font-style:italic;">
            "I want a yellow gold engagement ring with a 1.5 carat lab-grown diamond, halo setting, ring size US 6.5. Budget around $4,500."
          </p>
        </div>

        <div style="margin-top:18px;display:flex;gap:8px;justify-content:center;">
          <button class="btn" onclick="navigate('catalog')">Browse catalog instead</button>
          <button class="btn" onclick="VoiceOrder.skipToForm()">Type manually</button>
        </div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  // Holds the real recorded audio { blob, file, mimeType, durationSec } until
  // submit(), same in-memory-until-upload pattern already used for
  // pendingImage below - nothing here ever touches localStorage.
  pendingRecording: null,
  _mediaRecorder: null,
  _mediaStream: null,
  _recordChunks: [],
  _recordStartedAt: null,
  _previewUrl: null, // object URL for the in-page playback preview only

  async startRecording() {
    const btn = document.getElementById("micBtn");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      showToast('✗ Your browser doesn\'t support microphone recording - use "Type manually" instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      VoiceOrder._mediaStream = stream;
      const preferred = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"];
      const mimeType = preferred.find(t => {
        try { return MediaRecorder.isTypeSupported?.(t); } catch (e) { return false; }
      }) || "";
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      VoiceOrder._recordChunks = [];
      recorder.ondataavailable = e => { if (e.data && e.data.size > 0) VoiceOrder._recordChunks.push(e.data); };
      recorder.onstop = () => VoiceOrder._finishRecording();
      VoiceOrder._mediaRecorder = recorder;
      VoiceOrder._recordStartedAt = Date.now();
      recorder.start();
      VoiceOrder._startRecognition();
      btn.classList.add("recording");
      btn.innerHTML = "⏹";
      btn.onclick = () => VoiceOrder.stopRecording();
      showToast("🎤 Recording... speak naturally");
    } catch (err) {
      showToast("✗ Microphone access denied or unavailable: " + (err.message || err));
    }
  },

  stopRecording() {
    if (VoiceOrder._mediaRecorder && VoiceOrder._mediaRecorder.state !== "inactive") {
      VoiceOrder._mediaRecorder.stop(); // onstop -> _finishRecording()
    }
    // Always release the mic so the browser's recording indicator turns off,
    // even if nothing was actually captured.
    VoiceOrder._stopRecognition();
    if (VoiceOrder._mediaStream) {
      VoiceOrder._mediaStream.getTracks().forEach(t => t.stop());
      VoiceOrder._mediaStream = null;
    }
    if (!VoiceOrder._mediaRecorder) {
      // Recording never actually started (e.g. mic permission was denied) -
      // fall through to the form so the client can still type manually.
      VoiceOrder.step = 3;
      AppState.refresh();
    }
  },

  _finishRecording() {
    const durationSec = VoiceOrder._recordStartedAt ? Math.round((Date.now() - VoiceOrder._recordStartedAt) / 1000) : null;
    const mimeType = VoiceOrder._mediaRecorder?.mimeType || "audio/webm";
    const blob = new Blob(VoiceOrder._recordChunks, { type: mimeType });
    const ext = mimeType.includes("mp4") ? "m4a" : mimeType.includes("ogg") ? "ogg" : "webm";
    const file = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: mimeType });
    VoiceOrder.pendingRecording = { blob, file, mimeType, durationSec };
    VoiceOrder._recordChunks = [];
    VoiceOrder._mediaRecorder = null;
    if (VoiceOrder._previewUrl) { URL.revokeObjectURL(VoiceOrder._previewUrl); }
    VoiceOrder._previewUrl = URL.createObjectURL(blob);
    VoiceOrder.step = 2;
    AppState.refresh();
    VoiceOrder._transcribe();
  },

  _liveTranscript: "",
  transcript: "",
  fields: null,
  transcriptSource: "none",

  _startRecognition() {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    VoiceOrder._liveTranscript = "";
    if (!Rec) return;
    const rec = new Rec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";
    rec.onresult = (event) => {
      let text = "";
      for (let i = 0; i < event.results.length; i++) text += event.results[i][0].transcript + " ";
      VoiceOrder._liveTranscript = text.trim();
    };
    try { rec.start(); VoiceOrder._recognition = rec; } catch (err) { VoiceOrder._recognition = null; }
  },

  _stopRecognition() {
    try { VoiceOrder._recognition?.stop(); } catch (err) { /* already stopped */ }
    VoiceOrder._recognition = null;
  },

  async _transcribe() {
    const browserText = VoiceOrder._liveTranscript || "";
    let transcript = browserText;
    let fields = VoiceOrder.extractFields(browserText);
    let source = browserText ? "browser" : "none";
    if (window.API?.commerce?.transcribe && (VoiceOrder.pendingRecording?.file || browserText)) {
      try {
        const res = await API.commerce.transcribe({
          file: VoiceOrder.pendingRecording?.file,
          transcript: browserText,
        });
        if (res.transcript) transcript = res.transcript;
        if (res.fields) fields = res.fields;
        source = res.source || source;
      } catch (err) {
        console.warn("[VoiceOrder] transcription", err);
      }
    }
    VoiceOrder.transcript = transcript;
    VoiceOrder.fields = fields;
    VoiceOrder.transcriptSource = source;
    VoiceOrder.step = 3;
    AppState.refresh();
  },

  extractFields(transcript) {
    const text = String(transcript || "").trim();
    const lower = text.toLowerCase();
    const metals = [
      ["925 silver", "925-silver"], ["sterling", "925-silver"],
      ["9k gold", "9k"], ["9k", "9k"],
      ["10k gold", "10k"], ["10k", "10k"],
      ["14k gold", "14k"], ["14k", "14k"],
      ["18k gold", "18k"], ["18k", "18k"],
      ["22k gold", "22k"], ["22k", "22k"],
      ["titanium", "titanium"], ["brass", "brass"], ["steel", "steel"],
      ["rose gold", "rose"], ["white gold", "white"], ["yellow gold", "yellow"],
      ["platinum", "platinum"], ["silver", "925-silver"], ["gold", "14k"],
    ];
    let metal = null;
    for (const [needle, label] of metals) { if (lower.includes(needle)) { metal = label; break; } }
    const stones = ["diamond", "ruby", "emerald", "sapphire", "moissanite", "opal", "pearl"];
    const stoneHit = stones.find(s => lower.includes(s)) || null;
    const stone = stoneHit ? stoneHit.charAt(0).toUpperCase() + stoneHit.slice(1) : null;
    const sizeMatch = lower.match(/(?:ring\s*)?size\s*(?:us\s*)?#?\s*(\d{1,2}(?:\.\d)?)/) || lower.match(/\bus\s*#?\s*(\d{1,2}(?:\.\d)?)\b/);
    const money = lower.match(/\$\s*([0-9][0-9,]*(?:\.\d{1,2})?)/) || lower.match(/\b([0-9][0-9,]*(?:\.\d{1,2})?)\s*(?:dollars|usd)\b/);
    const thou = lower.match(/\b(\d+(?:\.\d+)?)\s*thousand\b/);
    const budget = money ? Number(money[1].replace(/,/g, "")) : thou ? Math.round(Number(thou[1]) * 1000) : null;
    const carat = (lower.match(/(\d+(?:\.\d+)?)\s*(?:carat|carats|\bct\b)/) || [])[1] || null;
    const kind = /earring/.test(lower) ? "Earrings" : /necklace/.test(lower) ? "Necklace" : /bracelet/.test(lower) ? "Bracelet" : /pendant/.test(lower) ? "Pendant" : /ring/.test(lower) ? "Ring" : "Custom Piece";
    const diamondType = /lab[-\s]?grown/.test(lower) ? "Lab-grown" : stoneHit === "moissanite" ? "Moissanite" : stoneHit === "diamond" ? "Natural" : null;
    return {
      transcript: text,
      title: [metal, carat ? carat + "ct" : null, stone, kind].filter(Boolean).join(" "),
      metal, stone, diamondType,
      size: sizeMatch ? `US ${sizeMatch[1]}` : null,
      budget: Number.isFinite(budget) ? budget : null,
      carat,
      confidence: {
        metal: metal ? "high" : "low",
        stone: stone ? "high" : "low",
        size: sizeMatch ? "high" : "low",
        budget: Number.isFinite(budget) ? "high" : "low",
      },
    };
  },

  renderTranscribing() {
    const html = `
      <div class="voice-card">
        <div style="font-size:13px;color:var(--color-text-soft);margin-bottom:6px;">Step 2 of 3</div>
        <h2 style="margin:0 0 6px;font-size:22px;">Transcribing your voice note...</h2>
        <p style="color:var(--color-text-muted);margin:0;font-size:13px;">Reading metal, stone, size, and budget from your recording</p>

        <div style="font-size:80px;margin:30px 0;">🔊</div>

        <div style="background:var(--color-surface-2);border-radius:10px;padding:16px;text-align:left;font-size:13px;">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
            <div class="progress" style="flex:1;"><div class="progress-bar" style="width:75%;"></div></div>
            <span style="font-size:11px;color:var(--color-text-muted);">75%</span>
          </div>
          <div style="font-size:12px;color:var(--color-text-soft);">
            ✓ Recording captured · Transcribing
          </div>
        </div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  pendingImage: null, // holds { name, dataUrl, file } for the reference photo the client picks, until submit

  previewReferenceImage(input) {
    const file = input.files?.[0];
    const preview = document.getElementById("voiceRefImagePreview");
    if (VoiceOrder._imagePreviewUrl) {
      URL.revokeObjectURL(VoiceOrder._imagePreviewUrl);
      VoiceOrder._imagePreviewUrl = null;
    }
    if (!file) { VoiceOrder.pendingImage = null; if (preview) preview.innerHTML = ""; return; }
    const url = URL.createObjectURL(file);
    VoiceOrder._imagePreviewUrl = url;
    VoiceOrder.pendingImage = { name: file.name, dataUrl: url, file };
    if (preview) preview.innerHTML = `<img src="${url}" style="max-height:120px;border-radius:8px;border:1px solid var(--color-border);" />`;
  },

  renderForm() {
    const f = VoiceOrder.fields || {};
    const low = (key) => f.confidence && f.confidence[key] === "low" ? " low-conf" : "";
    const opt = (list, current) => list.map(m => `<option ${current === m ? "selected" : ""}>${m}</option>`).join("");
    const transcript = VoiceOrder.transcript
      ? esc(VoiceOrder.transcript)
      : "No speech was detected. Fill in the fields yourself. The recording is still saved with the order.";
    const source = VoiceOrder.transcriptSource === "browser" ? "on-device speech recognition" : "no transcript";
    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Review &amp; Submit</h1>
          <div class="page-sub">We've pre-filled this form from your voice note. Edit anything that's wrong.</div>
        </div>
      </div>

      <div class="voice-card" style="text-align:left;">
        <div style="font-size:13px;color:var(--color-text-soft);margin-bottom:14px;">Step 3 of 3 · 🎤 ${VoiceOrder.pendingRecording ? "Voice note attached" : "No recording - typed notes only"}</div>

        ${VoiceOrder.pendingRecording ? `
        <div class="form-field full" style="margin-bottom:14px;">
          <label>Your recording${VoiceOrder.pendingRecording.durationSec ? ` (${VoiceOrder.pendingRecording.durationSec}s)` : ""}</label>
          <audio controls playsinline preload="auto" src="${VoiceOrder._previewUrl}" style="width:100%;"
            onloadedmetadata="if (this.duration === Infinity) { this.currentTime = 1e101; this.ontimeupdate = () => { this.ontimeupdate = null; this.currentTime = 0; }; }"></audio>
        </div>` : ""}

        <div class="transcript-box">
          <strong style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:0.5px;">Transcript · ${source}</strong>
          <p style="margin:6px 0 0;">${transcript}</p>
        </div>

        <div class="form-grid">
          <div class="form-field full">
            <label>Design name</label>
            <input id="vo_title" value="${esc(f.title || "")}" />
          </div>
          <div class="form-field${low("metal")}">
            <label>Metal type${f.confidence?.metal === "low" ? " · confirm" : ""}</label>
            <select id="vo_metal">${metalOptions(f.metal || "14k")}</select>
          </div>
          <div class="form-field${low("stone")}">
            <label>Diamond type${f.confidence?.stone === "low" ? " · confirm" : ""}</label>
            <select id="vo_diamond">${diamondTypeOptions(f.diamondType || "None")}</select>
          </div>
          <div class="form-field">
            <label>Gemstone</label>
            <input id="vo_gem" value="${esc(f.stone || "None")}" />
          </div>
          <div class="form-field${low("size")}">
            <label>Ring size${f.confidence?.size === "low" ? " · confirm" : ""}</label>
            <input id="vo_size" value="${esc(f.size || "")}" />
          </div>
          <div class="form-field${low("budget")}">
            <label>Budget USD${f.confidence?.budget === "low" ? " · confirm" : ""}</label>
            <input id="vo_budget" value="${f.budget != null ? esc(String(f.budget)) : ""}" />
          </div>
          <div class="form-field">
            <label>Need by</label>
            <input id="vo_due" type="date" min="${todayISODate()}" />
          </div>
          <div class="form-field full">
            <label>Additional notes</label>
            <textarea id="vo_notes" rows="3">${esc(f.carat ? f.carat + " carat. " : "")}${esc(VoiceOrder.transcript || "")}</textarea>
          </div>
          <div class="form-field full">
            <label>Reference Images (optional)</label>
            <div id="voiceRefImagePreview" style="margin-bottom:8px;"></div>
            <div style="border:2px dashed var(--color-border-strong);padding:24px;border-radius:8px;text-align:center;color:var(--color-text-muted);font-size:13px;cursor:pointer;" onclick="document.getElementById('voiceRefImageInput').click()">
              📎 Drag &amp; drop reference images or click to upload
            </div>
            <input id="voiceRefImageInput" type="file" accept="image/*" style="display:none;" onchange="VoiceOrder.previewReferenceImage(this)" />
          </div>
        </div>

        <div style="display:flex;gap:8px;margin-top:18px;justify-content:flex-end;">
          <button class="btn" onclick="VoiceOrder.reRecord()">← Re-record</button>
          <button class="btn btn-primary" onclick="VoiceOrder.submit()">Submit Order →</button>
        </div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  async submit() {
    // Read the reviewed form fields and create a REAL card on the design board.
    const get = id => document.getElementById(id)?.value || "";
    if (typeof dueDateIsPast === "function" && dueDateIsPast(get("vo_due"))) {
      showToast("Due date cannot be before today");
      return;
    }
    const title = get("vo_title") || "Custom Voice Order";
    const vals = [title, get("vo_metal"), get("vo_diamond"), get("vo_gem"), get("vo_size"), get("vo_budget"), get("vo_due"), get("vo_notes")];

    const boardId = (typeof Session !== "undefined" && Session.designBoardId && Session.designBoardId()) || null;
    const board = boardId ? (DATA.boards || []).find(b => b.id === boardId) : null;
    const firstCol = board?.columns?.[0]?.id || null;
    const clientId = (typeof Session !== "undefined" && Session.clientId && Session.clientId()) || null;

    const budgetNum = parseFloat((vals[5] || "").replace(/[^\d.]/g, "")) || 0;
    const image = VoiceOrder.pendingImage;
    VoiceOrder.pendingImage = null;
    const recording = VoiceOrder.pendingRecording;
    VoiceOrder.pendingRecording = null;
    if (VoiceOrder._previewUrl) { URL.revokeObjectURL(VoiceOrder._previewUrl); VoiceOrder._previewUrl = null; }

    if (window.__AURUM_LIVE__ && window.API && board && firstCol && /^[0-9a-f-]{36}$/i.test(firstCol)) {
      try {
        const row = await API.cards.create({
          boardId: board.id,
          columnId: firstCol,
          title,
          description: (vals[7] || "") + "\n\n[Submitted via voice order]",
          clientId,
          priority: "high",
          metal: (vals[1] || "yellow").toLowerCase().split(" ")[0],
          icon: "💍",
          labels: ["Custom"],
          budget: budgetNum,
          dueDate: vals[6] || null,
          diamondType: vals[2] || "-",
          gemstone: vals[3] || "None",
          size: vals[4] || "-",
        });
        VoiceOrder.lastOrderCode = row.code;
        const localCard = (typeof mapApiCardToLocal === "function") ? mapApiCardToLocal(row) : null;
        if (localCard) {
          localCard.approvalStatus = "pending"; // pending | approved | rejected - marks it as a client-submitted request
          localCard.clientCode = (typeof clientById === "function" && clientById(clientId)?.code) || null;
          DATA.cards.push(localCard);
          bringCardToColumnTop(localCard);
        }
        // The approval list only reads approval_status from the database.
        // Setting it on the local card left the owner's Awaiting Approval
        // empty after this order was uploaded.
        if (window.API?.cards?.update && row.id) {
          try {
            await API.cards.update(row.id, { approval_status: "pending", _activity: "card_submitted" });
          } catch (e) {
            console.warn("[VoiceOrder] Could not persist initial approval_status", e);
          }
        }
        if (image?.file && window.API.files?.upload) {
          // Show the base64 preview immediately (in-memory only) so the UI
          // feels instant - this is never written to localStorage (see
          // persistClientCardMedia in client-portal.js), only held on the
          // live DATA.cards object for this session.
          if (localCard) localCard.coverImage = image.dataUrl;
          try {
            const ownerIdForUpload = row.id || row.code || row?.dbId || row?.code;
            const uploadedImg = await API.files.upload({ file: image.file, ownerType: "card", ownerId: ownerIdForUpload, visibility: "private" });
            if (localCard) {
              localCard.attachments = localCard.attachments || [];
              localCard.attachments.push({
                name: image.name, type: "image",
                size: image.file.size > 1048576 ? (image.file.size/1048576).toFixed(1) + " MB" : Math.round(image.file.size/1024) + " KB",
                url: uploadedImg.url || null,
                fileId: uploadedImg.id || null,
              });
            }
            // ROOT-CAUSE FIX: the upload above only writes a row to the
            // `files` table (owner_type: "card", owner_id: <card>) - it does
            // NOT link it back to the card as its cover. Without this PATCH,
            // the card's cover_file_id column stays null, so the next time
            // ANY browser (including this one, after a refresh) reloads the
            // card from /api/bootstrap, mapCards() can't resolve a coverImage
            // for it - the same bug already fixed for the New Design form
            // (forms.js) but missing here in the voice-order submission path.
            try {
              await API.cards.update(row.id, { cover_file_id: uploadedImg.id });
              // Swap the in-memory preview for the real, now-persistent URL.
              // This (not the base64) is what persistClientCardMedia will
              // actually cache to localStorage below.
              if (localCard) {
                localCard.coverImage = uploadedImg.url || localCard.coverImage;
                localCard.coverFileId = uploadedImg.id || null;
              }
            } catch (linkErr) {
              console.warn("[VoiceOrder] Could not link cover_file_id to card", linkErr);
            }
          } catch (imgErr) {
            showToast("✓ Order saved - image upload failed: " + imgErr.message);
          }
          if (localCard && typeof persistClientCardMedia === "function") persistClientCardMedia(localCard);
        }
        if (recording?.file && window.API.files?.upload) {
          try {
            const uploadedAudio = await API.files.upload({ file: recording.file, ownerType: "card", ownerId: row.id, visibility: "private" });
            try {
              // Same link-back step the cover photo needed above: without
              // this PATCH, the card's voice_note_file_id stays null and the
              // recording can never be resolved again after a refresh, even
              // though the audio itself is already safely sitting in DO
              // Spaces at this point.
              await API.cards.update(row.id, { voiceNoteFileId: uploadedAudio.id });
              if (localCard) {
                // Real backend URL - this (not a blob: preview URL) is what
                // persistClientCardMedia caches and what playVoice() plays.
                localCard.voiceNote = uploadedAudio.url || null;
                if (typeof persistClientCardMedia === "function") persistClientCardMedia(localCard);
              }
            } catch (linkErr) {
              console.warn("[VoiceOrder] Could not link voiceNoteFileId to card", linkErr);
            }
          } catch (audioErr) {
            showToast("✓ Order saved - voice note upload failed: " + audioErr.message);
          }
        }
        showToast(`✓ Order ${row.code} saved`);
        VoiceOrder._notifyNewRequest(localCard || { id: row.code, title }, clientId);
      } catch (e) {
        showToast("✗ Could not save order: " + e.message);
        return;
      }
    } else {
      // Demo / no-backend mode: still create a real card locally so the
      // request actually shows up on boards + dashboards + notifications.
      const newCard = VoiceOrder._createDemoCard({ title, board, clientId, budgetNum, vals, image });
      DATA.cards.push(newCard);
      bringCardToColumnTop(newCard);
      VoiceOrder.lastOrderCode = newCard.id;
      showToast(`✓ Order ${newCard.id} submitted`);
      VoiceOrder._notifyNewRequest(newCard, clientId);
    }

    VoiceOrder.step = 4;
    AppState.refresh();
  },
  lastOrderCode: null,

  reRecord() {
    VoiceOrder.pendingRecording = null;
    if (VoiceOrder._previewUrl) { URL.revokeObjectURL(VoiceOrder._previewUrl); VoiceOrder._previewUrl = null; }
    VoiceOrder.step = 1;
    AppState.refresh();
  },

  // Used by forms.js's OWN client-order submission flow (Forms.submitClientOrderCard),
  // a separate code path from this file's own submit() above, after it uploads a
  // voice note and gets back a real backend URL. Caches that real URL (never
  // base64/blob) against the card via the same self-pruning cache client-portal.js
  // uses everywhere else.
  _persistVoiceNoteLocally(cardId, voiceUrl) {
    const c = DATA.cards.find(x => x.id === cardId);
    if (!c) return;
    c.voiceNote = voiceUrl;
    if (typeof persistClientCardMedia === "function") persistClientCardMedia(c);
  },

  // Build a new card object for demo/no-backend mode
  _createDemoCard({ title, board, clientId, budgetNum, vals, image }) {
    const b = board || (DATA.boards || []).find(bd => bd.name === "Custom Design Pipeline") || (DATA.boards || [])[0];
    const firstColId = b?.columns?.[0]?.id || "new";
    const client = clientById(clientId);
    const nextId = "DES-" + (500 + DATA.cards.length + Math.floor(Math.random() * 50));
    return {
      id: nextId,
      boardId: b?.id || "b1",
      title,
      clientId,
      clientName: client?.name || "Internal",
      status: firstColId, // lands in "New Design"
      priority: "high",
      metal: (vals[1] || "yellow").toLowerCase().split(" ")[0],
      icon: "💍",
      labels: ["Custom"],
      assignees: [],
      watchers: [],
      opportunity: 50,
      budget: budgetNum,
      dueDate: vals[6] || null,
      description: (vals[7] || "") + "\n\n[Submitted via voice order]",
      diamondType: vals[2] || "-",
      gemstone: vals[3] || "None",
      size: vals[4] || "-",
      estimateHrs: 10,
      actualHrs: 0,
      createdAt: new Date().toISOString().slice(0, 10),
      archived: false,
      attachments: image ? [{
        name: image.name, type: "image",
        size: image.file ? (image.file.size > 1048576 ? (image.file.size/1048576).toFixed(1) + " MB" : Math.round(image.file.size/1024) + " KB") : "",
        dataUrl: image.dataUrl,
      }] : [],
      checklists: [],
      comments: [],
      timelogs: [],
      hasVoiceNote: true,
      approvalStatus: "pending", // pending | approved | rejected - marks it as a client-submitted request
      clientCode: client?.code || null,
      activity: [{ time: "just now", text: "New design request submitted by client" }],
    };
  },

  // Notify Owner + Sales that a client submitted a new design request
  _notifyNewRequest(card, clientId) {
    const client = clientById(clientId);
    if (typeof notifyRoles === "function") {
      notifyRoles(["owner", "sales"], {
        type: "design_request",
        level: "info",
        cardId: card.id,
        clientId,
        text: `${client?.name || "A client"} submitted a new design request - "${card.title}" (${card.id}) is awaiting approval`,
      });
    }
  },

  renderSuccess() {
    const html = `
      <div class="voice-card" style="padding:60px 32px;">
        <div style="font-size:80px;margin-bottom:14px;">✨</div>
        <h2 style="margin:0 0 8px;font-size:24px;letter-spacing:-0.3px;">Order Submitted!</h2>
        <p style="color:var(--color-text-soft);margin:0 0 20px;">
          Your custom order <strong>${VoiceOrder.lastOrderCode || "has been received and"}</strong> has been created. Our sales team will review it within 24 hours.
        </p>

        <div style="background:var(--color-primary-soft);border-radius:10px;padding:18px;text-align:left;margin-top:14px;">
          <strong style="font-size:11px;color:var(--color-primary);text-transform:uppercase;letter-spacing:0.5px;">What's next?</strong>
          <ol style="margin:8px 0 0;padding-left:20px;font-size:13px;color:var(--color-text-soft);">
            <li style="margin:6px 0;">Sales team reviews your request (within 24 hrs)</li>
            <li style="margin:6px 0;">Designer creates CAD sketch (2-3 days)</li>
            <li style="margin:6px 0;">You review the design and request changes if needed</li>
            <li style="margin:6px 0;">Production starts after final approval</li>
            <li style="margin:6px 0;">Shipping with tracking number</li>
          </ol>
        </div>

        <div style="display:flex;gap:8px;justify-content:center;margin-top:20px;">
          <button class="btn" onclick="VoiceOrder.step = 1; navigate('watch-orders');">Track this order</button>
          <button class="btn btn-primary" onclick="VoiceOrder.step = 1; navigate('dashboard');">Back to Dashboard</button>
        </div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },
};