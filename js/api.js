/* =============================================================
   Aurum ERP - Frontend API client
   Centralized fetch wrapper for the production backend.

   Configure base URL:
     - Default: window.location.origin (same host as frontend)
     - Override: set window.__AURUM_API_BASE__ before this script loads
                 e.g. <script>window.__AURUM_API_BASE__="https://api.aurum.example.com"</script>

   Auth: after Supabase login, call API.setToken(jwt). Every request
   automatically sends "Authorization: Bearer <jwt>".
   The JWT is kept in localStorage so a refresh, a new tab, or reopening
   the browser stays signed in until the user chooses Sign out.
   ============================================================= */

const API_BASE =
  (typeof window !== "undefined" && window.__AURUM_API_BASE__) ||
  (typeof window !== "undefined" ? window.location.origin : "");

const TOKEN_KEY = "aurum_jwt";
function readStoredToken() {
  try {
    const saved = localStorage.getItem(TOKEN_KEY);
    if (saved) return saved;
    // Older builds kept the JWT only for this tab. Move it so it survives.
    const legacy = sessionStorage.getItem(TOKEN_KEY);
    if (legacy) {
      localStorage.setItem(TOKEN_KEY, legacy);
      sessionStorage.removeItem(TOKEN_KEY);
      return legacy;
    }
  } catch (e) {}
  return null;
}
const getToken = () => readStoredToken();
const setToken = (t) => {
  try {
    if (t) {
      localStorage.setItem(TOKEN_KEY, t);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
    sessionStorage.removeItem(TOKEN_KEY);
  } catch (e) {}
};

// The saved access token can expire while Supabase still has a valid
// refresh token. One shared refresh so parallel 401s don't each start one.
let refreshInFlight = null;
function refreshAccessToken() {
  const client = (typeof Auth !== "undefined" && Auth.supabase) || (typeof window !== "undefined" && window.Auth && window.Auth.supabase);
  if (!client || !client.auth || typeof client.auth.refreshSession !== "function") return Promise.resolve(null);
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const { data, error } = await client.auth.refreshSession();
        const token = data && data.session && data.session.access_token;
        if (error || !token) return null;
        setToken(token);
        return token;
      } catch (e) {
        return null;
      }
    })().finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

async function request(path, opts = {}, retried = false) {
  const { method = "GET", body, headers = {}, formData, query } = opts;
  const finalHeaders = { ...headers };
  if (body && !formData) finalHeaders["Content-Type"] = "application/json";
  const token = getToken();
  if (token) finalHeaders["Authorization"] = `Bearer ${token}`;

  let url = `${API_BASE}${path}`;
  if (query) {
    const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v != null)).toString();
    if (qs) url += (url.includes("?") ? "&" : "?") + qs;
  }

  const res = await fetch(url, {
    method, headers: finalHeaders,
    body: formData ? formData : (body ? JSON.stringify(body) : undefined),
    credentials: "include",
  });

  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  const payload = isJson ? await res.json().catch(() => ({})) : await res.text();

  if (!res.ok) {
    // "Authentication required" means this browser's saved login was missing
    // or expired. Refresh it once and send the card save again.
    if (res.status === 401 && !retried) {
      const fresh = await refreshAccessToken();
      if (fresh) return request(path, opts, true);
    }
    const message = res.status === 401
      ? "Your sign-in expired. Sign in again, then try once more."
      : (payload?.message || `HTTP ${res.status}`);
    const err = new Error(message);
    err.status = res.status;
    err.code = payload?.error;
    err.payload = payload;
    throw err;
  }
  return payload;
}

const get   = (p, query)    => request(p, { method: "GET", query });
const post  = (p, body)     => request(p, { method: "POST", body });
const put   = (p, body)     => request(p, { method: "PUT", body });
const patch = (p, body)     => request(p, { method: "PATCH", body });
const del   = (p)           => request(p, { method: "DELETE" });

// Phone photos are often 5–15MB. Sending those whole is what made an
// attach sit for a minute or two. Shrink to a clear JPEG first so the
// upload is a few hundred KB and finishes in a second or two.
const PHOTO_MAX_EDGE = 1600;
const PHOTO_MAX_BYTES = 450 * 1024;

async function shrinkImageFile(file) {
  if (!file || typeof createImageBitmap !== "function") return file;
  const type = String(file.type || "");
  if (!type.startsWith("image/") || type === "image/gif") return file;
  if (type === "image/jpeg" && file.size > 0 && file.size <= PHOTO_MAX_BYTES) return file;
  try {
    const bitmap = await createImageBitmap(file);
    let width = bitmap.width;
    let height = bitmap.height;
    const scale = Math.min(1, PHOTO_MAX_EDGE / Math.max(width, height, 1));
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    if (typeof bitmap.close === "function") bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob || blob.size >= file.size) return file;
    const base = String(file.name || "photo").replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } catch (e) {
    return file;
  }
}

// =============================================================
// Public surface - one namespace per resource
// =============================================================
const API = {
  setToken, getToken,
  health: () => get("/health"),
  me: () => get("/api/me"),
  publicConfig: () => get("/api/public-config"),

  // ----- Clients -----
  clients: {
    list:   ()         => get("/api/clients"),
    get:    (id)       => get(`/api/clients/${id}`),
    create: (data)     => post("/api/clients", data),
    update: (id, p)    => patch(`/api/clients/${id}`, p),
    delete: (id)       => del(`/api/clients/${id}`),

    subUsers: {
      add:    (clientId, data)         => post(`/api/clients/${clientId}/sub-users`, data),
      update: (clientId, subUserId, p) => patch(`/api/clients/${clientId}/sub-users/${subUserId}`, p),
      remove: (clientId, subUserId)    => del(`/api/clients/${clientId}/sub-users/${subUserId}`),
    },
  },

  // ----- Boards + Columns + Members -----
  boards: {
    list:        ()                    => get("/api/boards"),
    get:         (id)                  => get(`/api/boards/${id}`),
    create:      (data)                => post("/api/boards", data),
    update:      (id, p)               => patch(`/api/boards/${id}`, p),
    delete:      (id)                  => del(`/api/boards/${id}`),
    duplicate:   (id)                  => post(`/api/boards/${id}/duplicate`),
    star:        (id)                  => post(`/api/boards/${id}/star`),
    unstar:      (id)                  => post(`/api/boards/${id}/unstar`),
    addMember:   (id, userId)          => post(`/api/boards/${id}/members`, { userId }),
    removeMember:(id, userId)          => del(`/api/boards/${id}/members/${userId}`),

    columns: {
      add:       (boardId, data)               => post(`/api/boards/${boardId}/columns`, data),
      update:    (boardId, colId, patch)       => request(`/api/boards/${boardId}/columns/${colId}`, { method: "PATCH", body: patch }),
      delete:    (boardId, colId)              => del(`/api/boards/${boardId}/columns/${colId}`),
      duplicate: (boardId, colId)              => post(`/api/boards/${boardId}/columns/${colId}/duplicate`),
      reorder:   (boardId, order)              => post(`/api/boards/${boardId}/columns/reorder`, { order }),
    },
  },

  // ----- Cards (with all sub-resources) -----
  cards: {
    list:        (filters)                 => get("/api/cards", filters),
    placement:   ()                        => get("/api/cards/placement"),
    get:         (id)                      => get(`/api/cards/${id}`),
    create:      (data)                    => post("/api/cards", data),
    update:      (id, p)                   => patch(`/api/cards/${id}`, p),
    delete:      (id)                      => del(`/api/cards/${id}`),
    archive:     (id)                      => post(`/api/cards/${id}/archive`),
    unarchive:   (id)                      => post(`/api/cards/${id}/unarchive`),
    move:        (id, body)                => post(`/api/cards/${id}/move`, body),
    duplicate:   (id)                      => post(`/api/cards/${id}/duplicate`),
    addAssignee: (id, userId)              => post(`/api/cards/${id}/assignees/${userId}`),
    removeAssignee: (id, userId)           => del(`/api/cards/${id}/assignees/${userId}`),
    watch:       (id)                      => post(`/api/cards/${id}/watch`),
    unwatch:     (id)                      => del(`/api/cards/${id}/watch`),
    addWatcher:    (id, userId)            => post(`/api/cards/${id}/watchers/${userId}`),
    removeWatcher: (id, userId)            => del(`/api/cards/${id}/watchers/${userId}`),
    clientWatch:   (id, on)                => post(`/api/cards/${id}/client-watch`, { on }),
    addLabel:    (id, label)               => post(`/api/cards/${id}/labels`, { label }),
    removeLabel: (id, label)               => del(`/api/cards/${id}/labels/${encodeURIComponent(label)}`),
    addComment:  (id, body)                => post(`/api/cards/${id}/comments`, { body }),
    updateComment:(id, commentId, body)    => patch(`/api/cards/${id}/comments/${commentId}`, { body }),
    deleteComment:(id, commentId)          => del(`/api/cards/${id}/comments/${commentId}`),
    activity:    (id)                      => get(`/api/cards/${id}/activity`),

    checklists: {
      add:        (cardId, name)                  => post(`/api/cards/${cardId}/checklists`, { name }),
      update:     (cardId, clId, patch)           => request(`/api/cards/${cardId}/checklists/${clId}`, { method: "PATCH", body: patch }),
      delete:     (cardId, clId)                  => del(`/api/cards/${cardId}/checklists/${clId}`),
      addItem:    (cardId, clId, text)            => post(`/api/cards/${cardId}/checklists/${clId}/items`, { text }),
      updateItem: (cardId, clId, itemId, patch)   => request(`/api/cards/${cardId}/checklists/${clId}/items/${itemId}`, { method: "PATCH", body: patch }),
      deleteItem: (cardId, clId, itemId)          => del(`/api/cards/${cardId}/checklists/${clId}/items/${itemId}`),
    },

    timeLogs: {
      add: (cardId, entry) => post(`/api/cards/${cardId}/time-logs`, entry),
    },
  },

  // ----- Catalog (categories + products + tiers) -----
  catalog: {
    categories: {
      list:    ()                      => get("/api/catalog/categories"),
      create:  (data)                  => post("/api/catalog/categories", data),
      update:  (id, p)                 => patch(`/api/catalog/categories/${id}`, p),
      delete:  (id)                    => del(`/api/catalog/categories/${id}`),
      reorder: (order)                 => post("/api/catalog/categories/reorder", { order }),
    },
    products: {
      list:           (filters)        => get("/api/catalog/products", filters),
      get:            (id)             => get(`/api/catalog/products/${id}`),
      create:         (data)           => post("/api/catalog/products", data),
      update:         (id, p)          => patch(`/api/catalog/products/${id}`, p),
      delete:         (id)             => del(`/api/catalog/products/${id}`),
      duplicate:      (id)             => post(`/api/catalog/products/${id}/duplicate`),
      togglePublish:  (id)             => post(`/api/catalog/products/${id}/toggle-publish`),
      toggleFeatured: (id)             => post(`/api/catalog/products/${id}/toggle-featured`),
    },
    pricingTiers: {
      list:   ()                       => get("/api/catalog/pricing-tiers"),
      update: (id, p)                  => patch(`/api/catalog/pricing-tiers/${id}`, p),
    },
  },

  // ----- Invoices + Payments -----
  invoices: {
    list:           ()                  => get("/api/invoices"),
    get:            (id)                => get(`/api/invoices/${id}`),
    create:         (data)              => post("/api/invoices", data),
    update:         (id, data)          => patch(`/api/invoices/${id}`, data),
    delete:         (id)                => del(`/api/invoices/${id}`),
    send:           (id)                => post(`/api/invoices/${id}/send`),
    recordPayment:  (id, body)          => post(`/api/invoices/${id}/record-payment`, body),
    cash:           (id, body)          => post(`/api/invoices/${id}/cash`, body),
    pdf: async (id) => {
      const res = await fetch(`${API_BASE}/api/invoices/${id}/pdf`, {
        headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {},
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.message || `HTTP ${res.status}`);
      }
      return res.blob();
    },
  },
  payments: {
    list: ()         => get("/api/payments"),
    get:  (id)       => get(`/api/payments/${id}`),
  },

  // ----- Team (members, roles, departments, permissions) -----
  team: {
    permissions: ()  => get("/api/team/permissions"),
    members: {
      list:    ()                  => get("/api/team/members"),
      invite:  (data)              => post("/api/team/members/invite", data),
      update:  (id, p)             => patch(`/api/team/members/${id}`, p),
      remove:  (id)                => del(`/api/team/members/${id}`),
    },
    roles: {
      list:                ()                       => get("/api/team/roles"),
      create:              (data)                   => post("/api/team/roles", data),
      update:              (id, p)                  => patch(`/api/team/roles/${id}`, p),
      delete:              (id)                     => del(`/api/team/roles/${id}`),
      setPermissions:      (id, keys)               => put(`/api/team/roles/${id}/permissions`, { keys }),
      togglePermission:    (id, key)                => post(`/api/team/roles/${id}/permissions/${key}`),
    },
    departments: {
      list:   ()                                       => get("/api/team/departments"),
      create: (data)                                   => post("/api/team/departments", data),
      update: (id, p)                                  => patch(`/api/team/departments/${id}`, p),
      delete: (id)                                     => del(`/api/team/departments/${id}`),
      split:  (id, body)                               => post(`/api/team/departments/${id}/split`, body),
    },
  },

  // ----- Attendance (owner and head of design check the team in) -----
  attendance: {
    bundle:        ()           => get("/api/attendance"),
    saveDay:       (data)       => put("/api/attendance/day", data),
    createLeave:   (data)       => post("/api/attendance/leave", data),
    setLeave:      (id, status) => patch(`/api/attendance/leave/${id}`, { status }),
    removeLeave:   (id)         => del(`/api/attendance/leave/${id}`),
    addHoliday:    (data)       => post("/api/attendance/holidays", data),
    removeHoliday: (id)         => del(`/api/attendance/holidays/${id}`),
  },

  // ----- Personal to-dos -----
  todos: {
    list:           ()                  => get("/api/todos"),
    create:         (data)              => post("/api/todos", data),
    update:         (id, p)             => patch(`/api/todos/${id}`, p),
    delete:         (id)                => del(`/api/todos/${id}`),
    clearCompleted: ()                  => post("/api/todos/clear-completed"),
  },

  // ----- Notifications -----
  notifications: {
    list:          ()                   => get("/api/notifications"),
    markRead:      (id)                 => post(`/api/notifications/${id}/read`),
    markAllRead:   ()                   => post("/api/notifications/mark-all-read"),
    toRoles:       (data)               => post("/api/notifications/roles", data),
    pushStatus:    ()                   => get("/api/notifications/push-status"),
    addDevice:     (token, platform)    => post("/api/notifications/devices", { token, platform }),
    removeDevice:  (token)              => request("/api/notifications/devices", { method: "DELETE", body: { token } }),
  },

  // ----- Automations -----
  automations: {
    list:   ()           => get("/api/automations"),
    create: (data)       => post("/api/automations", data),
    update: (id, p)      => patch(`/api/automations/${id}`, p),
    delete: (id)         => del(`/api/automations/${id}`),
  },

  // ----- Reports -----
  reports: {
    salesByClient:     () => get("/api/reports/sales-by-client"),
    agingReceivables:  () => get("/api/reports/aging-receivables"),
    gst:               () => get("/api/reports/sales-tax"),
    salesTax:          () => get("/api/reports/sales-tax"),
    pnl:               () => get("/api/reports/pnl"),
    creditUtilization: () => get("/api/reports/credit-utilization"),
  },

  // ----- Activity log -----
  activity: {
    list: (filters)      => get("/api/activity", filters),
  },

  // ----- Translation (OpenAI, via backend) -----
  translate: {
    status: ()                   => get("/api/translate/status"),
    text:   (text, to = "Hindi") => post("/api/translate", { text, to }),
    // Returns the original text unless the user picked Hindi.
    ifHindi: async (text) => {
      if (!text || localStorage.getItem("lang") !== "hi") return text;
      try { return (await post("/api/translate", { text, to: "Hindi" })).text || text; }
      catch (err) { console.warn("[translate]", err?.message || err); return text; }
    },
  },

  // ----- Files (DO Spaces) -----
  commerce: {
    status:    () => get("/api/commerce/status"),
    taxQuote:  (body) => post("/api/commerce/tax/quote", body),
    checkout:  (invoiceId) => post(`/api/invoices/${invoiceId}/checkout`),
    confirmRazorpay: (invoiceId, body) => post(`/api/invoices/${invoiceId}/razorpay/confirm`, body),
    refund:    (invoiceId, body) => post(`/api/invoices/${invoiceId}/refund`, body),
    memos:     () => get("/api/credit-memos"),
    statements: () => get("/api/statements"),
    sendStatements: (body) => post("/api/statements/send", body || {}),
    sendStatementTo: (id, to) => post(`/api/statements/${id}/send-to`, { to }),
    runJobs:   () => post("/api/commerce/jobs/run"),
    quotes:    () => get("/api/quotes"),
    createQuote: (body) => post("/api/quotes", body),
    sendQuote: (id) => post(`/api/quotes/${id}/send`),
    acceptQuote: (id) => post(`/api/quotes/${id}/accept`),
    invoiceQuote: (id) => post(`/api/quotes/${id}/invoice`),
    shipments: () => get("/api/shipments"),
    ship:      (body) => post("/api/shipments", body),
    search:    (q) => get("/api/search", { q }),
    transcribe: async ({ file, transcript }) => {
      const fd = new FormData();
      if (transcript) fd.append("transcript", transcript);
      if (file) fd.append("file", file);
      return request("/api/voice/transcribe", { method: "POST", formData: fd });
    },
    download: async (path, filename) => {
      const res = await fetch(`${API_BASE}${path}`, {
        headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {},
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.message || `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    },
  },
  floor: {
    rates:    () => get("/api/floor/rates"),
    refreshRates: () => post("/api/floor/rates/refresh"),
    price:    (body) => post("/api/floor/price", body),
    inventory: () => get("/api/floor/inventory"),
    addItem:  (body) => post("/api/floor/inventory", body),
    moveItem: (id, body) => post(`/api/floor/inventory/${id}/move`, body),
    bench:    () => get("/api/floor/bench"),
    issueJob: (body) => post("/api/floor/bench", body),
    receiveJob: (id, body) => post(`/api/floor/bench/${id}/receive`, body),
    appraisals: () => get("/api/floor/appraisals"),
    addAppraisal: (body) => post("/api/floor/appraisals", body),
    repairs:  () => get("/api/floor/repairs"),
    addRepair: (body) => post("/api/floor/repairs", body),
    repairStatus: (id, status) => post(`/api/floor/repairs/${id}/status`, { status }),
    makeTag:  (body) => post("/api/floor/tags", body),
    tagSvg:   async (code) => {
      const res = await fetch(`${API_BASE}/api/floor/tags/${encodeURIComponent(code)}/svg`, {
        headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {},
      });
      if (!res.ok) throw new Error("Could not draw the tag");
      return res.text();
    },
    resolveTag: (code) => get(`/api/qr/${encodeURIComponent(code)}`),
  },

  files: {
    prepare: shrinkImageFile,
    upload: async ({ file, ownerType, ownerId, visibility = "private" }) => {
      const ALLOWED = ["card", "catalog", "client", "invoice", "user", "comment", "quote", "appraisal", "repair"];
      if (!file) throw new Error("No file provided for upload");
      if (!ownerType || !ALLOWED.includes(ownerType)) throw new Error(`ownerType must be one of: ${ALLOWED.join(", ")}`);
      if (!ownerId) throw new Error("ownerId is required for file uploads");

      file = await shrinkImageFile(file);
      const fd = new FormData();
      fd.append("file", file);
      fd.append("ownerType", ownerType);
      fd.append("ownerId", String(ownerId));
      fd.append("visibility", visibility);

      try {
        return await request("/api/files/upload", { method: "POST", formData: fd });
      } catch (err) {
        // Include server payload if available for easier debugging
        console.error("[API.files.upload] upload failed", err, err.payload || null);
        throw err;
      }
    },
    uploadLarge: async ({ file, ownerType, ownerId, visibility = "private" }) => {
      file = await shrinkImageFile(file);
      const presign = await post("/api/files/presign", {
        ownerType, ownerId, visibility,
        filename: file.name,
        contentType: file.type || "application/octet-stream",
      });
      const put = await fetch(presign.uploadUrl, {
        method: "PUT", body: file,
        headers: { "Content-Type": file.type || "application/octet-stream", "x-amz-acl": "private" },
      });
      if (!put.ok) throw new Error(`Upload failed (HTTP ${put.status})`);
      return post("/api/files/confirm", {
        key: presign.key,
        ownerType, ownerId, visibility,
        filename: file.name,
        contentType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      });
    },
    getUrl: (id) => get(`/api/files/${id}/url`),
    delete: (id) => del(`/api/files/${id}`),
  },
};

if (typeof window !== "undefined") window.API = API;

// "Translate to Hindi" button. Pass the id of the element holding the text
// (plus an optional selector inside it); clicking again restores the English.
const Translate = {
  button(targetId, innerSelector = "") {
    const attr = (v) => String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    return `<button type="button" class="btn btn-sm tr-btn"
      data-tr-id="${attr(targetId)}" data-tr-inner="${attr(innerSelector)}"
      onclick="event.stopPropagation(); Translate.toggle(this)"
      style="padding:2px 8px;font-size:11px;line-height:1.4;">अ Hindi</button>`;
  },

  async toggle(btn) {
    const host = document.getElementById(btn.dataset.trId);
    const el = host && btn.dataset.trInner ? host.querySelector(btn.dataset.trInner) : host;
    if (!el) return;

    if (el.dataset.trOriginal != null) {
      el.textContent = el.dataset.trOriginal;
      delete el.dataset.trOriginal;
      btn.textContent = "अ Hindi";
      return;
    }

    const english = el.textContent.trim();
    if (!english || english === "-") return;

    btn.disabled = true;
    btn.textContent = "Translating…";
    try {
      const { text } = await API.translate.text(english, "Hindi");
      el.dataset.trOriginal = el.textContent;
      el.textContent = text || english;
      btn.textContent = "A English";
    } catch (err) {
      btn.textContent = "अ Hindi";
      const msg = err?.message || "Translation failed";
      if (typeof showToast === "function") showToast(msg); else alert(msg);
    } finally {
      btn.disabled = false;
    }
  },
};

if (typeof window !== "undefined") window.Translate = Translate;