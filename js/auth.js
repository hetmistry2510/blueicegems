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

  // ---- Boot: decide login vs app ----
  async boot() {
    // Demo-only mode (no backend): skip auth entirely.
    if (!window.__AURUM_LIVE__) {
      AppState.enterApp("owner");
      return;
    }

    try {
      Auth.config = await fetch(`${window.__AURUM_API_BASE__}/api/public-config`).then(r => r.json());
    } catch (e) {
      // Backend unreachable → fall back to demo so the prototype still works.
      console.warn("[auth] public-config failed, demo mode:", e.message);
      AppState.enterApp("owner");
      return;
    }

    await Auth._loadSupabaseSdk();
    Auth.supabase = window.supabase.createClient(Auth.config.supabaseUrl, Auth.config.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: "aurum-auth" },
    });

    // Keep api.js in sync whenever Supabase silently refreshes the JWT in the
    // background (autoRefreshToken above). Without this, sessionStorage keeps
    // the original token forever, and requests start failing with 401 once
    // that original token expires - even though Supabase's own session is fine.
    Auth.supabase.auth.onAuthStateChange((event, session) => {
      if (event === "TOKEN_REFRESHED" || event === "SIGNED_IN" || event === "INITIAL_SESSION") {
        if (session?.access_token) API.setToken(session.access_token);
      }
      if (event === "SIGNED_OUT") {
        API.setToken(null);
      }
    });

    // Existing session?
    const { data } = await Auth.supabase.auth.getSession();
    if (data?.session?.access_token) {
      const ok = await Auth._applyToken(data.session.access_token);
      if (ok) return; // entered app
    }

    Auth.showLogin();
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
  async _applyToken(token) {
    API.setToken(token);
    try {
      const me = await API.me();
      Auth.applyUser(me);
      return true;
    } catch (e) {
      console.warn("[auth] /api/me failed:", e.message);
      API.setToken(null);
      return false;
    }
  },

  applyUser(me) {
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
    };
    const today = new Date().toISOString().slice(0,10);

if (!DATA.attendance) DATA.attendance = [];

const alreadyMarked = DATA.attendance.find(a =>
  a.userId === me.id &&
  a.date === today
);

if (!alreadyMarked) {
  DATA.attendance.push({
    userId: me.id,
    userName: me.name,
    role: me.roleId,
    date: today,
    inTime: new Date().toLocaleTimeString(),
    outTime: null,
    workedHours: 0,
    status: "Present"
  });

  console.log("Attendance Added", DATA.attendance);
}
    Auth.hideLogin();
    AppState.enterApp(me.roleId);
    // Re-hydrate live data now that we have a JWT (production requires auth on /api/bootstrap)
    if (window.hydrateLiveData) {
      window.hydrateLiveData().then?.(() => AppState.refresh());
    }
    // Load this user's personal to-dos from Supabase (best-effort)
    if (window.TodoList && TodoList.loadFromServer) {
      TodoList.loadFromServer().then(() => { if (AppState.view === "mytasks") AppState.refresh(); });
    }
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
      const email = await Auth._resolveEmail(identifier);
      const { data, error } = await Auth.supabase.auth.signInWithPassword({ email, password });
      if (error) {
        const friendly = /invalid login|invalid credentials/i.test(error.message || "")
          ? "Wrong company name, email, or password."
          : error.message;
        throw new Error(friendly || "Login failed");
      }
      const ok = await Auth._applyToken(data.session.access_token);
      if (!ok) throw new Error("Could not load your profile.");
    } catch (e) {
      errEl.textContent = e.message || "Login failed";
      btn.disabled = false; btn.textContent = "Sign in";
    }
  },

  async signOut() {
    try { await Auth.supabase?.auth.signOut(); } catch {}
    API.setToken(null);
    const today = new Date().toISOString().slice(0,10);

const record = DATA.attendance.find(a =>
  a.userId === Session.user?.id &&
  a.date === today
);

if (record) {

  record.outTime = new Date().toLocaleTimeString();

  const start = new Date(`${today} ${record.inTime}`);
  const end = new Date(`${today} ${record.outTime}`);

  record.workedHours =
    ((end - start) / 3600000).toFixed(2);

}
    Session.user = null;
    Session.subUser = null;
    Auth.showLogin();
  },

  demoMode() {
    const today = new Date().toISOString().slice(0,10);

const record = DATA.attendance.find(a =>
  a.userId === Session.user?.id &&
  a.date === today
);

if(record){
  record.outTime = new Date().toLocaleTimeString();

  const start = new Date(`${today} ${record.inTime}`);
  const end = new Date(`${today} ${record.outTime}`);

  record.workedHours =
    ((end - start) / 3600000).toFixed(2);
}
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
          <div class="login-mark">A</div>
          <div>
            <div class="login-name">Aurum ERP</div>
            <div class="login-sub">Jewelry Design &amp; Manufacturing</div>
          </div>
        </div>
        <h1 class="login-title">Sign in</h1>
        <form id="loginForm" onsubmit="event.preventDefault(); Auth.signIn(document.getElementById('loginEmail').value.trim(), document.getElementById('loginPass').value);">
          <label class="login-label">Company name or email</label>
          <input id="loginEmail" type="text" autocomplete="username" placeholder="Lotus Jewels or you@company.com" required />
          <label class="login-label">Password</label>
          <input id="loginPass" type="password" autocomplete="current-password" placeholder="••••••••" required />
          <div id="loginError" class="login-error"></div>
          <button id="loginBtn" type="submit" class="login-btn">Sign in</button>
        </form>
        <div class="login-hint" style="margin-top:10px;text-align:center;">
          <a href="javascript:void(0)" onclick="Auth.showMemberLogin()">👥 Sign in as a team member instead</a>
        </div>
        <div class="login-hint">
          Clients sign in with their company name or email.
        </div>
      </div>`;
    el.style.display = "grid";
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
          <div class="login-mark">A</div>
          <div>
            <div class="login-name">Aurum ERP</div>
            <div class="login-sub">Team Member Sign-in</div>
          </div>
        </div>
        <h1 class="login-title">Sign in</h1>
        <div style="font-size:12px;color:var(--color-text-muted);margin:-4px 0 10px;">Use the email &amp; password your account owner gave you.</div>
        <form id="memberLoginForm" onsubmit="event.preventDefault(); Auth.memberSignIn(document.getElementById('memberEmail').value.trim(), document.getElementById('memberPass').value);">
          <label class="login-label">Email</label>
          <input id="memberEmail" type="email" autocomplete="username" placeholder="you@company.com" required />
          <label class="login-label">Password</label>
          <input id="memberPass" type="password" autocomplete="current-password" placeholder="••••••••" required />
          <div id="memberLoginError" class="login-error"></div>
          <button id="memberLoginBtn" type="submit" class="login-btn">Sign in</button>
        </form>
        <div class="login-hint" style="margin-top:10px;text-align:center;">
          <a href="javascript:void(0)" onclick="Auth.showLogin()">← Back to owner / staff sign-in</a>
        </div>
      </div>`;
    el.style.display = "grid";
    document.getElementById("app").style.filter = "blur(2px)";
    setTimeout(() => document.getElementById("memberEmail")?.focus(), 50);
  },

  memberSignIn(email, password) {
    const errEl = document.getElementById("memberLoginError");
    const btn = document.getElementById("memberLoginBtn");
    if (errEl) errEl.textContent = "";
    if (!email || !password) return;

    let found = null, parent = null;
    for (const cl of (DATA.clients || [])) {
      const su = (cl.subUsers || []).find(s =>
        (s.email || "").toLowerCase() === email.toLowerCase() && s.password === password);
      if (su) { found = su; parent = cl; break; }
    }

    if (!found) {
      if (errEl) errEl.textContent = "Invalid email or password.";
      return;
    }
    if (found.active === false) {
      if (errEl) errEl.textContent = "This login has been disabled. Contact your account owner.";
      return;
    }

    if (btn) { btn.disabled = true; btn.textContent = "Signing in…"; }
    Session.subUser = { ...found, _clientId: parent.id };
    Session.user = null;
    Auth.hideLogin();
    AppState.enterApp("client");
    showToast(`✓ Welcome, ${found.name.split(" ")[0]}`);
  },

  hideLogin() {
    const el = document.getElementById("loginOverlay");
    if (el) el.style.display = "none";
    const app = document.getElementById("app");
    if (app) app.style.filter = "";
  },
};

if (typeof window !== "undefined") window.Auth = Auth;  