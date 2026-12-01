/* =============================================================
   Auth - Supabase login flow
   - Loads supabase-js (CDN) + anon config from /api/public-config
   - Email/password sign-in → stores JWT → /api/me → Session.user
   - Permission-driven app entry
   - "Demo mode" bypass for quick preview (no login)
   ============================================================= */

const Auth = {
  supabase: null,
  config: null,
  PROFILE_KEY: "aurum_profile",
  MEMBER_KEY: "aurum_member",
  _booting: false,

  // ---- Boot: open the saved page, or the sign-in screen after Sign out ----
  async boot() {
    // Demo-only mode (no backend): skip auth entirely.
    if (!window.__AURUM_LIVE__) {
      AppState.enterApp("owner");
      return;
    }

    // A team member saved only in this browser has no Supabase session.
    // A real team-member login uses the same saved token as everyone else.
    const hasStaffToken = !!(API.getToken() || Auth._tokenFromSupabaseStorage());
    if (!hasStaffToken && Auth._restoreMember()) return;

    // Staff / client owner: reopen the last page from the saved login
    // before any network call, so a refresh never dumps them on Sign in.
    const opened = Auth._openSavedStaff();
    if (!opened) Auth.showLogin();

    Auth._booting = true;
    try {
      try {
        await Auth._ensureClient();
      } catch (e) {
        // Live mode must not open the owner prototype when the API is down.
        console.warn("[auth] setup failed:", e.message);
        if (opened) return;
        Auth.showLogin();
        const errEl = document.getElementById("loginError");
        if (errEl) errEl.textContent = "Server unreachable. Check your internet and try again.";
        return;
      }

      const token = await Auth._savedAccessToken();
      if (token) {
        const ok = await Auth._applyToken(token);
        if (ok) return;
        if (Auth._loginBlock === "disabled") {
          Auth.showMemberLogin();
          const el = document.getElementById("memberLoginError");
          if (el) el.textContent = "This login has been disabled. Contact your account owner.";
          return;
        }
      }

      // Saved login is gone or the refresh token was rejected.
      Auth._clearStaff();
      Session.user = null;
      Auth.showLogin();
    } finally {
      Auth._booting = false;
    }
  },

  // Boot can give up early (offline, or a saved login opened the app first),
  // so sign-in calls this again instead of assuming the client exists.
  _clientSetup: null,
  async _ensureClient() {
    if (Auth.supabase) return Auth.supabase;
    if (!Auth._clientSetup) {
      Auth._clientSetup = (async () => {
        const res = await fetch(`${window.__AURUM_API_BASE__}/api/public-config`);
        if (!res.ok) throw new Error("public-config " + res.status);
        const config = await res.json();
        if (!config?.supabaseUrl || !config?.supabaseAnonKey) throw new Error("public-config incomplete");
        Auth.config = config;
        await Auth._loadSupabaseSdk();
        const client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false,
            storage: window.localStorage,
            storageKey: "aurum-auth",
          },
        });
        // Keep api.js in sync whenever Supabase silently refreshes the JWT.
        // The token lives in localStorage, so a new tab or a reopened browser
        // is still signed in. A refresh during boot must not wipe that token.
        client.auth.onAuthStateChange((event, session) => {
          if (event === "TOKEN_REFRESHED" || event === "SIGNED_IN" || event === "INITIAL_SESSION") {
            if (session?.access_token) API.setToken(session.access_token);
          }
          if (event === "SIGNED_OUT" && !Auth._booting) {
            API.setToken(null);
          }
        });
        Auth.supabase = client;
        return client;
      })().catch(err => {
        Auth._clientSetup = null;
        throw err;
      });
    }
    return Auth._clientSetup;
  },

  _openSavedStaff() {
    const token = API.getToken() || Auth._tokenFromSupabaseStorage();
    if (!token) return false;
    API.setToken(token);
    const me = Auth._readProfile();
    if (!me) return "pending";
    Auth.applyUser(me);
    return "open";
  },

  _tokenFromSupabaseStorage() {
    try {
      const raw = localStorage.getItem("aurum-auth");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const session = parsed?.access_token ? parsed
        : (parsed?.currentSession?.access_token ? parsed.currentSession
        : (parsed?.session?.access_token ? parsed.session : null));
      return session?.access_token || null;
    } catch (e) {
      return null;
    }
  },

  _supabaseSessionFromStorage() {
    try {
      const raw = localStorage.getItem("aurum-auth");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed?.access_token && parsed?.refresh_token) return parsed;
      if (parsed?.currentSession?.refresh_token) return parsed.currentSession;
      if (parsed?.session?.refresh_token) return parsed.session;
    } catch (e) {}
    return null;
  },

  async _savedAccessToken() {
    const { data } = await Auth.supabase.auth.getSession();
    let session = data?.session || null;
    if (!session?.access_token) {
      const cached = Auth._supabaseSessionFromStorage();
      if (cached?.refresh_token) {
        try {
          const { data: revived, error } = await Auth.supabase.auth.setSession({
            access_token: cached.access_token,
            refresh_token: cached.refresh_token,
          });
          if (!error && revived?.session?.access_token) session = revived.session;
        } catch (e) {}
      }
    }
    if (!session?.access_token) return null;
    const expMs = (session.expires_at || 0) * 1000;
    if (!expMs || expMs < Date.now() + 60 * 1000) {
      const fresh = await Auth._refreshAccessToken();
      if (fresh) return fresh;
    }
    return session.access_token;
  },

  async _refreshAccessToken() {
    if (!Auth.supabase?.auth?.refreshSession) return null;
    try {
      const { data, error } = await Auth.supabase.auth.refreshSession();
      const token = data?.session?.access_token;
      if (error || !token) return null;
      API.setToken(token);
      return token;
    } catch (e) {
      return null;
    }
  },

  _readProfile() {
    try {
      const me = JSON.parse(localStorage.getItem(Auth.PROFILE_KEY) || "null");
      if (me?.id && me?.roleId) return me;
    } catch (e) {}
    return null;
  },

  _saveProfile(me) {
    try { localStorage.setItem(Auth.PROFILE_KEY, JSON.stringify(me)); } catch (e) {}
  },

  _clearProfile() {
    try { localStorage.removeItem(Auth.PROFILE_KEY); } catch (e) {}
  },

  _clearStaff() {
    API.setToken(null);
    Auth._clearProfile();
  },

  _saveMember(member) {
    try { localStorage.setItem(Auth.MEMBER_KEY, JSON.stringify(member)); } catch (e) {}
  },

  _clearMember() {
    try { localStorage.removeItem(Auth.MEMBER_KEY); } catch (e) {}
  },

  _restoreMember() {
    try {
      const member = JSON.parse(localStorage.getItem(Auth.MEMBER_KEY) || "null");
      if (!member?.id || !member?._clientId) return false;
      Session.subUser = member;
      Session.user = null;
      Auth._clearStaff();
      Auth.hideLogin();
      AppState.enterApp("client");
      return true;
    } catch (e) {
      return false;
    }
  },

  // A request came back 401. Refresh the saved login and stay on the page.
  // The sign-in screen is only shown when the saved login is actually dead.
  async recoverOrLogin() {
    const fresh = await Auth._refreshAccessToken();
    if (fresh) return true;
    Auth._clearStaff();
    Session.user = null;
    Auth.showLogin();
    return false;
  },

  async _loadSupabaseSdk() {
    if (window.supabase?.createClient) return;
    await new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js";
      s.onload = resolve;
      s.onerror = () => reject(new Error("Failed to load supabase-js"));
      document.head.appendChild(s);
    });
  },

  // ---- Apply a JWT: store it, fetch /api/me, enter app ----
  async _applyToken(token, allowRefresh = true) {
    API.setToken(token);
    try {
      const me = await API.me();
      if (me.teamMember && me.teamActive === false) {
        Auth._loginBlock = "disabled";
        try { await Auth.supabase?.auth.signOut(); } catch (e) {}
        Auth._clearStaff();
        Auth._clearMember();
        Session.user = null;
        Session.subUser = null;
        return false;
      }
      Auth._loginBlock = "";
      Auth._saveProfile(me);
      const same = Session.user && Session.user.id === me.id;
      Auth.applyUser(me, { skipEnter: !!same });
      return true;
    } catch (e) {
      if (e.status === 401 && allowRefresh) {
        const fresh = await Auth._refreshAccessToken();
        if (fresh) return Auth._applyToken(fresh, false);
        return false;
      }
      // Network or server blip: stay on the page that was already opened
      // from the saved login instead of sending them back to Sign in.
      if (Session.user && e.status !== 401) return true;
      console.warn("[auth] /api/me failed:", e.message);
      return false;
    }
  },

  applyUser(me, opts = {}) {
    console.log("applyUser called", me)
    Session.user = {
      id: me.id,
      code: me.code,
      name: me.name,
      email: me.email,
      roleId: me.roleId,
      roleName: me.roleName,
      permissions: me.permissions || [],
      clientId: me.clientId || null,
      clientName: me.clientName || null,
      initials: (me.name || "?").split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase(),
      color: ({ owner:"#1e2a5e", sales:"#b46b00", hod:"#6d28d9", designer:"#117a4d", accountant:"#1a5fb4", client:"#c9a86c" })[me.roleId] || "#1e2a5e",
      teamMember: !!me.teamMember,
      teamActive: me.teamActive !== false,
    };
    if (me.teamMember && me.clientId) {
      const member = {
        id: me.subUserId || me.id,
        name: me.name,
        email: me.email,
        permissions: me.portalPermissions || { view: true },
        active: me.teamActive !== false,
        _clientId: me.clientId,
      };
      Session.subUser = member;
      Auth._saveMember(member);
    } else {
      Session.subUser = null;
      Auth._clearMember();
    }
    Auth.hideLogin();
    if (opts.skipEnter) {
      AppState.updateUserChip?.();
      AppState.render?.();
    } else {
      AppState.enterApp(me.roleId);
    }
    // Re-hydrate live data now that we have a JWT (production requires auth on /api/bootstrap)
    if (window.hydrateLiveData) {
      window.hydrateLiveData().then?.(() => AppState.refresh());
    }
    // Load this user's personal to-dos from Supabase (best-effort)
    if (window.TodoList && TodoList.loadFromServer) {
      TodoList.loadFromServer().then(() => { if (AppState.view === "mytasks") AppState.refresh(); });
    }
    if (window.LiveNotifications) LiveNotifications.start();
  },

  // ---- Sign in ----
  async _resolveEmail(identifier) {
    const id = (identifier || "").trim();
    if (!id) throw new Error("Enter your company name or email.");
    if (id.includes("@")) return id;
    const base = window.__AURUM_API_BASE__ || window.location.origin;
    const res = await fetch(`${base}/api/auth/resolve-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.email) {
      throw new Error(data.message || "No client found with that company name.");
    }
    return data.email;
  },

  async signIn(identifier, password) {
    const btn = document.getElementById("loginBtn");
    const errEl = document.getElementById("loginError");
    errEl.textContent = "";
    btn.disabled = true; btn.textContent = "Signing in…";
    try {
      if (!(await Auth._waitForSupabase())) {
        throw new Error("Can't reach the server. Check your internet and try again.");
      }
      const email = await Auth._resolveEmail(identifier);
      const { data, error } = await Auth.supabase.auth.signInWithPassword({ email, password });
      if (error) {
        const friendly = /invalid login|invalid credentials/i.test(error.message || "")
          ? "Wrong company name, email, or password."
          : error.message;
        throw new Error(friendly || "Login failed");
      }
      Auth._clearMember();
      Session.subUser = null;
      const ok = await Auth._applyToken(data.session.access_token);
      if (!ok) {
        throw new Error(Auth._loginBlock === "disabled"
          ? "This login has been disabled. Contact your account owner."
          : "Could not load your profile.");
      }
    } catch (e) {
      errEl.textContent = e.message || "Login failed";
      btn.disabled = false; btn.textContent = "Sign in";
    }
  },

  async signOut(skipAsk) {
    if (!skipAsk && typeof Attendance !== "undefined" && Attendance.openLogoutAsk) {
      Attendance.openLogoutAsk();
      return;
    }
    // Before the JWT is cleared, so the server stops pushing to this phone.
    if (window.LiveNotifications) await LiveNotifications.stop();
    try { await Auth.supabase?.auth.signOut(); } catch {}
    Auth._clearStaff();
    Auth._clearMember();
    Session.user = null;
    Session.subUser = null;
    Auth.showLogin();
  },

  demoMode() {
    Session.user = null;
    Session.subUser = null;
    Auth.hideLogin();
    AppState.enterApp("owner");
  },

  // ---- Login screen UI ----
  showLogin() {
    let el = document.getElementById("loginOverlay");
    if (!el) {
      el = document.createElement("div");
      el.id = "loginOverlay";
      document.body.appendChild(el);
    }
    el.innerHTML = `
      <div class="login-card">
        <div class="login-brand">
          <div class="login-mark"><img src="assets/logo.png" alt="" /></div>
          <div class="login-brand-text">
            <div class="login-name">Blueice Gems</div>
            <div class="login-sub">Jewelry Design &amp; Manufacturing</div>
          </div>
        </div>
        <h1 class="login-title">Sign in</h1>
        <form id="loginForm" onsubmit="event.preventDefault(); Auth.signIn(document.getElementById('loginEmail').value.trim(), document.getElementById('loginPass').value);">
          <label class="login-label">Company name or email</label>
          <input id="loginEmail" type="text" autocomplete="username" placeholder="Lotus Jewels or you@company.com" required />
          <label class="login-label">Password</label>
          <div class="login-pass-wrap">
            <input id="loginPass" type="password" autocomplete="current-password" placeholder="••••••••" required />
            <button type="button" class="login-pass-toggle" aria-label="Show password" onclick="Auth.togglePassword('loginPass', this)">Show</button>
          </div>
          <div id="loginError" class="login-error"></div>
          <button id="loginBtn" type="submit" class="login-btn">Sign in</button>
        </form>
        <div class="login-hint" style="text-align:center;">
          <a href="javascript:void(0)" onclick="Auth.showMemberLogin()">Sign in as a team member</a>
        </div>
        <div class="login-hint">
          Clients sign in with their company name or email.
        </div>
      </div>`;
    el.style.display = "";
    document.getElementById("app").style.filter = "blur(2px)";
    setTimeout(() => document.getElementById("loginEmail")?.focus(), 50);
  },

  // ---- Team member sign-in (a client's own sub-user, created by their account owner) ----
  showMemberLogin() {
    let el = document.getElementById("loginOverlay");
    if (!el) {
      el = document.createElement("div");
      el.id = "loginOverlay";
      document.body.appendChild(el);
    }
    el.innerHTML = `
      <div class="login-card">
        <div class="login-brand">
          <div class="login-mark"><img src="assets/logo.png" alt="" /></div>
          <div class="login-brand-text">
            <div class="login-name">Blueice Gems</div>
            <div class="login-sub">Team Member Sign-in</div>
          </div>
        </div>
        <h1 class="login-title">Sign in</h1>
        <p class="login-lead">Use the email and password your account owner gave you.</p>
        <form id="memberLoginForm" onsubmit="event.preventDefault(); Auth.memberSignIn(document.getElementById('memberEmail').value.trim(), document.getElementById('memberPass').value);">
          <label class="login-label">Email</label>
          <input id="memberEmail" type="email" autocomplete="username" placeholder="you@company.com" required />
          <label class="login-label">Password</label>
          <div class="login-pass-wrap">
            <input id="memberPass" type="password" autocomplete="current-password" placeholder="••••••••" required />
            <button type="button" class="login-pass-toggle" aria-label="Show password" onclick="Auth.togglePassword('memberPass', this)">Show</button>
          </div>
          <div id="memberLoginError" class="login-error"></div>
          <button id="memberLoginBtn" type="submit" class="login-btn">Sign in</button>
        </form>
        <div class="login-hint" style="text-align:center;">
          <a href="javascript:void(0)" onclick="Auth.showLogin()">Back to owner / staff sign-in</a>
        </div>
      </div>`;
    el.style.display = "";
    document.getElementById("app").style.filter = "blur(2px)";
    setTimeout(() => document.getElementById("memberEmail")?.focus(), 50);
  },

  async _waitForSupabase() {
    try {
      await Auth._ensureClient();
    } catch (e) {
      console.warn("[auth] setup failed:", e.message);
    }
    return !!Auth.supabase;
  },

  // Demo mode can match a team member added in this session. A live sign-in
  // never compares the typed password with anything kept in this browser.
  _findLocalTeamMember(email, password) {
    if (window.__AURUM_LIVE__) return null;
    const want = String(email || "").trim().toLowerCase();
    const typed = String(password || "");
    const hits = [];
    const consider = (su, clientId) => {
      if (!su || !clientId) return;
      if (String(su.email || "").trim().toLowerCase() !== want) return;
      const stored = su.password == null ? "" : String(su.password);
      if (!stored) return;
      if (stored !== typed && stored.trim() !== typed.trim()) return;
      hits.push({ su, clientId, disabled: su.active === false });
    };
    (typeof DATA !== "undefined" ? (DATA.clients || []) : []).forEach(cl => {
      (cl.subUsers || []).forEach(su => consider(su, cl.id));
    });
    return hits.find(h => !h.disabled) || hits[0] || null;
  },

  async memberSignIn(email, password) {
    const fail = (msg) => {
      const el = document.getElementById("memberLoginError");
      const b = document.getElementById("memberLoginBtn");
      if (el) el.textContent = msg;
      if (b) { b.disabled = false; b.textContent = "Sign in"; }
    };
    const errEl = document.getElementById("memberLoginError");
    const btn = document.getElementById("memberLoginBtn");
    if (errEl) errEl.textContent = "";
    email = String(email || "").trim();
    password = String(password || "");
    if (!email || !password) return;
    if (btn) { btn.disabled = true; btn.textContent = "Signing in…"; }

    try {
      if (window.__AURUM_LIVE__) {
        const ready = await Auth._waitForSupabase();
        if (ready) {
          const { data, error } = await Auth.supabase.auth.signInWithPassword({
            email: email.toLowerCase(),
            password,
          });
          if (!error && data?.session?.access_token) {
            Auth._clearMember();
            Session.subUser = null;
            const ok = await Auth._applyToken(data.session.access_token);
            if (Auth._loginBlock === "disabled") {
              fail("This login has been disabled. Contact your account owner.");
              return;
            }
            if (!ok) {
              fail("Could not load your profile.");
              return;
            }
            if (!Session.subUser) {
              try { await Auth.supabase.auth.signOut(); } catch (e) {}
              Auth._clearStaff();
              Session.user = null;
              Auth.showMemberLogin();
              fail("This email is not a team member login. Use the main sign-in page.");
              return;
            }
            const first = String(Session.subUser.name || "").split(" ")[0];
            if (typeof showToast === "function") showToast(`✓ Welcome, ${first}`);
            return;
          }
          if (error && !/invalid login|invalid credentials/i.test(error.message || "")) {
            fail(error.message || "Login failed");
            return;
          }
          fail("Invalid email or password. If this person was just added, sign in as the account owner and choose Set password on their row, then try again.");
          return;
        }
        fail("Sign-in is not ready. Reload the page and try again.");
        return;
      }

      const hit = Auth._findLocalTeamMember(email, password);
      if (!hit) {
        fail(window.__AURUM_LIVE__
          ? "Invalid email or password. If this person was just added, sign in as the account owner and choose Set password on their row, then try again."
          : "Invalid email or password.");
        return;
      }
      if (hit.disabled) {
        fail("This login has been disabled. Contact your account owner.");
        return;
      }
      const member = {
        id: hit.su.id,
        name: hit.su.name,
        email: hit.su.email,
        permissions: hit.su.permissions || {},
        active: true,
        _clientId: hit.clientId,
      };
      Auth._saveMember(member);
      Auth._clearStaff();
      try { localStorage.removeItem("aurum-auth"); } catch (e) {}
      Session.subUser = member;
      Session.user = null;
      Auth.hideLogin();
      AppState.enterApp("client");
      if (window.hydrateLiveData) {
        Promise.resolve(window.hydrateLiveData()).then(() => AppState.refresh?.());
      }
      if (typeof showToast === "function") showToast(`✓ Welcome, ${String(hit.su.name || "").split(" ")[0]}`);
    } catch (e) {
      fail(e.message || "Login failed");
    }
  },

  togglePassword(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input || !btn) return;
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.textContent = show ? "Hide" : "Show";
    btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
  },

  hideLogin() {
    const el = document.getElementById("loginOverlay");
    if (el) el.style.display = "none";
    const app = document.getElementById("app");
    if (app) app.style.filter = "";
  },
};

if (typeof window !== "undefined") window.Auth = Auth;  