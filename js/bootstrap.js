/* =============================================================
   Aurum ERP - live-data bootstrap
   On page load, fetches /api/bootstrap and replaces the in-memory
   DATA arrays with live Supabase rows. Existing modules keep
   working unchanged because we preserve the same DATA.* shape.

   Toggle: set <script>window.__AURUM_LIVE__ = true</script>
           BEFORE the script loader (already done in index.html).
   ============================================================= */

(function () {
  if (typeof window === "undefined") return;
  if (!window.__AURUM_LIVE__) return; // explicit opt-in

  const API_BASE = window.__AURUM_API_BASE__ || window.location.origin;

  // Run AFTER all the data files have loaded so DATA exists.
  // We hook into AppState init by waiting for it, then re-rendering.
  async function hydrate() {
    if (typeof DATA === "undefined") {
      console.warn("[bootstrap] DATA not yet loaded; retrying…");
      return setTimeout(hydrate, 100);
    }

    showBanner("⏳ Loading your data…", "info");

    let snap;
    try {
      // Send the JWT when we have one - in production /api/bootstrap requires auth.
      const headers = {};
      const jwt = (window.API && typeof API.getToken === "function" && API.getToken())
        || localStorage.getItem("aurum_jwt")
        || sessionStorage.getItem("aurum_jwt");
      if (jwt) headers["Authorization"] = "Bearer " + jwt;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      let res;
      try {
        res = await fetch(`${API_BASE}/api/bootstrap`, { headers, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
      if (res.status === 401) {
        // Not logged in yet (production) - hydration will be retried after login.
        showBanner("🔐 Sign in to load your data", "info", 3000);
        return;
      }
      if (!res.ok) {
        let detail = "";
        try {
          const body = await res.text();
          try { detail = JSON.parse(body)?.error || JSON.parse(body)?.message || body; }
          catch (_) { detail = body; }
        } catch (_) {}
        throw new Error(`HTTP ${res.status}${detail ? ": " + String(detail).slice(0, 120) : ""}`);
      }
      snap = await res.json();
    } catch (err) {
      console.error("[bootstrap] failed:", err);
      const msg = String(err?.message || err || "");
      if (/Failed to fetch|NetworkError|abort/i.test(msg)) {
        showBanner("❌ Could not reach API at " + API_BASE + " - using prototype data", "error");
      } else {
        showBanner("❌ Database not ready (" + msg + ") - using prototype data. Run backend/db/schema.sql in Supabase.", "error");
      }
      if (typeof CoverCache !== "undefined" && CoverCache.rehydrateAll) {
        CoverCache.rehydrateAll().then(() => {
          if (typeof AppState !== "undefined" && AppState.render) AppState.render();
        }).catch(() => {});
      }
      return;
    }

    console.log("[bootstrap] received:", {
      clients: (snap.clients || []).length,
      products: (snap.catalogProducts || []).length,
      boards: (snap.boards || []).length,
      cards: (snap.cards || []).length,
      invoices: (snap.invoices || []).length,
      payments: (snap.payments || []).length,
    });

    try {
    // ---------- Map Supabase rows → prototype DATA shape ----------
    mapClients(snap);
    DATA.company = {
      name: snap.company?.name || "Blueice Gems",
      address: snap.company?.address || "",
      phone: snap.company?.phone || "",
      email: snap.company?.email || "",
      bankName: snap.company?.bankName || "",
      accountName: snap.company?.accountName || "",
      accountNumber: snap.company?.accountNumber || "",
      zelle: snap.company?.zelle || "",
      achRouting: snap.company?.achRouting || "",
      wireRouting: snap.company?.wireRouting || "",
      terms: snap.company?.terms || "",
    };
    // subUsers now come from the backend (snap.clientSubUsers) via
    // mapClients() itself. This rehydrate call stays only as a safety net
    // for any locally-added team member from before this was wired up -
    // it no-ops harmlessly once everything's been migrated server-side.
    if (typeof rehydrateClientSubUsers === "function") rehydrateClientSubUsers();
    if (typeof provisionStoredTeamLogins === "function") provisionStoredTeamLogins();
    if (typeof rehydrateClientNotifPrefs === "function") rehydrateClientNotifPrefs();
    if (typeof rehydrateClientTasks === "function") rehydrateClientTasks();
    mapPricingTiers(snap);
    mapCatalog(snap);
    mapBoards(snap);
    // Expand Designer Board to the full design pipeline (10 stages) even
    // when the live DB still has the short 4-column seed.
    if (typeof _ensureDesignerBoardExists === "function") _ensureDesignerBoardExists();
    // boards.client_id is now a real column returned by the backend (see
    // migration 0002) and mapBoards() reads it directly. This rehydrate
    // call stays only as a safety net for any board linked before the
    // migration ran - no-ops harmlessly otherwise.
    if (typeof rehydrateClientBoardLinks === "function") rehydrateClientBoardLinks();
    mapCards(snap);
    // approvalStatus/rejectionReason are now real columns returned by the
    // backend (see migration 0002) and mapCards() reads them directly.
    // This rehydrate call stays only as a safety net for any decision made
    // before the migration ran - no-ops harmlessly otherwise.
    if (typeof rehydrateClientOrderDecisions === "function") rehydrateClientOrderDecisions();
    // Backend may not persist/return voice_note_url on every card yet - re-apply
    // whatever was uploaded locally so a client's voice instructions survive a
    // live-data refresh (same pattern as subUsers/tasks/boardLinks/orderDecisions above).
    if (typeof rehydrateClientVoiceNotes === "function") rehydrateClientVoiceNotes();
    // The Designer Board's copy of an approved card is created entirely
    // client-side (the backend doesn't know about it), so it must be rebuilt
    // from the saved link every time fresh data replaces DATA.cards - not
    // just once at page load - or the approved design disappears from the
    // Designer Board on every refresh.
    if (typeof rehydrateDesignerBoardLinks === "function") rehydrateDesignerBoardLinks();
    if (typeof rehydrateProductionHandoffs === "function") rehydrateProductionHandoffs();
    // Restore each card to the column where the user left it (by name + id).
    if (typeof rehydrateCardPlacements === "function") rehydrateCardPlacements();
    // Apply cached cover/voice URLs AFTER -DES/-PROD mirrors exist. Running
    // this earlier left Production Floor covers blank after every refresh.
    if (typeof rehydrateClientCardMedia === "function") rehydrateClientCardMedia();
    // IndexedDB cover backup — survives refresh even when the card is not
    // in Supabase yet (local -PROD copies / failed cover_file_id link).
    if (typeof CoverCache !== "undefined" && CoverCache.rehydrateAll) {
      try { await CoverCache.rehydrateAll(); } catch (e) { console.warn("[bootstrap] cover cache", e); }
    }
    // Prune stale card-media entries only now, after both the client's own
    // card AND the reconstructed Designer Board copy exist in DATA.cards -
    // pruning any earlier (e.g. inside rehydrateClientCardMedia) deletes the
    // designer card's saved cover photo/voice note before it's ever used.
    if (typeof _pruneStaleCardMedia === "function") _pruneStaleCardMedia();
    mapInvoices(snap);
    mapPayments(snap);
    mapTeam(snap);
    mapAutomations(snap);
    recomputeMetrics();
    if (typeof Notifications !== 'undefined') Notifications.updateBadge();

    // ---------- Re-render whatever's on screen ----------
    if (typeof AppState !== "undefined" && AppState.render) {
      AppState.render();
    }

    showBanner(
      `✅ Data loaded · ${(snap.clients || []).length} clients · ${(snap.catalogProducts || []).length} products · ${(snap.cards || []).length} cards`,
      "success",
      4000
    );
    } catch (err) {
      console.error("[bootstrap] apply failed:", err);
      showBanner("⚠️ Data arrived but the dashboard could not refresh — " + (err && err.message ? err.message : "unknown error"), "error");
      try {
        if (typeof AppState !== "undefined" && AppState.render) AppState.render();
      } catch (renderErr) {
        console.error("[bootstrap] render retry failed:", renderErr);
      }
    }
  }

  // ---------- Mappers ----------

  function mapClients(snap) {
    // ROOT-CAUSE FIX: this used to hardcode subUsers: [] on every load,
    // because the bootstrap snapshot never included client_sub_users rows
    // even though the table and the routes for it already existed - see
    // bootstrap.js (backend). Now that the snapshot includes clientSubUsers,
    // group them by client and actually use them.
    const subUsersByClient = {};
    (snap.clientSubUsers || []).forEach(su => {
      (subUsersByClient[su.client_id] ||= []).push({
        id: su.id,
        name: su.name,
        email: su.email,
        role: su.role,
        active: su.is_active,
        authLinked: !!su.auth_user_id,
        permissions: (su.permissions && typeof su.permissions === "object") ? su.permissions : {},
      });
    });
    DATA.clients = snap.clients.map(c => ({
      id: c.id,
      code: c.code,
      name: c.name,
      contact: c.contact,
      email: c.email,
      phone: c.phone,
      city: c.city,
      state: c.state || (c.metadata && c.metadata.state) || "",
      postal: c.postal_code || (c.metadata && c.metadata.postal_code) || "",
      address: c.address_line || (c.metadata && c.metadata.address_line) || "",
      tier: tierName(snap, c.tier),
      creditLimit: Number(c.credit_limit),
      outstanding: Number(c.outstanding),
      terms: c.terms,
      since: c.since,
      status: c.status,
      subUsers: subUsersByClient[c.id] || [],
    }));
  }

  function mapPricingTiers(snap) {
    DATA.pricingTiers = snap.pricingTiers.map(t => ({
      id: t.id,
      name: t.name,
      discount: Number(t.discount),
    }));
  }

  function mapCatalog(snap) {
    // Categories (sorted)
    DATA.catalogCategories = snap.catalogCategories
      .slice().sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
      .map(c => ({
        id: c.id,
        name: c.name,
        icon: c.icon,
        color: c.color,
        description: c.description,
        order: c.sort_order,
      }));

    // Products
    const catalogFilesById = new Map((snap.catalogFiles || []).map(f => [f.id, f]));
    DATA.catalog = snap.catalogProducts.map(p => {
      const cat = snap.catalogCategories.find(c => c.id === p.category_id);
      const cover = p.cover_file_id ? catalogFilesById.get(p.cover_file_id) : null;
      return {
        id: p.id,
        sku: p.sku,
        name: p.name,
        category: cat?.name ?? "-",      // legacy string field
        categoryId: p.category_id,
        metal: p.metal,
        icon: p.icon,
        image: cover?.url || "",
        coverFileId: p.cover_file_id || null,
        basePrice: Number(p.base_price),
        stones: p.stones,
        description: p.description,
        weight: p.weight,
        hallmark: p.hallmark,
        tags: p.tags ?? [],
        inventory: p.inventory,
        status: p.status,
        clientVisible: p.client_visible,
        featured: p.featured,
        createdAt: p.created_at?.slice(0, 10),
        updatedAt: p.updated_at?.slice(0, 10),
      };
    });
  }

  function currentProfileId() {
    if (typeof Session !== "undefined" && Session.user && Session.user.id) return String(Session.user.id);
    return null;
  }

  // starred_by is the list of profile ids who starred this board. A refresh
  // used to drop that and force starred:false, so the star vanished.
  function boardStarredForMe(row) {
    const me = currentProfileId();
    if (!me) return false;
    let list = row.starred_by;
    if (typeof list === "string") list = list.replace(/[{}]/g, "").split(",");
    if (!Array.isArray(list)) return false;
    const mine = me.toLowerCase();
    return list.some(id => String(id).trim().toLowerCase() === mine);
  }

  function mapBoards(snap) {
    // Group columns by board
    const colsByBoard = {};
    for (const col of snap.boardColumns) {
      (colsByBoard[col.board_id] = colsByBoard[col.board_id] || []).push(col);
    }
    // Group members by board
    const activeIds = new Set((snap.profiles || []).filter(p => p.is_active !== false).map(p => p.id));
    const membersByBoard = {};
    for (const m of (snap.boardMembers || [])) {
      if (!activeIds.has(m.user_id)) continue;
      (membersByBoard[m.board_id] = membersByBoard[m.board_id] || []).push(m.user_id);
    }
    DATA.boards = snap.boards.map(b => ({
      id: b.id,
      name: b.name,
      description: b.description,
      icon: b.icon,
      background: b.background,
      color: b.color,
      starred: boardStarredForMe(b),
      archived: b.archived,
      visibility: b.visibility,
      clientId: b.client_id || null,
      createdAt: b.created_at?.slice(0, 10),
      members: membersByBoard[b.id] || [],
      columns: (colsByBoard[b.id] || []).map(c => ({
        id: c.id,
        name: c.name,
        color: c.color,
        wipLimit: c.wip_limit,
      })),
    }));
  }

  function mapCards(snap) {
    const clientById = new Map(snap.clients.map(c => [c.id, c]));
    const activeIds = new Set(
      (snap.profiles || []).filter(p => p.is_active !== false).map(p => p.id)
    );
    const assigneesByCard = group(snap.cardAssignees, "card_id", "user_id");
    const watchersByCard  = group(snap.cardWatchers,  "card_id", "user_id");
    const commentsByCard  = groupRows(snap.cardComments, "card_id");
    const checklistsByCard = groupRows(snap.cardChecklists, "card_id");
    const checklistItemsByList = groupRows(snap.cardChecklistItems, "checklist_id");
    const activityByCard  = groupRows(snap.cardActivity, "card_id");
    const timelogsByCard  = groupRows(snap.cardTimeLogs, "card_id");
    // Activity author lookup - card_activity.actor_id references profiles(id),
    // which only holds internal staff. Client-originated actions (comments,
    // design submission, etc.) have an actor_id outside that table, so they
    // fall back to a generic "Client" label rather than a name we don't have.
    const profileById = new Map((snap.profiles || []).map(p => [p.id, p]));
    const columnById = new Map((snap.boardColumns || []).map(c => [c.id, c]));
    // Files (cover photos, voice notes, additional attachments) resolved
    // server-side with real signed/public URLs - see backend bootstrap.js.
    const filesById   = new Map((snap.cardFiles || []).map(f => [f.id, f]));
    const filesByCard = groupRows(snap.cardFiles || [], "owner_id");

    DATA.cards = snap.cards.map(c => {
      const cl = clientById.get(c.client_id);
      const checklists = (checklistsByCard[c.id] || []).map(ck => ({
        id: ck.id,
        name: ck.name,
        items: (checklistItemsByList[ck.id] || []).map(i => ({ id: i.id, text: i.text, done: i.done })),
      }));
      const actualHrs = (timelogsByCard[c.id] || []).reduce((s, t) => s + Number(t.hours), 0);

      const coverFile = c.cover_file_id ? filesById.get(c.cover_file_id) : null;
      const voiceNotes = typeof collectVoiceNotes === "function"
        ? collectVoiceNotes(filesByCard[c.id] || [], c.voice_note_file_id)
        : [];
      const voiceIds = new Set(voiceNotes.map(v => v.fileId).filter(Boolean));
      // Everything else uploaded to this card (via the multi-photo "+ Add"
      // button) becomes a regular attachment. Voice messages are listed on
      // their own, so every audio file on the card is returned together.
      const attachments = (filesByCard[c.id] || [])
        .filter(f => f.id !== c.cover_file_id && !voiceIds.has(f.id))
        .map(f => ({
          name: f.filename,
          type: f.content_type?.startsWith("image/") ? "image"
              : f.content_type === "application/pdf" ? "pdf"
              : f.content_type?.startsWith("audio/") ? "voice" : "file",
          size: f.size_bytes > 1048576 ? (f.size_bytes / 1048576).toFixed(1) + " MB" : Math.round((f.size_bytes || 0) / 1024) + " KB",
          url: f.url,
          fileId: f.id,
        }));

      return {
        id: c.code,                   // keep DES-101 style id for frontend
        dbId: c.id,                    // real UUID if needed
        title: c.title,
        boardId: c.board_id,
        status: c.column_id,           // matches column.id
        clientId: c.client_id,
        clientName: cl?.name ?? "Internal",
        priority: c.priority,
        metal: c.metal,
        icon: c.icon,
        labels: c.labels ?? [],
        assignees: (assigneesByCard[c.id] || []).filter(id => activeIds.has(id)),
        watchers: (watchersByCard[c.id] || []).filter(id => activeIds.has(id)),
        opportunity: c.opportunity_pct,
        budget: Number(c.budget) || 0,
        finalPrice: c.final_price ? Number(c.final_price) : undefined,
        dueDate: c.due_date,
        createdAt: c.created_at?.slice(0, 10),
        description: c.description,
        // ROOT-CAUSE FIX: these were never read from the backend at all -
        // approval_status/rejection_reason are now real columns (migration
        // 0002), so an approve/reject decision made by Owner/Sales survives
        // a refresh instead of every card silently defaulting back to
        // undefined (which the dashboard's `=== "pending"` filter treated
        // as "not pending", making approved/rejected requests disappear
        // entirely instead of showing in the right place).
        approvalStatus: c.approval_status ?? null,
        rejectionReason: c.rejection_reason ?? null,
        productStep: c.product_step || null,
        diamondType: c.diamond_type,
        gemstone: c.gemstone,
        size: c.size,
        length: c.length || "",
        width: c.width || "",
        height: c.height || "",
        weight: c.weight || "",
        estimateHrs: Number(c.estimate_hours) || 0,
        actualHrs,
        archived: c.archived,
        position: c.position ?? 0,
        attachments,
        coverImage: coverFile?.url || null,
        coverFileId: c.cover_file_id || null,
        voiceNotes,
        voiceNote: voiceNotes[0]?.url || null,
        voiceFileId: c.voice_note_file_id || voiceNotes[0]?.fileId || null,
        checklists,
        comments: (commentsByCard[c.id] || []).map(cm => {
          // ROOT-CAUSE FIX: this used to be `cm.author_kind === "client" ?
          // "Client" : "Blueice Gems staff"` - every Designer/Owner/HOD/Sales
          // comment rendered under the SAME generic "Blueice Gems staff" label,
          // with no way to tell them apart. That's not data loss (every
          // comment really is saved - INSERT-only, never overwritten -
          // see cards.js), but it looks exactly like it: when Owner
          // comments after Designer, both show as indistinguishable
          // "Blueice Gems staff" entries, which reads as the earlier one having
          // "disappeared or not displaying correctly." author_id already
          // existed on this table and already pointed at profiles - this
          // was sitting unused.
          const authorProfile = cm.author_id ? profileById.get(cm.author_id) : null;
          const authorLabel = cm.author_kind === "client"
            ? "Client"
            : (authorProfile ? `${authorProfile.name} (${roleLabelFor(authorProfile.role_id)})` : "Blueice Gems staff");
          return {
            id: cm.id,
            authorId: cm.author_id || null,
            author: authorLabel,
            time: relativeTime(cm.created_at),
            createdAt: cm.created_at || null,
            updatedAt: cm.updated_at || null,
            text: cm.body,
          };
        }),
        activity: (activityByCard[c.id] || []).map(a => ({
          time: relativeTime(a.created_at),
          text: describeActivity(a, { profileById, columnById, clientName: cl?.name }),
        })),
        timelogs: (timelogsByCard[c.id] || []).map(t => ({
          user: t.user_id,
          date: t.logged_at,
          hours: Number(t.hours),
          billable: t.billable,
          note: t.note,
        })),
      };
    });
  }

  function mapInvoices(snap) {
    const clientById = new Map(snap.clients.map(c => [c.id, c]));
    const itemsByInvoice = groupRows(snap.invoiceItems || [], "invoice_id");
    const filesByInvoice = groupRows(snap.invoiceFiles || [], "owner_id");
    DATA.invoices = snap.invoices.map(i => {
      const cl = clientById.get(i.client_id);
      const lines = (itemsByInvoice[i.id] || []).slice()
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
      const photos = (filesByInvoice[i.id] || [])
        .filter(f => String(f.content_type || "").startsWith("image/"))
        .sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
      const qty = lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
      const meta = i.metadata && typeof i.metadata === "object" ? i.metadata : {};
      const units = Array.isArray(meta.units) ? meta.units : [];
      const imageUrls = Array.isArray(meta.line_images) ? meta.line_images : [];
      const imageIds = Array.isArray(meta.line_image_ids) ? meta.line_image_ids : [];
      const lineFileById = new Map([
        ...(snap.cardFiles || []).map(f => [f.id, f]),
        ...(snap.invoiceFiles || []).map(f => [f.id, f]),
      ]);
      const linePhotoIds = new Set(imageIds.filter(Boolean));
      return {
        id: i.invoice_number,
        dbId: i.id,                    // real UUID for API calls
        clientId: i.client_id,
        clientName: cl?.name ?? "-",
        date: (i.issue_date || i.created_at || "").slice(0, 10),
        dueDate: i.due_date,
        amount: Number(i.amount),
        paid: Number(i.paid),
        status: i.status,
        subtotal: Number(i.subtotal || 0),
        stateTax: Number(i.state_tax || 0),
        localTax: Number(i.local_tax || 0),
        taxAmount: Number(i.tax_amount || 0),
        taxJurisdiction: i.tax_jurisdiction || "",
        currency: i.currency || "USD",
        notes: i.notes || "",
        shipping: Number(meta.shipping || 0),
        poNumber: meta.po_number || "",
        termsLabel: meta.terms || "",
        lines: lines.map((line, idx) => {
          const parts = String(line.description || "").split(/\n/);
          const quantity = Number(line.quantity) || 1;
          const rate = Number(line.unit_price) || 0;
          return {
            item: parts[0] || "Item",
            description: parts.slice(1).join(" "),
            quantity,
            unit: units[idx] || "pcs",
            rate,
            total: Number(line.total) || Math.round(quantity * rate * 100) / 100,
            image: lineFileById.get(imageIds[idx])?.url || imageUrls[idx] || "",
          };
        }),
        description: lines.map(line => line.description).filter(Boolean).join("; "),
        items: qty || 1,
        invoicePhotoNames: photos.filter(f => !linePhotoIds.has(f.id)).map(f => f.filename).filter(Boolean),
        invoicePhotoUrls: photos.filter(f => !linePhotoIds.has(f.id)).map(f => f.url).filter(Boolean),
      };
    });
  }

  function mapPayments(snap) {
    const clientById = new Map(snap.clients.map(c => [c.id, c]));
    const invById    = new Map(snap.invoices.map(i => [i.id, i]));
    DATA.payments = snap.payments.map(p => {
      const cl = clientById.get(p.client_id);
      const inv = invById.get(p.invoice_id);
      return {
        id: p.receipt_number ?? p.id.slice(0, 8),
        date: (p.paid_at || p.created_at || "").slice(0, 10),
        clientId: p.client_id,
        clientName: cl?.name ?? "-",
        amount: Number(p.amount),
        mode: prettyMode(p.mode),
        invoice: inv?.invoice_number ?? "-",
        notes: p.notes || "",
      };
    });
  }

  function mapTeam(snap) {
    // Roles + permissions
    const permsByRole = group(snap.rolePermissions, "role_id", "permission_key");
    DATA.roles = snap.roles.map(r => ({
      id: r.id,
      name: r.name,
      icon: r.icon,
      color: r.color,
      description: r.description,
      isSystem: r.is_system,
      permissions: permsByRole[r.id] || [],
    }));

    // Departments. Design Studio has been removed; drop it if an older
    // database still returns the row, and clear anyone still assigned to it.
    const removedDeptIds = new Set(
      (snap.departments || [])
        .filter(d => d.id === "d3" || String(d.name || "").trim().toLowerCase() === "design studio")
        .map(d => d.id)
    );
    DATA.departments = (snap.departments || [])
      .filter(d => !removedDeptIds.has(d.id))
      .map(d => ({
        id: d.id,
        name: d.name,
        icon: d.icon,
        color: d.color,
        description: d.description,
        manager: d.manager_id,
      }));

    // Users from profiles (if any exist yet)
    if (snap.profiles?.length) {
      DATA.users = snap.profiles
        .filter(p => p.is_active !== false)
        .map(p => ({
        id: p.id,
        code: p.code,
        name: p.name,
        email: p.email,
        role: p.role_id,
        roleId: p.role_id,
        active: true,
        departmentId: removedDeptIds.has(p.department_id) ? null : p.department_id,
        initials: p.initials || initialsOf(p.name),
        color: p.avatar_color,
        hourlyCost: Number(p.hourly_cost) || 0,
        specialty: p.specialty ?? [],
      }));
    }
    // else: keep the prototype's mock users so the UI doesn't break.
  }

  function mapAutomations(snap) {
    DATA.automations = snap.automationRules.map(r => ({
      id: r.id,
      trigger: r.trigger,
      action: r.action,
      active: r.is_active,
    }));
  }

  function recomputeMetrics() {
    if (!DATA.computed) return;
    const b1 = (DATA.boards || []).find(b => b.name === "Custom Design Pipeline") || (DATA.boards || [])[0];
    const b1Id = b1 ? b1.id : "b1";
    DATA.computed.totalCards = DATA.cards.filter(c => c.boardId === b1Id).length;
    // Rebuild "cardsByStatus" using the b1 columns
    if (b1) {
      DATA.computed.cardsByStatus = (b1.columns || []).map(col => ({
        id: col.id,
        name: col.name,
        color: col.color,
        count: DATA.cards.filter(c => (c.boardId === b1.id || c.boardId === "b1") && (c.status === col.id || c.status === col.name.toLowerCase())).length,
      }));
    }
    DATA.computed.totalReceivables = DATA.invoices.reduce((s, i) => s + (i.amount - i.paid), 0);
    DATA.computed.totalRevenue     = DATA.invoices.reduce((s, i) => s + i.paid, 0);
    DATA.computed.overdueCount     = DATA.invoices.filter(i => i.status === "overdue").length;
    DATA.computed.pipelineValue    = DATA.cards.reduce((s, c) => s + (c.budget * (c.opportunity || 0) / 100), 0);
    DATA.computed.totalDesignHours = DATA.cards.reduce((s, c) => s + (c.actualHrs || 0), 0);
  }

  // Turns { action: "cover_photo_changed", meta: {...} } + who did it into
  // something like "Karthik Iyer (Designer) changed the cover photo".
  // Falls back to a de-snake-cased version of the raw code for any action
  // not explicitly mapped, rather than inventing details we don't have.
  const ROLE_LABELS = { owner: "Owner", sales: "Sales", hod: "HOD", designer: "Designer", accountant: "Accounts", client: "Client" };
  function describeActivity(a, { profileById, columnById, clientName }) {
    const profile = a.actor_id ? profileById.get(a.actor_id) : null;
    const who = profile
      ? `${profile.name || profile.code || "Staff"} (${ROLE_LABELS[profile.role_id] || profile.role_id || "Staff"})`
      : `${clientName || "Client"}`; // actor_id outside the staff profiles table = a client-side action

    const meta = a.meta || {};
    const what = (() => {
      switch (a.action) {
        case "card_created":          return "created this design";
        case "card_updated":          return "updated the card";
        case "card_archived":         return "archived the card";
        case "card_unarchived":       return "restored the card";
        case "card_moved": {
          const col = meta.columnId ? columnById.get(meta.columnId) : null;
          return col ? `moved the card to "${col.name}"` : "moved the card";
        }
        case "status_changed": {
          const col = meta.column_id ? columnById.get(meta.column_id) : null;
          return col ? `moved the card to "${col.name}"` : "changed the status";
        }
        case "priority_changed":      return meta.priority ? `changed priority to ${meta.priority}` : "changed the priority";
        case "cover_photo_changed":   return "changed the cover photo";
        case "cover_photo_removed":   return "removed the cover photo";
        case "voice_note_added":      return "added a voice recording";
        case "voice_note_removed":    return "removed the voice recording";
        case "comment_added":         return "added a comment";
        case "comment_edited":        return "edited a comment";
        case "comment_deleted":       return "deleted a comment";
        case "checklist_added":       return meta.name ? `added checklist "${meta.name}"` : "added a checklist";
        case "label_added":           return meta.label ? `added label "${meta.label}"` : "added a label";
        case "label_removed":         return "removed a label";
        case "assignee_added":        return "added an assignee";
        case "assignee_removed":      return "removed an assignee";
        case "watcher_added":         return "started watching this card";
        case "watcher_removed":       return "stopped watching this card";
        case "client_watch_added":    return "turned on client notifications";
        case "client_watch_removed":  return "turned off client notifications";
        case "time_logged":           return meta.hours ? `logged ${meta.hours}h of work` : "logged time";
        default:
          return String(a.action || "updated the card").replace(/_/g, " ");
      }
    })();

    return `${who} ${what}`;
  }

  // ---------- helpers ----------
  function group(rows, byKey, getKey) {
    const out = {};
    for (const r of rows) {
      (out[r[byKey]] = out[r[byKey]] || []).push(r[getKey]);
    }
    return out;
  }
  function groupRows(rows, byKey) {
    const out = {};
    for (const r of rows) {
      (out[r[byKey]] = out[r[byKey]] || []).push(r);
    }
    return out;
  }
  function tierName(snap, id) {
    return snap.pricingTiers.find(t => t.id === id)?.name ?? id;
  }
  function prettyMode(m) {
    return ({
      cash: "Cash",
      bank_transfer: "Bank Transfer",
      upi: "UPI",
      cheque: "Cheque",
      card: "Card",
      online_gateway: "Online Gateway",
    })[m] || m;
  }
  function initialsOf(name) {
    return (name || "?").split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
  }
  function relativeTime(iso) {
    if (!iso) return "";
    const t = new Date(iso).getTime();
    const diff = Date.now() - t;
    const m = Math.round(diff / 60000);
    if (m < 1)   return "just now";
    if (m < 60)  return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24)  return `${h} hour${h===1?"":"s"} ago`;
    const d = Math.round(h / 24);
    return `${d} day${d===1?"":"s"} ago`;
  }

  function showBanner(text, kind, autoHide) {
    let el = document.getElementById("liveBanner");
    if (!el) {
      el = document.createElement("div");
      el.id = "liveBanner";
      el.style.cssText = "position:fixed;top:0;left:0;right:0;padding:8px 16px;text-align:center;font-size:12.5px;font-weight:600;z-index:9999;font-family:-apple-system,Segoe UI,Roboto,sans-serif;";
      document.body.appendChild(el);
    }
    const colors = {
      info:    "background:#1a5fb4;color:white;",
      success: "background:#117a4d;color:white;",
      error:   "background:#b3261e;color:white;",
    };
    el.style.cssText += colors[kind] || colors.info;
    el.textContent = text;
    if (autoHide) setTimeout(() => el.remove(), autoHide);
  }

  // Expose for re-hydration after login (production needs an authed fetch)
  window.hydrateLiveData = hydrate;

  // Run when DOM is ready. If nobody is signed in yet, wait — Auth.boot
  // loads their data after login. Otherwise a signed-out visit flashes
  // "Sign in to load your data" over the sign-in screen.
  function schedule() {
    setTimeout(() => {
      const jwt = (window.API && typeof API.getToken === "function" && API.getToken())
        || localStorage.getItem("aurum_jwt")
        || sessionStorage.getItem("aurum_jwt");
      if (!jwt) return;
      hydrate();
    }, 100);
    // Restore covers + column placements after local -PROD mirrors rebuild.
    setTimeout(() => {
      if (typeof rehydrateCardPlacements === "function") {
        try { rehydrateCardPlacements(); } catch (e) {}
      }
      if (typeof CoverCache === "undefined" || !CoverCache.rehydrateAll) {
        if (typeof AppState !== "undefined" && AppState.render) AppState.render();
        return;
      }
      CoverCache.rehydrateAll().then(() => {
        if (typeof AppState !== "undefined" && AppState.render) AppState.render();
      }).catch(() => {});
    }, 800);
  }
  if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", schedule);
  } else {
    schedule();
  }
})();