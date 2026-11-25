/* ===========================================
   Catalog Module
   - Owner: management view with categories, status, publish toggle
   - Client: polished browse view with tier pricing
   =========================================== */

const Catalog = {
  // State
  filter: "all",          // "all" | category id
  statusFilter: "all",    // "all" | "active" | "draft" | "archived" | "shared" | "hidden"
  search: "",
  metalFilter: "all",     // "all" | "yellow" | "white" | "rose" | "platinum" | "silver"
  priceFilter: "any",     // "any" | "under50k" | "50k-1l" | "1l-3l" | "above3l"
  sortBy: "name",         // "name" | "price-asc" | "price-desc" | "newest"

  render(role) {
    if (role === "client") return Catalog.renderClient();
    return Catalog.renderInternal(role);
  },

  // ── Helpers ──
  _isLive() {
    return window.__AURUM_LIVE__ && window.API;
  },

  _sortedCategories() {
    return (DATA.catalogCategories || []).slice().sort((a, b) => a.order - b.order);
  },

  _applyFilters(products, opts = {}) {
    let result = products;

    // Search
    const q = (opts.search ?? Catalog.search).toLowerCase();
    if (q) {
      result = result.filter(p =>
        p.name.toLowerCase().includes(q) ||
        (p.sku || "").toLowerCase().includes(q) ||
        (p.stones || "").toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (p.tags || []).some(t => t.toLowerCase().includes(q))
      );
    }

    // Category
    const catFilter = opts.filter ?? Catalog.filter;
    if (catFilter !== "all") {
      result = result.filter(p => p.categoryId === catFilter);
    }

    // Status
    const statusFilter = opts.statusFilter ?? Catalog.statusFilter;
    if (statusFilter === "active")   result = result.filter(p => p.status === "active");
    if (statusFilter === "draft")    result = result.filter(p => p.status === "draft");
    if (statusFilter === "archived") result = result.filter(p => p.status === "archived");
    if (statusFilter === "shared")   result = result.filter(p => p.clientVisible !== false);
    if (statusFilter === "hidden")   result = result.filter(p => p.clientVisible === false);

    // Metal
    const metalFilter = opts.metalFilter ?? Catalog.metalFilter;
    if (metalFilter !== "all") {
      result = result.filter(p => p.metal === metalFilter);
    }

    // Price range
    const priceFilter = opts.priceFilter ?? Catalog.priceFilter;
    if (priceFilter === "under50k")  result = result.filter(p => p.basePrice < 50000);
    if (priceFilter === "50k-1l")    result = result.filter(p => p.basePrice >= 50000 && p.basePrice < 100000);
    if (priceFilter === "1l-3l")     result = result.filter(p => p.basePrice >= 100000 && p.basePrice < 300000);
    if (priceFilter === "above3l")   result = result.filter(p => p.basePrice >= 300000);

    // Sort
    const sortBy = opts.sortBy ?? Catalog.sortBy;
    if (sortBy === "name")       result = result.slice().sort((a, b) => a.name.localeCompare(b.name));
    if (sortBy === "price-asc")  result = result.slice().sort((a, b) => a.basePrice - b.basePrice);
    if (sortBy === "price-desc") result = result.slice().sort((a, b) => b.basePrice - a.basePrice);
    if (sortBy === "newest")     result = result.slice().sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

    return result;
  },

  // ============================================================
  // INTERNAL (Owner / staff) - full management
  // ============================================================
  renderInternal(role) {
    const products = Catalog._applyFilters(DATA.catalog);

    const totalAll      = DATA.catalog.length;
    const totalActive   = DATA.catalog.filter(p => p.status === "active").length;
    const totalDraft    = DATA.catalog.filter(p => p.status === "draft").length;
    const totalShared   = DATA.catalog.filter(p => p.clientVisible !== false && p.status === "active").length;

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Product Catalog</h1>
          <div class="page-sub">${totalAll} products · ${totalActive} active · ${totalShared} shared with clients</div>
        </div>
        <div class="page-actions">
          ${role === "owner" ? `<button class="btn" onclick="Forms.manageCategories()">🗂 Manage categories</button>` : ""}
          ${role === "owner" ? `<button class="btn btn-primary" onclick="Forms.newProduct()">+ Add Product</button>` : ""}
        </div>
      </div>

      <div class="toolbar">
        <input placeholder="Search by name, SKU, tag, stone..." value="${esc(Catalog.search)}" oninput="Catalog.debouncedSearch(this.value)" />
        <select onchange="Catalog.setStatusFilter(this.value)">
          <option value="all" ${Catalog.statusFilter==='all'?'selected':''}>All status</option>
          <option value="active" ${Catalog.statusFilter==='active'?'selected':''}>Active (${totalActive})</option>
          <option value="draft" ${Catalog.statusFilter==='draft'?'selected':''}>Draft (${totalDraft})</option>
          <option value="archived" ${Catalog.statusFilter==='archived'?'selected':''}>Archived</option>
          <option value="shared" ${Catalog.statusFilter==='shared'?'selected':''}>Shared with clients</option>
          <option value="hidden" ${Catalog.statusFilter==='hidden'?'selected':''}>Hidden from clients</option>
        </select>
        <select onchange="Catalog.setSortBy(this.value)">
          <option value="name" ${Catalog.sortBy==='name'?'selected':''}>Sort: Name</option>
          <option value="price-asc" ${Catalog.sortBy==='price-asc'?'selected':''}>Price: Low → High</option>
          <option value="price-desc" ${Catalog.sortBy==='price-desc'?'selected':''}>Price: High → Low</option>
          <option value="newest" ${Catalog.sortBy==='newest'?'selected':''}>Newest first</option>
        </select>
      </div>

      <div class="chip-group" style="margin-bottom:18px;">
        <button class="chip ${Catalog.filter==='all'?'active':''}" onclick="Catalog.setFilter('all')">All (${totalAll})</button>
        ${Catalog._sortedCategories().map(c => {
          const count = productsByCategory(c.id).length;
          return `<button class="chip ${Catalog.filter===c.id?'active':''}" onclick="Catalog.setFilter('${esc(c.id)}')">${c.icon} ${esc(c.name)} (${count})</button>`;
        }).join("")}
      </div>

      ${products.length === 0
        ? `<div class="empty"><div class="empty-icon">🔍</div>No products match your filters</div>`
        : `<div class="catalog-grid">
            ${products.map(p => Catalog.renderProductCardInternal(p, role)).join("")}
          </div>`
      }

      ${role === "owner" ? `
        <div class="owner-only" style="margin-top:20px;">
          <div class="owner-only-label">🔒 Owner-only · Pricing Tiers</div>
          <div style="font-size:13px;margin-bottom:8px;">Tier-based pricing applies to clients automatically.</div>
          ${DATA.pricingTiers.length === 0
            ? '<div class="empty">No pricing tiers configured</div>'
            : `
          <table class="table" style="margin-top:8px;">
            <thead><tr><th>Tier</th><th>Discount %</th><th>Clients assigned</th><th></th></tr></thead>
            <tbody>
              ${DATA.pricingTiers.map(t => {
                const count = DATA.clients.filter(c => c.tier === t.name || c.tier === t.id).length;
                return `<tr>
                  <td><strong>${esc(t.name)}</strong></td>
                  <td>${t.discount}%</td>
                  <td>${count} client(s)</td>
                  <td><button class="btn btn-sm" onclick="Forms.editPricingTier('${esc(t.id)}')">Edit</button></td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>`}
        </div>
      ` : ""}
    `;
    document.getElementById("content").innerHTML = html;
  },

  coverHtml(p, kind) {
    const src = p?.image ? String(p.image).replace(/"/g, "%22") : "";
    if (kind === "detail") {
      if (src) return `<div class="detail-cover has-photo"><img src="${src}" alt="${esc(p.name)}"></div>`;
      return `<div class="detail-cover metal-${p.metal}" style="height:280px;font-size:96px;">${p.icon}</div>`;
    }
    if (src) return `<div class="product-cover has-photo metal-${p.metal}"><img src="${src}" alt="${esc(p.name)}"></div>`;
    return `<div class="product-cover metal-${p.metal}">${p.icon}</div>`;
  },

  renderProductCardInternal(p, role) {
    const cat = getCategory(p.categoryId);
    const statusBadge =
      p.status === "draft"    ? '<span class="product-badge draft">DRAFT</span>' :
      p.status === "archived" ? '<span class="product-badge archived">ARCHIVED</span>' :
      "";
    const sharedBadge = p.clientVisible === false
      ? '<span class="product-badge hidden">🔒 HIDDEN</span>'
      : '<span class="product-badge shared">🌐 SHARED</span>';
    const featuredBadge = p.featured ? '<span class="product-badge featured">⭐ FEATURED</span>' : "";

    return `
      <div class="product-card" onclick="Catalog.openDetail('${esc(p.id)}','${esc(role)}')">
        ${Catalog.coverHtml(p)}
        <div class="product-badges">${featuredBadge}${statusBadge}${sharedBadge}</div>
        <div class="product-info">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
            <div style="min-width:0;flex:1;">
              <div class="product-name">${esc(p.name)}</div>
              <div class="product-sku">${esc(p.sku)} · ${cat?.icon || ""} ${esc(cat?.name || "")}</div>
            </div>
          </div>
          <div style="font-size:11.5px;color:var(--color-text-soft);min-height:30px;">${esc(p.stones)}</div>
          <div class="product-price">
            <div>
              <div class="price-current">${inr(p.basePrice)}</div>
              <div style="font-size:10.5px;color:var(--color-text-muted);">${p.inventory} in stock</div>
            </div>
            ${role === "owner" ? `
              <div style="display:flex;gap:4px;">
                <button class="btn btn-sm" onclick="event.stopPropagation();Catalog.togglePublish('${esc(p.id)}')" title="${p.clientVisible !== false ? 'Hide from clients' : 'Publish to clients'}">${p.clientVisible !== false ? '🌐' : '🔒'}</button>
                <button class="btn btn-sm" onclick="event.stopPropagation();Forms.editProduct('${esc(p.id)}')">✎</button>
              </div>
            ` : ""}
          </div>
          ${role === "owner" ? `<div class="owner-only-inline" style="margin-top:8px;font-size:11px;color:var(--color-accent);">💰 Internal cost ~${inr(Math.round(p.basePrice * 0.62))} · margin ~38%</div>` : ""}
        </div>
      </div>
    `;
  },

  // ============================================================
  // CLIENT - polished browse experience
  // ============================================================
  renderClient() {
    const visible = visibleClientProducts();
    const products = Catalog._applyFilters(visible);

    const cl = (typeof Session !== "undefined" && Session.client()) || clientById("c1") || DATA.clients[0];
    const tier = DATA.pricingTiers.find(t => t.name === cl?.tier || t.id === cl?.tier);
    const discount = tier?.discount || 0;

    const featured = products.filter(p => p.featured);
    const grouped = Catalog._sortedCategories().map(cat => ({
      cat,
      products: products.filter(p => p.categoryId === cat.id)
    })).filter(g => g.products.length > 0);

    const html = `
      <div class="client-hero" style="background: linear-gradient(135deg, #1e2a5e, #6d28d9);">
        <h2>Gateway of Diamonds Collection - Just for You</h2>
        <p>Curated catalog with your ${esc(tier?.name || "tier")} pricing built in.</p>
        <div class="client-hero-stats">
          <div class="client-hero-stat">
            <div class="label">Products available</div>
            <div class="value">${visible.length}</div>
          </div>
          <div class="client-hero-stat">
            <div class="label">Your tier</div>
            <div class="value">${esc(tier?.name || "-")}</div>
          </div>
          <div class="client-hero-stat">
            <div class="label">Your discount</div>
            <div class="value">${discount}% off retail</div>
          </div>
        </div>
      </div>

      <div class="toolbar">
        <input placeholder="Search the catalog..." value="${esc(Catalog.search)}" oninput="Catalog.debouncedSearch(this.value)" />
        <select onchange="Catalog.setMetalFilter(this.value)">
          <option value="all" ${Catalog.metalFilter==='all'?'selected':''}>All metals</option>
          ${METALS.map(m => `<option value="${m.value}" ${Catalog.metalFilter===m.value?'selected':''}>${m.label}</option>`).join("")}
        </select>
        <select onchange="Catalog.setPriceFilter(this.value)">
          <option value="any" ${Catalog.priceFilter==='any'?'selected':''}>Price: Any</option>
          <option value="under50k" ${Catalog.priceFilter==='under50k'?'selected':''}>Under $50,000</option>
          <option value="50k-1l" ${Catalog.priceFilter==='50k-1l'?'selected':''}>$50K - $1L</option>
          <option value="1l-3l" ${Catalog.priceFilter==='1l-3l'?'selected':''}>$1L - $3L</option>
          <option value="above3l" ${Catalog.priceFilter==='above3l'?'selected':''}>Above $3L</option>
        </select>
        <select onchange="Catalog.setSortBy(this.value)">
          <option value="name" ${Catalog.sortBy==='name'?'selected':''}>Sort: Name</option>
          <option value="price-asc" ${Catalog.sortBy==='price-asc'?'selected':''}>Price: Low → High</option>
          <option value="price-desc" ${Catalog.sortBy==='price-desc'?'selected':''}>Price: High → Low</option>
        </select>
      </div>

      <div class="chip-group" style="margin-bottom:22px;">
        <button class="chip ${Catalog.filter==='all'?'active':''}" onclick="Catalog.setFilter('all')">All</button>
        ${Catalog._sortedCategories().map(c => `
          <button class="chip ${Catalog.filter===c.id?'active':''}" onclick="Catalog.setFilter('${esc(c.id)}')">${c.icon} ${esc(c.name)}</button>
        `).join("")}
      </div>

      ${Catalog.filter === "all" && featured.length > 0 ? `
        <div style="margin-bottom:26px;">
          <h3 style="display:flex;align-items:center;gap:8px;margin:0 0 12px;font-size:16px;">⭐ Featured for ${esc(tier?.name || "you")}</h3>
          <div class="catalog-grid">
            ${featured.slice(0, 4).map(p => Catalog.renderProductCardClient(p, discount)).join("")}
          </div>
        </div>
      ` : ""}

      ${Catalog.filter === "all" ? `
        ${grouped.map(g => `
          <div style="margin-bottom:26px;">
            <h3 style="display:flex;align-items:center;justify-content:space-between;margin:0 0 12px;font-size:16px;">
              <span style="display:flex;align-items:center;gap:8px;">${g.cat.icon} ${esc(g.cat.name)}</span>
              <button class="btn btn-sm" onclick="Catalog.setFilter('${esc(g.cat.id)}')">View all ${g.products.length} →</button>
            </h3>
            ${g.cat.description ? `<div style="font-size:12px;color:var(--color-text-muted);margin-top:-8px;margin-bottom:10px;">${esc(g.cat.description)}</div>` : ""}
            <div class="catalog-grid">
              ${g.products.slice(0, 4).map(p => Catalog.renderProductCardClient(p, discount)).join("")}
            </div>
          </div>
        `).join("")}
      ` : `
        <div class="catalog-grid">
          ${products.map(p => Catalog.renderProductCardClient(p, discount)).join("")}
        </div>
      `}

      ${products.length === 0 ? `<div class="empty"><div class="empty-icon">🔍</div>No products match your search</div>` : ""}
    `;
    document.getElementById("content").innerHTML = html;
  },

  renderProductCardClient(p, discount) {
    const cat = getCategory(p.categoryId);
    const finalPrice = Math.round(p.basePrice * (1 - discount / 100));
    return `
      <div class="product-card" onclick="Catalog.openDetail('${esc(p.id)}','client')">
        ${Catalog.coverHtml(p)}
        ${p.featured ? '<div class="product-badges"><span class="product-badge featured">⭐ FEATURED</span></div>' : ""}
        <div class="product-info">
          <div class="product-name">${esc(p.name)}</div>
          <div class="product-sku">${cat?.icon || ""} ${esc(cat?.name || "")}</div>
          <div style="font-size:11.5px;color:var(--color-text-soft);min-height:30px;">${esc(p.stones)}</div>
          <div class="product-price">
            <div>
              <div class="price-current">${inr(finalPrice)}</div>
              ${discount > 0 ? `<div style="font-size:10.5px;color:var(--color-text-muted);text-decoration:line-through;">${inr(p.basePrice)}</div>` : ""}
            </div>
            <button class="btn btn-sm btn-primary" onclick="event.stopPropagation();Catalog.enquire('${esc(p.id)}')">+ Enquire</button>
          </div>
        </div>
      </div>
    `;
  },

  // ── Enquiry action ──
  enquire(productId) {
    const p = DATA.catalog.find(x => x.id === productId);
    if (!p) return;
    showToast(`✓ ${p.name} added to enquiry`);
    // TODO: Add to enquiry cart / notify sales team
  },

  // ============================================================
  // PRODUCT DETAIL MODAL
  // ============================================================
  openDetail(productId, role) {
    const p = DATA.catalog.find(x => x.id === productId);
    if (!p) return;
    const cat = getCategory(p.categoryId);
    const isOwner = role === "owner";
    const isClient = role === "client";
    const discount = isClient ? clientTierDiscount() : 0;
    const finalPrice = isClient ? Math.round(p.basePrice * (1 - discount / 100)) : p.basePrice;

    const statusPill =
      p.status === "draft"    ? '<span class="status-pill status-draft">DRAFT</span>' :
      p.status === "archived" ? '<span class="status-pill status-hold">ARCHIVED</span>' :
                                '<span class="status-pill status-active">ACTIVE</span>';

    const html = `
      <div class="modal-header">
        <div style="flex:1;">
          <div style="display:flex;align-items:center;gap:10px;font-size:11px;color:var(--color-text-muted);">
            <span>${cat?.icon || ""} ${esc(cat?.name || "")}</span>
            <span>·</span>
            <span>${esc(p.sku)}</span>
            ${isOwner ? `<span>·</span> ${statusPill}` : ""}
            ${isOwner && p.featured ? '<span class="status-pill" style="background:var(--color-accent-soft);color:var(--color-accent);">⭐ FEATURED</span>' : ""}
          </div>
          <h2 class="modal-title">${esc(p.name)}</h2>
        </div>
        <button class="modal-close" onclick="closeModal()">×</button>
      </div>
      <div class="modal-body">
        <div class="modal-body-split">
          <div>
            ${Catalog.coverHtml(p, "detail")}

            <div class="detail-section">
              <div style="display:flex;align-items:center;gap:8px;">
                <h4 style="margin:0;">Description</h4>
                ${p.description ? Translate.button(`catDesc_${p.id}`) : ""}
              </div>
              <p id="catDesc_${p.id}" style="margin:0;">${esc(p.description || "-")}</p>
            </div>

            <div class="detail-section">
              <h4>Details</h4>
              <div class="detail-row"><span class="label">Category</span><span class="value">${cat?.icon || ""} ${esc(cat?.name || "-")}</span></div>
              <div class="detail-row"><span class="label">Metal</span><span class="value">${esc((p.metal || "").charAt(0).toUpperCase() + (p.metal || "").slice(1))} gold</span></div>
              <div class="detail-row"><span class="label">Stones</span><span class="value">${esc(p.stones || "-")}</span></div>
              <div class="detail-row"><span class="label">Weight</span><span class="value">${esc(p.weight || "-")}</span></div>
              <div class="detail-row"><span class="label">Hallmark</span><span class="value">${esc(p.hallmark || "-")}</span></div>
              ${!isClient ? `<div class="detail-row"><span class="label">In stock</span><span class="value">${p.inventory} unit(s)</span></div>` : ""}
              ${p.tags?.length ? `<div class="detail-row"><span class="label">Tags</span><span class="value">${p.tags.map(t => `<span class="label-pill">${esc(t)}</span>`).join(" ")}</span></div>` : ""}
            </div>
          </div>

          <div>
            <div class="card" style="background:var(--color-primary-soft);border:none;">
              ${isClient && discount > 0 ? `<div style="font-size:11px;color:var(--color-text-muted);text-decoration:line-through;">Retail ${inr(p.basePrice)}</div>` : ""}
              <div style="font-size:11px;color:var(--color-primary);text-transform:uppercase;letter-spacing:0.5px;font-weight:700;margin-top:4px;">
                ${isClient ? "Your price" : "Base price"}
              </div>
              <div style="font-size:28px;font-weight:700;color:var(--color-primary);margin-top:2px;">${inr(finalPrice)}</div>
              ${isClient && discount > 0 ? `<div style="font-size:11px;color:var(--color-success);margin-top:4px;">You save ${inr(p.basePrice - finalPrice)} (${discount}% off)</div>` : ""}

              ${isOwner ? `
                <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--color-border);">
                  <div class="owner-only-inline" style="font-size:11px;color:var(--color-accent);font-weight:700;text-transform:uppercase;letter-spacing:0.5px;">🔒 Internal</div>
                  <div style="font-size:13px;margin-top:6px;">
                    <div class="detail-row"><span class="label">Material cost</span><span class="value">${inr(Math.round(p.basePrice * 0.42))}</span></div>
                    <div class="detail-row"><span class="label">Labor</span><span class="value">${inr(Math.round(p.basePrice * 0.15))}</span></div>
                    <div class="detail-row"><span class="label">Overhead</span><span class="value">${inr(Math.round(p.basePrice * 0.05))}</span></div>
                    <div class="detail-row"><span class="label">Margin</span><span class="value" style="color:var(--color-success);font-weight:600;">~38%</span></div>
                  </div>
                </div>
              ` : ""}
            </div>

            ${isClient ? `
              <div style="margin-top:14px;display:flex;flex-direction:column;gap:8px;">
                <button class="btn btn-primary" style="padding:12px;" onclick="showToast('✓ Quote request sent - Sales team will follow up')">Request Quote</button>
                <button class="btn" onclick="showToast('✓ Added to wishlist')">♡ Save to Wishlist</button>
                ${(typeof Session !== "undefined" && Session.allowsPortalEdit && !Session.allowsPortalEdit()) ? "" : `<button class="btn" onclick="navigate('voice-order')">🎤 Customize this design</button>`}
              </div>
            ` : ""}

            ${isOwner ? `
              <div style="margin-top:14px;display:flex;flex-direction:column;gap:6px;">
                <button class="btn btn-primary" onclick="Forms.editProduct('${esc(p.id)}')">✎ Edit details</button>
                <button class="btn" onclick="Catalog.togglePublish('${esc(p.id)}');closeModal();">${p.clientVisible !== false ? "🔒 Hide from clients" : "🌐 Publish to clients"}</button>
                <button class="btn" onclick="Catalog.toggleFeatured('${esc(p.id)}');closeModal();">${p.featured ? "☆ Remove from featured" : "⭐ Mark as featured"}</button>
                <button class="btn" onclick="Catalog.changeStatus('${esc(p.id)}', '${p.status === 'active' ? 'draft' : 'active'}')">${p.status === 'active' ? '📝 Move to draft' : '✅ Mark active'}</button>
                <button class="btn" onclick="Catalog.duplicate('${esc(p.id)}')">📋 Duplicate</button>
                <button class="btn btn-danger" onclick="Catalog.delete('${esc(p.id)}')">🗑 Delete</button>
              </div>
            ` : ""}

            ${!isOwner && !isClient ? `
              <div style="margin-top:14px;display:flex;flex-direction:column;gap:6px;">
                <button class="btn" onclick="Catalog.shareWithClient('${esc(p.id)}')">📤 Share with client</button>
                <button class="btn" onclick="Catalog.useInOrder('${esc(p.id)}')">📋 Use in new order</button>
              </div>
            ` : ""}
          </div>
        </div>
      </div>
    `;
    document.getElementById("modal").innerHTML = html;
    document.getElementById("modalBackdrop").hidden = false;
  },

  // ============================================================
  // Actions
  // ============================================================
  setFilter(f) {
    Catalog.filter = f;
    AppState.refresh();
  },

  _searchTimer: null,
  debouncedSearch(q) {
    Catalog.search = q;
    clearTimeout(Catalog._searchTimer);
    Catalog._searchTimer = setTimeout(() => {
      AppState.refresh();
      // Refocus the search input after re-render
      setTimeout(() => {
        const input = document.querySelector('.toolbar input');
        if (input) {
          input.focus();
          input.setSelectionRange(input.value.length, input.value.length);
        }
      }, 0);
    }, 250);
  },

  setSearch(q) {
    Catalog.search = q;
    AppState.refresh();
    setTimeout(() => {
      const input = document.querySelector('.toolbar input');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    }, 0);
  },

  setStatusFilter(s) {
    Catalog.statusFilter = s;
    AppState.refresh();
  },

  setMetalFilter(m) {
    Catalog.metalFilter = m;
    AppState.refresh();
  },

  setPriceFilter(p) {
    Catalog.priceFilter = p;
    AppState.refresh();
  },

  setSortBy(s) {
    Catalog.sortBy = s;
    AppState.refresh();
  },

  async togglePublish(productId) {
    const p = DATA.catalog.find(x => x.id === productId);
    if (!p) return;
    p.clientVisible = p.clientVisible === false;
    if (Catalog._isLive() && isUuid(productId)) {
      try {
        await API.catalog.products.update(productId, { client_visible: p.clientVisible });
      } catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    showToast(p.clientVisible ? `🌐 ${p.name} published to clients` : `🔒 ${p.name} hidden from clients`);
    AppState.refresh();
  },

  async toggleFeatured(productId) {
    const p = DATA.catalog.find(x => x.id === productId);
    if (!p) return;
    p.featured = !p.featured;
    if (Catalog._isLive() && isUuid(productId)) {
      try {
        await API.catalog.products.update(productId, { featured: p.featured });
      } catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    showToast(p.featured ? `⭐ ${p.name} featured` : `☆ ${p.name} unfeatured`);
    AppState.refresh();
  },

  async changeStatus(productId, newStatus) {
    const p = DATA.catalog.find(x => x.id === productId);
    if (!p) return;
    p.status = newStatus;
    p.updatedAt = new Date().toISOString().slice(0, 10);
    if (Catalog._isLive() && isUuid(productId)) {
      try {
        await API.catalog.products.update(productId, { status: newStatus });
      } catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    showToast(`✓ Status changed to ${newStatus}`);
    closeModal();
    AppState.refresh();
  },

  async duplicate(productId) {
    const p = DATA.catalog.find(x => x.id === productId);
    if (!p) return;
    if (Catalog._isLive() && isUuid(productId)) {
      try {
        const row = await API.catalog.products.duplicate(productId);
        const cat = getCategory(row.category_id);
        DATA.catalog.push({
          id: row.id, sku: row.sku, name: row.name, category: cat?.name || "-",
          categoryId: row.category_id, metal: row.metal, icon: row.icon,
          basePrice: Number(row.base_price), stones: row.stones, description: row.description,
          weight: row.weight, hallmark: row.hallmark, tags: row.tags || [], inventory: row.inventory,
          status: row.status, clientVisible: row.client_visible, featured: row.featured,
          image: p.image || "", coverFileId: row.cover_file_id || p.coverFileId || null,
          createdAt: (row.created_at || "").slice(0, 10), updatedAt: (row.updated_at || "").slice(0, 10),
        });
        showToast("✓ Duplicated as draft (saved)");
        closeModal();
        AppState.refresh();
        return;
      } catch (e) { showToast("✗ " + e.message); return; }
    }
    // Prototype mode - deep copy tags array
    const copy = {
      ...p,
      id: "p" + (DATA.catalog.length + 1) + "_" + Date.now().toString(36),
      sku: p.sku + "-COPY",
      name: p.name + " (copy)",
      status: "draft",
      featured: false,
      tags: [...(p.tags || [])],
      createdAt: new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    DATA.catalog.push(copy);
    showToast("✓ Duplicated as draft");
    closeModal();
    AppState.refresh();
  },

  async delete(productId) {
    const p = DATA.catalog.find(x => x.id === productId);
    if (!p) return;
    if (!confirm(`Delete "${p.name}" permanently?`)) return;
    DATA.catalog = DATA.catalog.filter(x => x.id !== productId);
    if (Catalog._isLive() && isUuid(productId)) {
      try {
        await API.catalog.products.delete(productId);
      } catch (e) { showToast("Deleted locally (" + e.message + ")"); }
    }
    showToast("🗑 Product deleted");
    closeModal();
    AppState.refresh();
  },

  // ── Staff actions (non-owner, non-client) ──
  shareWithClient(productId) {
    const p = DATA.catalog.find(x => x.id === productId);
    if (!p) return;
    p.clientVisible = true;
    if (Catalog._isLive() && isUuid(productId)) {
      API.catalog.products.update(productId, { client_visible: true }).catch(() => {});
    }
    showToast(`📤 ${p.name} shared with clients`);
    closeModal();
    AppState.refresh();
  },

  useInOrder(productId) {
    const p = DATA.catalog.find(x => x.id === productId);
    if (!p) return;
    // Pre-fill a new card with product data
    Forms.newCard(null, null);
    setTimeout(() => {
      const titleEl = document.getElementById("f_title");
      const budgetEl = document.getElementById("f_budget");
      const descEl = document.getElementById("f_desc");
      if (titleEl) titleEl.value = p.name;
      if (budgetEl) budgetEl.value = p.basePrice;
      if (descEl) descEl.value = `Based on catalog item ${p.sku}: ${p.stones}, ${p.metal} gold${p.description ? ". " + p.description : ""}`;
    }, 100);
  },
};
