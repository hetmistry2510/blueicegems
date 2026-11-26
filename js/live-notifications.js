/* =============================================================
   Live notifications
   - Sends notifyRoles() alerts to the server so other people get them
   - Checks the server every 30s and when the app comes back to the front
   - In the Android app: asks for notification permission, registers the
     phone for push, and opens the card when a notification is tapped
   ============================================================= */
const LiveNotifications = {
  POLL_MS: 30000,
  STAFF_ROLES: ["owner", "sales", "hod", "designer", "production", "accountant"],
  DEVICE_KEY: "aurum_push_device_v1",
  _timer: null,
  _seen: null,
  _userKey: null,
  _loading: null,
  _listening: false,
  _pushBound: false,

  live() {
    return !!(window.__AURUM_LIVE__ && window.API && API.notifications && API.getToken && API.getToken());
  },

  native() {
    return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  },

  // The site does not bundle @capacitor/core, so registerPlugin() is missing;
  // the native bridge exposes each plugin on Capacitor.Plugins instead.
  plugin(name) {
    try {
      if (!this.native()) return null;
      const cap = window.Capacitor;
      if (cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
      if (cap.registerPlugin && cap.isPluginAvailable && cap.isPluginAvailable(name)) return cap.registerPlugin(name);
      return null;
    } catch (e) {
      return null;
    }
  },

  linkFor({ cardId, clientId, link } = {}) {
    if (link) return link;
    if (cardId) return `card:${cardId}`;
    if (clientId) return `client:${clientId}`;
    return null;
  },

  // Called by notifyRoles(): the local copy stays on this device, this one reaches everyone else.
  share(roles, { title = "", text, level = "info", cardId = null, clientId = null, link = null } = {}) {
    if (!this.live() || !text) return;
    if (typeof Session !== "undefined" && Session.isPreviewing && Session.isPreviewing()) return;
    const targets = [...new Set((Array.isArray(roles) ? roles : [roles]).map(r => String(r || "").toLowerCase()))]
      .filter(r => this.STAFF_ROLES.includes(r));
    if (!targets.length) return;
    API.notifications.toRoles({
      roles: targets,
      title: title || null,
      body: String(text).slice(0, 500),
      level: ["info", "success", "warning", "danger"].includes(level) ? level : "info",
      link: this.linkFor({ cardId, clientId, link }),
    }).catch(err => console.warn("[notify] share failed:", err.message));
  },

  map(n) {
    const link = n.link || "";
    const cardId = link.startsWith("card:") ? link.slice(5) : null;
    const clientId = link.startsWith("client:") ? link.slice(7) : null;
    const mention = /mentioned/i.test(n.body || "");
    return {
      id: n.id,
      fromServer: true,
      type: link === "mytasks" ? (mention ? "mention" : "assignment") : (cardId ? "order" : "info"),
      role: (typeof AppState !== "undefined" && AppState.role) || "",
      userId: typeof getCurrentUserId === "function" ? getCurrentUserId() : null,
      level: n.level || "info",
      title: n.title || (link === "mytasks" ? (mention ? "Mention" : "Task") : "Update"),
      text: n.body,
      unread: !n.read,
      createdAt: n.created_at,
      task: link === "mytasks",
      cardId,
      linkClientId: clientId,
    };
  },

  async load({ silent = false } = {}) {
    if (!this.live()) return;
    if (this._loading) return this._loading;
    this._loading = (async () => {
      try {
        const { notifications } = await API.notifications.list();
        const userKey = (typeof Session !== "undefined" && Session.user && Session.user.id) || "anon";
        const fresh = this._seen === null || this._userKey !== userKey;
        if (fresh) {
          this._seen = new Set();
          this._userKey = userKey;
        }
        const mapped = (notifications || []).map(n => this.map(n));
        const arrived = mapped.filter(n => n.unread && !this._seen.has(n.id));
        mapped.forEach(n => this._seen.add(n.id));

        const serverTexts = new Set(mapped.map(n => String(n.text || "").trim()));
        const local = (DATA.notifications || []).filter(n => !n.fromServer && !serverTexts.has(String(n.text || "").trim()));
        DATA.notifications = [...mapped, ...local].slice(0, 200);
        this.redraw();
        if (!fresh && !silent && arrived.length) this.announce(arrived);
      } catch (e) {
        /* offline or signed out: keep what is on screen */
      } finally {
        this._loading = null;
      }
    })();
    return this._loading;
  },

  redraw() {
    if (typeof Notifications === "undefined") return;
    Notifications.updateBadge();
    const popover = document.getElementById("notificationsPopover");
    if (popover && popover.style.display !== "none") Notifications.renderPopover(Notifications.currentTab || "all");
    if (typeof AppState !== "undefined" && AppState.view === "notifications" && typeof renderNotifications === "function") {
      renderNotifications();
    }
  },

  announce(items) {
    if (typeof playNotificationSound === "function") playNotificationSound();
    const n = items[0];
    const more = items.length > 1 ? ` (+${items.length - 1} more)` : "";
    if (typeof displayActivityBanner === "function") {
      displayActivityBanner({ title: n.title, text: n.text + more, level: n.level, cardId: n.cardId, clientId: n.linkClientId });
    } else if (typeof showToast === "function") {
      showToast(`🔔 ${n.title}: ${n.text}${more}`);
    }
  },

  open(link, notificationId) {
    if (notificationId && typeof Notifications !== "undefined") Notifications.markRead(notificationId);
    const role = (typeof AppState !== "undefined" && AppState.role) || "owner";
    if (link && link.startsWith("card:") && typeof Kanban !== "undefined" && Kanban.openCard) {
      Kanban.openCard(link.slice(5), role);
    } else if (link && link.startsWith("client:") && typeof Clients !== "undefined" && Clients.openProfile) {
      Clients.openProfile(link.slice(7), role);
    } else if (link === "mytasks" && typeof navigate === "function") {
      navigate("mytasks");
    } else if (typeof navigate === "function") {
      navigate("notifications");
    }
  },

  // ---- lifecycle ----
  async start() {
    if (!this.live()) return;
    await this.load({ silent: true });
    clearInterval(this._timer);
    this._timer = setInterval(() => { if (!document.hidden) this.load(); }, this.POLL_MS);
    if (!this._listening) {
      this._listening = true;
      document.addEventListener("visibilitychange", () => { if (!document.hidden) this.load(); });
      const app = this.plugin("App");
      if (app && app.addListener) app.addListener("resume", () => this.load());
    }
    this.registerPush();
  },

  async stop() {
    clearInterval(this._timer);
    this._timer = null;
    this._seen = null;
    const token = this._savedDevice();
    if (token && this.live()) {
      try { await API.notifications.removeDevice(token); } catch (e) {}
    }
    try { localStorage.removeItem(this.DEVICE_KEY); } catch (e) {}
  },

  _savedDevice() {
    try { return localStorage.getItem(this.DEVICE_KEY); } catch (e) { return null; }
  },

  // ---- Android / iOS push ----
  // PushConfig ships only in Android builds that know whether Firebase is set up.
  // Without it, register() could crash the app, so older APKs stay on in-app alerts.
  async pushReady() {
    const config = this.plugin("PushConfig");
    const push = this.plugin("PushNotifications");
    if (!config || !push) return null;
    try {
      const { enabled } = await config.status();
      return enabled ? push : null;
    } catch (e) {
      return null;
    }
  },

  async registerPush() {
    const push = await this.pushReady();
    if (!push) return;
    try {
      let perm = await push.checkPermissions();
      if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") {
        perm = await push.requestPermissions();
      }
      if (perm.receive !== "granted") {
        this.permissionHint();
        return;
      }
      await this.bindPush(push);
      try {
        await push.createChannel({
          id: "alerts",
          name: "Orders and updates",
          description: "New orders, approvals, tasks and order stage changes",
          importance: 5,
          visibility: 1,
          vibration: true,
          lights: true,
        });
      } catch (e) { /* iOS has no channels */ }
      await push.register();
    } catch (e) {
      console.warn("[push] setup failed:", e && e.message);
    }
  },

  permissionHint() {
    let shown = false;
    try { shown = sessionStorage.getItem("aurum_push_hint") === "1"; sessionStorage.setItem("aurum_push_hint", "1"); } catch (e) {}
    if (!shown && typeof showToast === "function") {
      showToast("Notifications are off. Turn them on in Settings → Apps → Gateway of Diamonds → Notifications.");
    }
  },

  async bindPush(push) {
    if (this._pushBound) return;
    this._pushBound = true;
    await push.addListener("registration", async ({ value }) => {
      if (!value) return;
      try {
        const res = await API.notifications.addDevice(value, "android");
        localStorage.setItem(this.DEVICE_KEY, value);
        if (res && res.serverReady === false) console.warn("[push] server has no FCM_SERVICE_ACCOUNT yet");
      } catch (e) {
        console.warn("[push] could not save device:", e.message);
      }
    });
    await push.addListener("registrationError", err => console.warn("[push] registration failed:", err && err.error));
    // App open: the phone shows nothing for foreground pushes, so show it in the app.
    await push.addListener("pushNotificationReceived", () => this.load());
    await push.addListener("pushNotificationActionPerformed", async action => {
      const data = (action && action.notification && action.notification.data) || {};
      await this.load({ silent: true });
      this.open(data.link || null, data.notificationId || null);
    });
  },
};
window.LiveNotifications = LiveNotifications;
