/* ===========================================
   Attendance
   The owner and the head of design check employees in and out.
   Sales, design, production, and accounts do not check themselves in.
   A client still sees the studio team. A client team member checks in their own day.
   Punches stay on this device and sync when the server has the tables.
   =========================================== */

const ATT_KEY = "aurum_attendance_v1";
const ATT_LEAVE_KEY = "aurum_leave_requests_v1";
const ATT_LEAVE_GONE_KEY = "aurum_leave_removed_v1";
const ATT_SHIFT_MS = 9 * 60 * 60 * 1000;
function attRole() {
  return (typeof AppState !== "undefined" && AppState.role ? AppState.role : "").toLowerCase();
}

const HOLIDAY_SEED = [
  { id: "hol-diwali-2026", name: "Diwali", subtitle: "Diwali", date: "2026-11-09", icon: "🪔", fixed: true },
  { id: "hol-vikram-2026", name: "Vikram Samvat New Year", subtitle: "Vikram Samvat New Year Day", date: "2026-11-10", icon: "✨", fixed: true },
  { id: "hol-bhai-2026", name: "Bhai Bij", subtitle: "Bhai Bij", date: "2026-11-11", icon: "🤝", fixed: true },
  { id: "hol-xmas-2026", name: "Christmas", subtitle: "Christmas Day", date: "2026-12-25", icon: "🎄", fixed: true },
  { id: "hol-gandhi-2026", name: "Gandhi Jayanti", subtitle: "Mahatma Gandhi Birthday", date: "2026-10-02", icon: "👓", fixed: true },
  { id: "hol-janmashtami-2026", name: "Janmashtami", subtitle: "Janmashtami (Shravan Vad 8)", date: "2026-09-04", icon: "🦚", fixed: true },
  { id: "hol-raksha-2026", name: "Raksha Bandhan", subtitle: "Raksha Bandhan", date: "2026-08-28", icon: "🎀", fixed: true },
  { id: "hol-indep-2026", name: "Independence Day", subtitle: "Independence Day", date: "2026-08-15", icon: "🇮🇳", fixed: true },
  { id: "hol-holi-2026", name: "Holi - Dhulati", subtitle: "Hol 2nd Day (Dhulati)", date: "2026-03-04", icon: "🎨", fixed: true },
  { id: "hol-republic-2026", name: "Republic Day", subtitle: "Republic Day", date: "2026-01-26", icon: "🏛️", fixed: true },
];

function attEsc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function attToast(message) {
  if (typeof showToast === "function") showToast(message);
}

const Attendance = {
  store: null,
  sheet: "",
  leaveTab: "submitted",
  floorFilter: "all",
  holidayShow: "upcoming",
  histPage: 1,
  histSize: 5,
  histMonth: "",
  histPerson: "",
  _tick: null,
  _warned: false,
  _offline: false,

  render() {
    this.ensure();
    if (attRole() === "owner" || attRole() === "hod") this.sheet = this.sheet === "leave" || this.sheet === "holidays" || this.sheet === "history" ? this.sheet : "today";
    this.closeForgottenDays();
    this.paint();
    const checkin = document.getElementById("attCheckin");
    if (checkin) checkin.scrollIntoView({ block: "start" });
    this.pull();
  },

  // A shift left open after midnight is closed at 11:59pm so the next day can be marked.
  // Signing out of the app does not check an employee out. A team member can still check out.
  closeForgottenDays() {
    const manage = this.managesFloor();
    const ownId = this.punchesSelf() && typeof Session !== "undefined" && Session.user ? Session.user.id : null;
    if (!manage && !ownId) return;
    const today = this.today();
    const closed = [];
    for (const byDate of Object.values(this.store.days || {})) {
      for (const day of Object.values(byDate)) {
        if (!day?.checkIn || day.checkOut || !day.date || day.date >= today) continue;
        const own = ownId && day.userId === ownId;
        if (manage && (day.role === "owner" || day.role === "client")) continue;
        if (!manage && !own) continue;
        const stamp = new Date(day.date + "T23:59:00").toISOString();
        if (day.lunchIn && !day.lunchOut) day.lunchOut = stamp;
        day.checkOut = stamp;
        day.updatedAt = new Date().toISOString();
        this.mirror(day);
        closed.push(day);
      }
    }
    if (closed.length) this.saveLocal();
    for (const day of closed) this.pushDay(day);
  },

  ensure() {
    if (this.store) return;
    let parsed = null;
    try { parsed = JSON.parse(localStorage.getItem(ATT_KEY) || "null"); } catch (e) { parsed = null; }
    if (!parsed || typeof parsed !== "object") parsed = {};
    if (!parsed.days || typeof parsed.days !== "object") parsed.days = {};
    if (!Array.isArray(parsed.leaves)) parsed.leaves = [];
    if (!Array.isArray(parsed.holidays) || !parsed.holidays.length) {
      parsed.holidays = HOLIDAY_SEED.map((h) => ({ ...h }));
    }
    this.store = parsed;
  },

  saveLocal() {
    try { localStorage.setItem(ATT_KEY, JSON.stringify(this.store)); } catch (e) { /* private mode */ }
    this.saveLeaveBook();
  },

  // Leave requests live in their own list so a server refresh cannot drop them.
  readLeaveBook() {
    try {
      const parsed = JSON.parse(localStorage.getItem(ATT_LEAVE_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  },

  goneIds() {
    try {
      const parsed = JSON.parse(localStorage.getItem(ATT_LEAVE_GONE_KEY) || "[]");
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch (e) {
      return new Set();
    }
  },

  rememberGone(id) {
    if (!id) return;
    const ids = this.goneIds();
    ids.add(id);
    try { localStorage.setItem(ATT_LEAVE_GONE_KEY, JSON.stringify([...ids])); } catch (e) { /* private mode */ }
  },

  saveLeaveBook() {
    const gone = this.goneIds();
    const byId = new Map();
    const keep = (leave) => {
      if (!leave || !leave.id || gone.has(leave.id) || leave.status === "cancelled") return;
      const current = byId.get(leave.id);
      if (!current || (leave.updatedAt && (!current.updatedAt || leave.updatedAt >= current.updatedAt))) {
        byId.set(leave.id, leave);
      }
    };
    for (const leave of this.readLeaveBook()) keep(leave);
    for (const leave of this.store?.leaves || []) keep(leave);
    try { localStorage.setItem(ATT_LEAVE_KEY, JSON.stringify([...byId.values()])); } catch (e) { /* private mode */ }
  },

  unionLeaveBook() {
    if (!this.store) return;
    const gone = this.goneIds();
    const incoming = this.readLeaveBook();
    try {
      const disk = JSON.parse(localStorage.getItem(ATT_KEY) || "null");
      if (disk && Array.isArray(disk.leaves)) incoming.push(...disk.leaves);
    } catch (e) { /* ignore a bad saved copy */ }
    const byId = new Map();
    for (const leave of this.store.leaves || []) {
      if (leave && leave.id && !gone.has(leave.id) && leave.status !== "cancelled") byId.set(leave.id, leave);
    }
    for (const leave of incoming) {
      if (!leave || !leave.id || gone.has(leave.id) || leave.status === "cancelled") continue;
      const current = byId.get(leave.id);
      if (!current || (leave.updatedAt && (!current.updatedAt || leave.updatedAt > current.updatedAt))) {
        byId.set(leave.id, leave);
      }
    }
    this.store.leaves = [...byId.values()];
  },

  isUuid(id) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ""));
  },

  isPreview() {
    return typeof Session !== "undefined" && Session.isPreviewing && Session.isPreviewing();
  },

  isSelfView() {
    return false;
  },

  // The owner and the head of design mark every employee, including the head of design.
  managesFloor() {
    if (this.isClientWatch()) return false;
    const role = attRole();
    return role === "owner" || role === "hod";
  },

  // A client's team member still checks in their own day. The client account does not.
  punchesSelf() {
    if (this.isPreview() || !this.isClientWatch()) return false;
    if (typeof Session === "undefined") return false;
    if (Session.isSubUser && Session.isSubUser()) return true;
    return !!(Session.user && Session.user.teamMember);
  },

  // Clients watch the team. They never check in and never appear on the floor.
  isClientWatch() {
    const role = (typeof AppState !== "undefined" && AppState.role ? AppState.role : "").toLowerCase();
    return role === "client";
  },

  shownName(userId, fallback) {
    if (this.isClientWatch()) {
      if (typeof userLabel === "function") {
        const labeled = userLabel(userId);
        if (labeled && labeled !== "-") return labeled;
      }
      return "Staff";
    }
    return fallback || "Staff";
  },

  actor() {
    if (typeof Session === "undefined") return null;
    if (Session.user) return Session.user;
    if (Session.subUser?.id) {
      return {
        id: Session.subUser.id,
        roleId: "client",
        name: Session.subUser.name,
        email: Session.subUser.email || "",
      };
    }
    return null;
  },

  self() {
    const role = (typeof AppState !== "undefined" && AppState.role ? AppState.role : "owner").toLowerCase();
    if (this.isPreview()) {
      const name = Session.display ? Session.display().name : role;
      return { id: "preview-" + role, name, role, email: "" };
    }
    if (typeof Session !== "undefined" && Session.subUser?.id && !Session.user) {
      return {
        id: Session.subUser.id,
        name: Session.subUser.name,
        role: "client",
        email: Session.subUser.email || "",
      };
    }
    const teamMember = typeof Session !== "undefined" && (
      (Session.isSubUser && Session.isSubUser()) || (Session.user && Session.user.teamMember)
    );
    if (typeof Session !== "undefined" && Session.user && (Session.user.roleId !== "client" || teamMember)) {
      return {
        id: Session.user.id,
        name: Session.user.name,
        role: String(Session.user.roleId || role).toLowerCase(),
        email: Session.user.email || "",
      };
    }
    const users = typeof DATA !== "undefined" ? (DATA.users || []) : [];
    const found = users.find((u) => String(u.role || u.roleId || "").toLowerCase() === role);
    if (found) return { id: found.id, name: found.name, role, email: found.email || "" };
    return { id: "demo-" + role, name: role.charAt(0).toUpperCase() + role.slice(1), role, email: "" };
  },

  roster() {
    this.ensure();
    const map = new Map();
    const add = (person) => {
      if (!person || !person.id) return;
      const role = String(person.role || "").toLowerCase();
      const preview = String(person.id).startsWith("preview-") || String(person.id).startsWith("demo-");
      if (role === "client") return;
      if (preview) return;
      if (role === "owner") return;
      if (!role && !preview) return;
      if (!map.has(person.id)) {
        map.set(person.id, {
          id: person.id,
          name: person.name || "Staff",
          role: role || "staff",
          email: person.email || "",
          departmentId: person.departmentId || "",
        });
      } else if (person.departmentId && !map.get(person.id).departmentId) {
        map.get(person.id).departmentId = person.departmentId;
      }
      if (person.name && map.get(person.id).name === "Staff") map.get(person.id).name = person.name;
    };
    // Only people who are on the team list. Old check-in rows must not
    // put a removed employee back on Today, History, or Hours.
    for (const user of (typeof DATA !== "undefined" ? DATA.users : []) || []) {
      if (user.active === false) continue;
      add({
        id: user.id,
        name: user.name,
        role: user.role || user.roleId,
        email: user.email || "",
        departmentId: user.departmentId || "",
      });
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  },

  today() {
    return this.dateKey(new Date());
  },

  dateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  },

  monthKey() {
    if (!this.histMonth) this.histMonth = this.today().slice(0, 7);
    return this.histMonth;
  },

  monthLabel(key) {
    const [year, month] = String(key || this.monthKey()).split("-").map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  },

  dayBy(userId, date) {
    return this.store.days?.[userId]?.[date] || null;
  },

  todayRecord(person, create) {
    this.ensure();
    const date = this.today();
    if (!this.store.days[person.id]) {
      if (!create) return null;
      this.store.days[person.id] = {};
    }
    if (!this.store.days[person.id][date]) {
      if (!create) return null;
      this.store.days[person.id][date] = {
        userId: person.id,
        userName: person.name,
        role: person.role,
        date,
        checkIn: null,
        lunchIn: null,
        lunchOut: null,
        checkOut: null,
        location: "",
        updatedAt: new Date().toISOString(),
      };
    }
    const row = this.store.days[person.id][date];
    row.userName = person.name;
    row.role = person.role;
    return row;
  },

  workMs(day, now) {
    if (!day || !day.checkIn) return 0;
    const start = new Date(day.checkIn).getTime();
    const end = day.checkOut ? new Date(day.checkOut).getTime() : now;
    if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
    return Math.max(0, end - start - this.breakMs(day, now));
  },

  breakMs(day, now) {
    if (!day || !day.lunchIn) return 0;
    const start = new Date(day.lunchIn).getTime();
    const end = day.lunchOut
      ? new Date(day.lunchOut).getTime()
      : (day.checkOut ? new Date(day.checkOut).getTime() : now);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
    return Math.max(0, end - start);
  },

  extraMs(day, now) {
    if (!day || !day.checkIn) return 0;
    return Math.max(0, this.workMs(day, now) - ATT_SHIFT_MS);
  },

  fmtDur(ms, withSeconds) {
    const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = String(m).padStart(2, "0");
    if (withSeconds) return `${h}h ${mm}m ${String(s).padStart(2, "0")}s`;
    return `${h}h ${mm}m`;
  },

  fmtClock(iso) {
    if (!iso) return "—";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  },

  fmtPretty(date) {
    const value = new Date(date + "T00:00:00");
    if (Number.isNaN(value.getTime())) return date || "";
    return value.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  },

  fmtWeekday(date) {
    const value = new Date(date + "T00:00:00");
    if (Number.isNaN(value.getTime())) return "";
    return value.toLocaleDateString("en-US", { weekday: "long" });
  },

  dayCount(start, end) {
    const a = new Date(start + "T00:00:00").getTime();
    const b = new Date(end + "T00:00:00").getTime();
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
    return Math.round((b - a) / 86400000) + 1;
  },

  holidayOn(date) {
    return (this.store.holidays || []).find((holiday) => holiday.date === date) || null;
  },

  statusOf(day, date) {
    if (day?.checkOut) return { key: "out", label: "Checked Out" };
    if (day?.lunchIn && !day?.lunchOut) return { key: "lunch", label: "On Lunch" };
    if (day?.checkIn) return { key: "in", label: "Checked In" };
    if (this.holidayOn(date || this.today())) return { key: "hol", label: "Holiday" };
    return { key: "off", label: "Not in yet" };
  },

  remember(day) {
    day.updatedAt = new Date().toISOString();
    this.saveLocal();
    this.mirror(day);
    this.pushDay(day);
  },

  mirror(day) {
    if (typeof DATA === "undefined") return;
    if (!DATA.attendance) DATA.attendance = [];
    const payload = {
      userId: day.userId,
      userName: day.userName,
      role: day.role,
      date: day.date,
      inTime: this.fmtClock(day.checkIn),
      outTime: day.checkOut ? this.fmtClock(day.checkOut) : null,
      workedHours: Number((this.workMs(day, Date.now()) / 3600000).toFixed(2)),
      status: "Present",
      location: day.location || "",
    };
    const row = DATA.attendance.find((item) => item.userId === day.userId && item.date === day.date);
    if (row) Object.assign(row, payload);
    else DATA.attendance.push(payload);
  },

  locate() {
    return new Promise((resolve) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        resolve("");
        return;
      }
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        resolve(value);
      };
      const timer = setTimeout(() => finish(""), 8000);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          clearTimeout(timer);
          finish(`GPS: ${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`);
        },
        () => {
          clearTimeout(timer);
          finish("");
        },
        { enableHighAccuracy: true, timeout: 7000, maximumAge: 120000 }
      );
    });
  },

  // Owner and head of design mark one employee. Nobody checks in their own day.
  mark(userId, kind) {
    if (!this.managesFloor()) return;
    const person = this.roster().find((item) => item.id === userId);
    if (!person || person.role === "owner" || person.role === "client") return;
    const day = this.todayRecord(person, kind === "checkIn");
    if (!day) return;
    const now = new Date().toISOString();
    if (kind === "checkIn") {
      if (day.checkIn) return;
      day.checkIn = now;
      if (!day.location) day.location = attRole() === "hod" ? "Marked by head of design" : "Marked by owner";
    } else if (kind === "lunchIn") {
      if (!day.checkIn || day.lunchIn || day.checkOut) return;
      day.lunchIn = now;
    } else if (kind === "lunchOut") {
      if (!day.lunchIn || day.lunchOut || day.checkOut) return;
      day.lunchOut = now;
    } else if (kind === "checkOut") {
      if (!day.checkIn || day.checkOut) return;
      if (day.lunchIn && !day.lunchOut) day.lunchOut = now;
      day.checkOut = now;
    } else {
      return;
    }
    this.remember(day);
    this.paint();
    const note = { checkIn: "Checked in", lunchIn: "Lunch started", lunchOut: "Back from lunch", checkOut: "Checked out" }[kind];
    attToast(note);
  },

  async checkIn() {
    if (!this.punchesSelf()) return;
    this.ensure();
    const person = this.self();
    const day = this.todayRecord(person, true);
    if (day.checkIn) return;
    day.checkIn = new Date().toISOString();
    day.location = "Finding location…";
    this.remember(day);
    this.paint();
    attToast("Checked in");
    const location = await this.locate();
    const fresh = this.dayBy(person.id, day.date);
    if (!fresh || fresh.checkIn !== day.checkIn) return;
    fresh.location = location || "Not shared";
    this.remember(fresh);
    if (document.getElementById("attRoot")) this.paint();
  },

  lunchIn() {
    if (!this.punchesSelf()) return;
    const day = this.todayRecord(this.self(), false);
    if (!day || !day.checkIn || day.lunchIn || day.checkOut) return;
    day.lunchIn = new Date().toISOString();
    this.remember(day);
    this.paint();
    attToast("Lunch started");
  },

  lunchOut() {
    if (!this.punchesSelf()) return;
    const day = this.todayRecord(this.self(), false);
    if (!day || !day.lunchIn || day.lunchOut || day.checkOut) return;
    day.lunchOut = new Date().toISOString();
    this.remember(day);
    this.paint();
    attToast("Back from lunch");
  },

  checkOut() {
    if (!this.punchesSelf()) return;
    const day = this.todayRecord(this.self(), false);
    if (!day || !day.checkIn || day.checkOut) return;
    if (day.lunchIn && !day.lunchOut) {
      attToast("End lunch before checking out");
      return;
    }
    day.checkOut = new Date().toISOString();
    if (day.location === "Finding location…") day.location = "";
    this.remember(day);
    this.paint();
    attToast("Checked out");
  },

  // Every logout asks once. A person who is still checked in can leave from the same popup.
  shouldAskCheckout() {
    if (!this.punchesSelf()) return false;
    const live = typeof Session !== "undefined" ? Session.user : null;
    const id = (live && live.id) || this.self().id;
    const day = this.dayBy(id, this.today());
    return !!(day && day.checkIn && !day.checkOut);
  },

  openLogoutAsk() {
    const body = document.getElementById("popupBody");
    const backdrop = document.getElementById("popupBackdrop");
    if (!body || !backdrop) {
      if (window.Auth && Auth.signOut) Auth.signOut(true);
      return;
    }
    const stillIn = this.shouldAskCheckout();
    const day = stillIn ? this.dayBy(this.self().id, this.today()) : null;
    const onLunch = !!(day && day.lunchIn && !day.lunchOut);
    const sub = stillIn
      ? (onLunch
        ? "You are still at lunch. End lunch and check out so the owner sees that you have left."
        : "You are still checked in. Check out so the owner sees that you have left.")
      : "You will need to sign in again to continue.";
    body.innerHTML = `
      <div class="att-form">
        <div class="att-form-title">Do you really want to log out?</div>
        <div class="att-form-sub">${sub}</div>
        <div class="att-form-actions">
          <button type="button" class="btn" onclick="closeModal()">Stay signed in</button>
          <button type="button" class="btn ${stillIn ? "" : "btn-danger"}" onclick="Attendance.logoutAnyway()">${stillIn ? "Sign out anyway" : "Log out"}</button>
          ${stillIn ? `<button type="button" class="btn btn-danger" onclick="Attendance.checkoutAndLogout()">Check out and sign out</button>` : ""}
        </div>
      </div>`;
    backdrop.hidden = false;
  },

  logoutAnyway() {
    if (typeof closeModal === "function") closeModal();
    if (window.Auth && Auth.signOut) Auth.signOut(true);
  },

  async checkoutAndLogout() {
    this.ensure();
    const day = this.dayBy(this.self().id, this.today());
    if (day && day.checkIn && !day.checkOut) {
      const now = new Date().toISOString();
      if (day.lunchIn && !day.lunchOut) day.lunchOut = now;
      day.checkOut = now;
      if (day.location === "Finding location…") day.location = "";
      day.updatedAt = now;
      this.saveLocal();
      this.mirror(day);
      try { await this.pushDay(day, true); } catch (e) {}
    }
    if (typeof closeModal === "function") closeModal();
    if (window.Auth && Auth.signOut) await Auth.signOut(true);
  },

  async sealOpenDay() {
    this.ensure();
    const live = typeof Session !== "undefined" ? Session.user : null;
    const person = live && live.roleId !== "client"
      ? { id: live.id, name: live.name, role: String(live.roleId || "").toLowerCase() }
      : this.self();
    const day = this.dayBy(person.id, this.today());
    if (!day || !day.checkIn || day.checkOut) return;
    const now = new Date().toISOString();
    if (day.lunchIn && !day.lunchOut) day.lunchOut = now;
    day.checkOut = now;
    if (day.location === "Finding location…") day.location = "";
    day.updatedAt = now;
    this.saveLocal();
    this.mirror(day);
    await this.pushDay(day, true);
  },

  async pushDay(day, force) {
    const live = this.actor();
    if (!live || !day || !this.isUuid(day.userId)) return;
    const own = this.punchesSelf() && day.userId === live.id;
    if (!own && live.roleId === "client") return;
    if (!own && !force && !this.managesFloor()) return;
    if (!own && (day.role === "owner" || day.role === "client")) return;
    if (typeof API === "undefined" || !API.attendance) return;
    try {
      await API.attendance.saveDay({
        userId: day.userId,
        userName: day.userName,
        role: day.role,
        date: day.date,
        checkIn: day.checkIn,
        lunchIn: day.lunchIn,
        lunchOut: day.lunchOut,
        checkOut: day.checkOut,
        location: day.location === "Finding location…" ? "" : (day.location || ""),
      });
      this._offline = false;
    } catch (e) {
      this._offline = true;
      this._warnLocal();
    }
  },

  async flushLocalDays() {
    if (this.punchesSelf()) {
      const live = this.actor();
      const mine = (live && this.store.days && this.store.days[live.id]) || {};
      for (const day of Object.values(mine)) {
        if (day && day.checkIn && day.userId === live.id) await this.pushDay(day, true);
      }
      return;
    }
    if (!this.managesFloor()) return;
    const days = this.store?.days || {};
    for (const byDate of Object.values(days)) {
      for (const day of Object.values(byDate)) {
        if (day && day.checkIn && this.isUuid(day.userId) && day.role !== "owner" && day.role !== "client") {
          await this.pushDay(day, true);
        }
      }
    }
  },

  _warnLocal() {
    if (this._warned) return;
    this._warned = true;
    attToast("Saved on this device");
  },

  openLeaveCount() {
    this.ensure();
    return this.store.leaves.filter((leave) => leave.status === "submitted" || leave.status === "pending").length;
  },

  leavesInScope() {
    const rows = this.store.leaves || [];
    const scoped = this.isSelfView()
      ? rows.filter((leave) => leave.userId === this.self().id)
      : rows.filter((leave) => this.roster().some((person) => person.id === leave.userId));
    return scoped.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  },

  setLeaveTab(tab) {
    this.leaveTab = tab;
    this.paint();
  },

  sheetOptions(selfView, clientView) {
    if (selfView) {
      return [
        ["history", "My log"],
        ["leave", "Leave"],
        ["holidays", "Holidays"],
      ];
    }
    const options = [
      ["today", "Today"],
      ["holidays", "Holidays"],
      ["history", "History"],
    ];
    if (!clientView) options.splice(1, 0, ["leave", "Leave"]);
    return options;
  },

  activeSheet(selfView, clientView) {
    const options = this.sheetOptions(selfView, clientView);
    if (!options.some(([id]) => id === this.sheet)) {
      this.sheet = selfView ? "history" : "today";
    }
    return this.sheet;
  },

  setSheet(id) {
    this.sheet = id;
    this.paint();
  },

  setFloor(key) {
    this.floorFilter = key || "all";
    this.paint();
  },

  setHolidayShow(key) {
    this.holidayShow = key || "upcoming";
    this.paint();
  },

  setMonth(key) {
    if (!/^\d{4}-\d{2}$/.test(String(key || ""))) return;
    this.histMonth = key;
    this.histPage = 1;
    this.paint();
  },

  setHistPerson(id) {
    this.histPerson = id || "";
    this.histPage = 1;
    this.paint();
  },

  monthChoices() {
    const keys = new Set([this.monthKey(), this.today().slice(0, 7)]);
    const now = new Date();
    for (let i = -14; i <= 2; i += 1) {
      keys.add(this.dateKey(new Date(now.getFullYear(), now.getMonth() + i, 1)).slice(0, 7));
    }
    for (const byDate of Object.values(this.store?.days || {})) {
      for (const day of Object.values(byDate || {})) {
        if (day?.date) keys.add(String(day.date).slice(0, 7));
      }
    }
    return [...keys].filter((key) => /^\d{4}-\d{2}$/.test(key)).sort().reverse();
  },

  htmlFilter(label, value, handler, options) {
    const opts = options.map(([id, text]) => (
      `<option value="${attEsc(id)}" ${String(id) === String(value) ? "selected" : ""}>${attEsc(text)}</option>`
    )).join("");
    return `<label class="att-filter"><span>${attEsc(label)}</span><select onchange="${handler}">${opts}</select></label>`;
  },

  openLeaveForm() {
    if (this.isClientWatch()) return;
    const body = document.getElementById("popupBody");
    if (!body) return;
    const today = this.today();
    body.innerHTML = `
      <form class="att-form" onsubmit="return Attendance.submitLeave(event)">
        <div class="att-form-title">Apply Leave</div>
        <div class="att-form-sub">Your request goes to the owner. You will see it under Submitted.</div>
        <label class="att-label">Type
          <select class="input" name="type" required>
            <option value="Casual">Casual</option>
            <option value="Sick">Sick</option>
            <option value="Paid">Paid</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Half day">Half day</option>
          </select>
        </label>
        <div class="att-form-row">
          <label class="att-label">From
            <input class="input" type="date" name="startsOn" value="${today}" required />
          </label>
          <label class="att-label">To
            <input class="input" type="date" name="endsOn" value="${today}" required />
          </label>
        </div>
        <label class="att-label">Reason
          <textarea class="input" name="reason" rows="3" maxlength="500" placeholder="Optional"></textarea>
        </label>
        <div class="att-form-actions">
          <button type="button" class="btn" onclick="closeModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Submit</button>
        </div>
      </form>`;
    document.getElementById("popupBackdrop").hidden = false;
  },

  submitLeave(event) {
    event.preventDefault();
    if (this.isClientWatch()) return false;
    const data = new FormData(event.target);
    const type = String(data.get("type") || "");
    const startsOn = String(data.get("startsOn") || "");
    const endsOn = String(data.get("endsOn") || "");
    const reason = String(data.get("reason") || "").trim();
    if (!startsOn || !endsOn || endsOn < startsOn) {
      attToast("Check the leave dates");
      return false;
    }
    const person = this.self();
    const leave = {
      id: "local-" + this._uuid(),
      userId: person.id,
      userName: person.name,
      role: person.role,
      type,
      startsOn,
      endsOn,
      reason,
      status: "submitted",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.store.leaves.unshift(leave);
    this.sheet = "leave";
    this.leaveTab = "submitted";
    this.saveLocal();
    this.pushLeave(leave);
    if (typeof closeModal === "function") closeModal();
    this.paint();
    attToast("Leave submitted");
    return false;
  },

  _uuid() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
      const n = Math.random() * 16 | 0;
      return (ch === "x" ? n : (n & 0x3 | 0x8)).toString(16);
    });
  },

  async pushLeave(leave) {
    const live = typeof Session !== "undefined" ? Session.user : null;
    if (!live || typeof API === "undefined" || !API.attendance || !leave) return;
    const previewId = String(leave.userId || "").startsWith("preview-") || String(leave.userId || "").startsWith("demo-");
    const ownerFiling = live.roleId === "owner" && (this.isPreview() || previewId);
    if (leave.userId !== live.id && !ownerFiling) return;
    if (!this._pushing) this._pushing = new Set();
    const previousId = leave.id;
    if (this._pushing.has(previousId)) return;
    this._pushing.add(previousId);
    try {
      const saved = await API.attendance.createLeave({
        type: leave.type,
        startsOn: leave.startsOn,
        endsOn: leave.endsOn,
        reason: leave.reason,
        userName: leave.userName,
        role: leave.role,
        userId: leave.userId,
      });
      if (saved && saved.id && saved.id !== previousId) {
        this.rememberGone(previousId);
        leave.id = saved.id;
        if (saved.userId) leave.userId = saved.userId;
        if (saved.userName) leave.userName = saved.userName;
        if (saved.role) leave.role = saved.role;
        leave.updatedAt = saved.updatedAt || new Date().toISOString();
        this.saveLocal();
      }
      this._offline = false;
    } catch (e) {
      this._offline = true;
      this._warnLocal();
    } finally {
      this._pushing.delete(previousId);
    }
  },

  async flushLocalLeaves() {
    const pending = (this.store?.leaves || []).filter((leave) => String(leave.id || "").startsWith("local-"));
    for (const leave of pending) await this.pushLeave(leave);
  },

  setLeaveStatus(id, status) {
    if (attRole() !== "owner" || this.isPreview() || this.isClientWatch()) return;
    const leave = this.store.leaves.find((item) => item.id === id);
    if (!leave) return;
    leave.status = status;
    leave.updatedAt = new Date().toISOString();
    this.saveLocal();
    this.pushLeaveStatus(leave);
    this.paint();
    attToast(status === "approved" ? "Leave approved" : status === "rejected" ? "Leave rejected" : "Marked pending");
  },

  async pushLeaveStatus(leave) {
    if (!this.isUuid(leave.id) || typeof API === "undefined" || !API.attendance) return;
    if (this.isPreview()) return;
    try {
      await API.attendance.setLeave(leave.id, leave.status);
      this._offline = false;
    } catch (e) {
      this._offline = true;
      this._warnLocal();
    }
  },

  cancelLeave(id) {
    if (this.isClientWatch()) return;
    const leave = this.store.leaves.find((item) => item.id === id);
    if (!leave || leave.userId !== this.self().id) return;
    if (leave.status === "approved" || leave.status === "rejected") return;
    this.rememberGone(id);
    this.store.leaves = this.store.leaves.filter((item) => item.id !== id);
    this.saveLocal();
    this.deleteLeaveRemote(id);
    this.paint();
    attToast("Leave cancelled");
  },

  async deleteLeaveRemote(id) {
    if (!this.isUuid(id) || typeof API === "undefined" || !API.attendance) return;
    try { await API.attendance.removeLeave(id); } catch (e) { this._warnLocal(); }
  },

  shiftMonth(delta) {
    const [year, month] = this.monthKey().split("-").map(Number);
    const next = new Date(year, month - 1 + delta, 1);
    this.histMonth = this.dateKey(next).slice(0, 7);
    this.histPage = 1;
    this.paint();
  },

  setPageSize(size) {
    this.histSize = Number(size) || 5;
    this.histPage = 1;
    this.paint();
  },

  setPage(page) {
    this.histPage = page;
    this.paint();
  },

  openHolidayForm() {
    if (this.isSelfView() || this.isClientWatch()) return;
    const body = document.getElementById("popupBody");
    if (!body) return;
    body.innerHTML = `
      <form class="att-form" onsubmit="return Attendance.submitHoliday(event)">
        <div class="att-form-title">Add holiday</div>
        <div class="att-form-sub">Everyone on attendance will see this day.</div>
        <label class="att-label">Name
          <input class="input" name="name" required maxlength="80" placeholder="Diwali" />
        </label>
        <label class="att-label">Note
          <input class="input" name="subtitle" maxlength="120" placeholder="Optional" />
        </label>
        <div class="att-form-row">
          <label class="att-label">Date
            <input class="input" type="date" name="date" required />
          </label>
          <label class="att-label">Icon
            <select class="input" name="icon">
              <option value="🎉">🎉</option>
              <option value="🪔">🪔</option>
              <option value="🎄">🎄</option>
              <option value="🇮🇳">🇮🇳</option>
              <option value="🎨">🎨</option>
              <option value="✨">✨</option>
            </select>
          </label>
        </div>
        <div class="att-form-actions">
          <button type="button" class="btn" onclick="closeModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Add</button>
        </div>
      </form>`;
    document.getElementById("popupBackdrop").hidden = false;
  },

  submitHoliday(event) {
    event.preventDefault();
    if (this.isSelfView() || this.isClientWatch()) return false;
    const data = new FormData(event.target);
    const name = String(data.get("name") || "").trim();
    const holiday = {
      id: "local-" + this._uuid(),
      name,
      subtitle: String(data.get("subtitle") || "").trim() || name,
      date: String(data.get("date") || ""),
      icon: String(data.get("icon") || "🎉"),
      fixed: true,
      updatedAt: new Date().toISOString(),
    };
    if (!holiday.name || !holiday.date) return false;
    this.store.holidays.push(holiday);
    this.sheet = "holidays";
    this.holidayShow = holiday.date < this.today() ? "past" : "upcoming";
    this.saveLocal();
    this.pushHoliday(holiday);
    if (typeof closeModal === "function") closeModal();
    this.paint();
    attToast("Holiday added");
    return false;
  },

  async pushHoliday(holiday) {
    const live = typeof Session !== "undefined" ? Session.user : null;
    if (!live || live.roleId !== "owner" || this.isPreview()) return;
    if (typeof API === "undefined" || !API.attendance) return;
    try {
      const saved = await API.attendance.addHoliday({
        name: holiday.name,
        subtitle: holiday.subtitle,
        date: holiday.date,
        icon: holiday.icon,
      });
      if (saved && saved.id) {
        holiday.id = saved.id;
        this.saveLocal();
      }
      this._offline = false;
    } catch (e) {
      this._offline = true;
      this._warnLocal();
    }
  },

  removeHoliday(id) {
    if (this.isSelfView() || this.isClientWatch()) return;
    const holiday = this.store.holidays.find((item) => item.id === id);
    if (!holiday) return;
    if (typeof confirm === "function" && !confirm(`Remove ${holiday.name}?`)) return;
    this.store.holidays = this.store.holidays.filter((item) => item.id !== id);
    this.saveLocal();
    if (this.isUuid(id) && typeof API !== "undefined" && API.attendance && !this.isPreview()) {
      API.attendance.removeHoliday(id).catch(() => this._warnLocal());
    }
    this.paint();
    attToast("Holiday removed");
  },

  async pull() {
    if (typeof API === "undefined" || !API.attendance || !API.attendance.bundle) return;
    const live = typeof Session !== "undefined" ? Session.user : null;
    if (!live) return;
    try {
      await this.flushLocalDays();
      await this.flushLocalLeaves();
      const remote = await API.attendance.bundle();
      this._offline = false;
      this.mergeRemote(remote || {});
      this.saveLocal();
      if (document.getElementById("attRoot")) this.paint();
    } catch (e) {
      this._offline = true;
      if (document.getElementById("attRoot")) this.paint();
    }
  },

  mergeRemote(remote) {
    const prev = this.store.days || {};
    const next = {};
    const serverDays = Array.isArray(remote.days) ? remote.days : [];
    const serverKey = new Set(serverDays.map((day) => day.userId + "|" + day.date));
    const preview = this.isPreview();
    const onlySelf = this.isSelfView() && !preview;
    const selfId = this.self().id;
    const take = (day) => {
      if (!day || !day.userId || !day.date) return;
      if (onlySelf && day.userId !== selfId) return;
      if (!next[day.userId]) next[day.userId] = {};
      next[day.userId][day.date] = day;
    };
    for (const day of serverDays) {
      const local = prev[day.userId]?.[day.date];
      if (local && local.updatedAt && (!day.updatedAt || local.updatedAt > day.updatedAt)) take(local);
      else take(day);
    }
    for (const [userId, byDate] of Object.entries(prev)) {
      for (const [date, day] of Object.entries(byDate)) {
        if (serverKey.has(userId + "|" + date)) continue;
        if (String(userId).startsWith("preview-") || String(userId).startsWith("demo-") || day.updatedAt) take(day);
      }
    }
    this.store.days = next;

    const serverLeaves = Array.isArray(remote.leaves) ? remote.leaves : [];
    const leaveIds = new Set(serverLeaves.map((leave) => leave.id));
    const nextLeaves = [];
    for (const leave of serverLeaves) {
      if (onlySelf && leave.userId !== selfId) continue;
      const local = (this.store.leaves || []).find((item) => item.id === leave.id);
      if (local && local.updatedAt && (!leave.updatedAt || local.updatedAt > leave.updatedAt)) nextLeaves.push(local);
      else nextLeaves.push(leave);
    }
    for (const leave of this.store.leaves || []) {
      if (leaveIds.has(leave.id)) continue;
      if (onlySelf && leave.userId !== selfId) continue;
      if (String(leave.id).startsWith("local-") || leave.updatedAt) nextLeaves.push(leave);
    }
    this.store.leaves = nextLeaves;
    this.unionLeaveBook();

    if (Array.isArray(remote.holidays)) {
      const ids = new Set(remote.holidays.map((holiday) => holiday.id));
      const extras = (this.store.holidays || []).filter((holiday) => String(holiday.id).startsWith("local-") && !ids.has(holiday.id));
      const merged = remote.holidays.concat(extras);
      this.store.holidays = merged.length ? merged : HOLIDAY_SEED.map((holiday) => ({ ...holiday }));
    }
  },

  startClock() {
    this.stopClock();
    this._tick = setInterval(() => this.paintClocks(), 1000);
  },

  stopClock() {
    if (this._tick) clearInterval(this._tick);
    this._tick = null;
  },

  paintClocks() {
    if (!document.getElementById("attRoot")) {
      this.stopClock();
      return;
    }
    const now = Date.now();
    document.querySelectorAll("[data-att-work]").forEach((el) => {
      const day = this.dayBy(el.getAttribute("data-att-work"), el.getAttribute("data-att-date"));
      el.textContent = this.fmtDur(this.workMs(day, now), el.getAttribute("data-att-live") === "1");
    });
    document.querySelectorAll("[data-att-break]").forEach((el) => {
      const day = this.dayBy(el.getAttribute("data-att-break"), el.getAttribute("data-att-date"));
      el.textContent = this.fmtDur(this.breakMs(day, now), el.getAttribute("data-att-live") === "1");
    });
    document.querySelectorAll("[data-att-extra]").forEach((el) => {
      const day = this.dayBy(el.getAttribute("data-att-extra"), el.getAttribute("data-att-date"));
      const extra = this.extraMs(day, now);
      el.textContent = extra > 0 ? this.fmtDur(extra, false) : "—";
    });
  },

  paint() {
    const el = document.getElementById("content");
    if (!el) return;
    this.ensure();
    this.unionLeaveBook();
    const selfView = this.isSelfView();
    const clientView = this.isClientWatch();
    const sheet = this.activeSheet(selfView, clientView);
    const me = this.self();
    const day = this.dayBy(me.id, this.today());
    el.innerHTML = `
      <div id="attRoot">
        ${this.htmlHeader(selfView, clientView)}
        ${this.htmlBanner()}
        ${this.punchesSelf() ? this.htmlPunch(day) : ""}
        ${(attRole() === "owner" || attRole() === "hod" || sheet === "today") ? this.htmlTeam() : ""}
        ${sheet === "leave" ? this.htmlLeave(selfView) : ""}
        ${sheet === "holidays" ? this.htmlHolidays(attRole() !== "owner" || this.isPreview()) : ""}
        ${sheet === "history" ? this.htmlHistory(selfView) : ""}
        ${sheet === "history" && !selfView ? this.htmlHours() : ""}
      </div>`;
    this.startClock();
  },

  htmlHeader(selfView, clientView) {
    const sub = this.punchesSelf()
      ? "Check in here. Today still shows who is in at the studio."
      : clientView
      ? "See who is in. Use Section to open holidays or history."
      : "Every employee is listed. Check someone in, then check that same person out.";
    const current = this.activeSheet(selfView, clientView);
    return `
      <div class="page-header">
        <div>
          <h1 class="page-title">Attendance</h1>
          <div class="page-sub">${sub}</div>
        </div>
        <div class="page-actions">
          ${this.htmlFilter("Section", current, "Attendance.setSheet(this.value)", this.sheetOptions(selfView, clientView))}
          <button type="button" class="btn" onclick="Attendance.render()">Refresh</button>
        </div>
      </div>`;
  },

  htmlBanner() {
    const bits = [];
    if (this.isPreview() && this.isClientWatch()) {
      bits.push(`<div class="att-note">This is the client attendance screen. A client sees who is checked in and checked out, and does not mark the day.</div>`);
    } else if (this.isPreview() && (attRole() === "owner" || attRole() === "hod")) {
      bits.push(`<div class="att-note">This is a preview. Check people in from the owner or head of design login.</div>`);
    } else if (this.isPreview()) {
      bits.push(`<div class="att-note">This login does not check in. The owner or head of design marks the team.</div>`);
    }
    if (this._offline) {
      bits.push(`<div class="att-note">Showing this device's copy. It will sync when the server accepts attendance.</div>`);
    }
    const holiday = this.holidayOn(this.today());
    if (holiday && this.isSelfView()) {
      bits.push(`<div class="att-note att-note-hol">Today is ${attEsc(holiday.name)}. The studio is closed. You can still check in if you are working.</div>`);
    } else if (holiday) {
      bits.push(`<div class="att-note att-note-hol">Today is ${attEsc(holiday.name)}. The studio is closed.</div>`);
    }
    return bits.join("");
  },

  htmlPunch(day) {
    const started = !!day?.checkIn;
    const onLunch = !!(day?.lunchIn && !day?.lunchOut);
    const closed = !!day?.checkOut;
    const canIn = !started;
    const canLunchIn = started && !day.lunchIn && !closed;
    const canLunchOut = onLunch && !closed;
    const canOut = started && !closed && !onLunch;
    const status = this.statusOf(day, this.today());
    const hint = onLunch
      ? "You are on lunch. Tap Lunch Out when you are back, then Check Out at the end of the day."
      : "Check in, take lunch, and check out from here.";
    const now = Date.now();
    const userId = attEsc(this.self().id);
    const date = attEsc(this.today());
    const location = day?.location && day.location !== "Finding location…" ? day.location : "";
    return `
      <section class="att-section att-checkin" id="attCheckin">
        <div class="att-punch-head">
          <div>
            <h2>Check in</h2>
            <div class="att-hint">${hint}</div>
          </div>
          <span class="att-status is-${status.key}">${attEsc(status.label)}</span>
        </div>
        <div class="att-punch">
          <button type="button" class="att-btn ${canIn ? "is-go" : (started ? "is-done" : "")}" ${canIn ? "" : "disabled"} onclick="Attendance.checkIn()">
            <span class="att-btn-name">Check In</span>
            <span class="att-btn-sub">${started ? "Done" : "Start your day"}</span>
          </button>
          <button type="button" class="att-btn ${canLunchIn ? "is-next" : (day?.lunchIn ? "is-done" : "")}" ${canLunchIn ? "" : "disabled"} onclick="Attendance.lunchIn()">
            <span class="att-btn-name">Lunch In</span>
            <span class="att-btn-sub">${canLunchIn ? "Start your break" : (day?.lunchIn ? "Done" : "After check in")}</span>
          </button>
          <button type="button" class="att-btn ${canLunchOut ? "is-next" : (day?.lunchOut ? "is-done" : "")}" ${canLunchOut ? "" : "disabled"} onclick="Attendance.lunchOut()">
            <span class="att-btn-name">Lunch Out</span>
            <span class="att-btn-sub">${canLunchOut ? "Back to work" : (day?.lunchOut ? "Done" : "While you are at lunch")}</span>
          </button>
          <button type="button" class="att-btn ${canOut ? "is-out" : (closed ? "is-done" : "")}" ${canOut ? "" : "disabled"} onclick="Attendance.checkOut()">
            <span class="att-btn-name">Check Out</span>
            <span class="att-btn-sub">${canOut ? "End your day" : (closed ? "Done" : "When you leave")}</span>
          </button>
        </div>
        <div class="att-timers">
          <div class="att-timer is-work">
            <div class="k">Time at work</div>
            <div class="v" data-att-work="${userId}" data-att-date="${date}" data-att-live="1">${this.fmtDur(this.workMs(day, now), true)}</div>
          </div>
          <div class="att-timer is-break">
            <div class="k">Break</div>
            <div class="v" data-att-break="${userId}" data-att-date="${date}" data-att-live="1">${this.fmtDur(this.breakMs(day, now), true)}</div>
          </div>
        </div>
        <div class="att-loc">${location ? attEsc(location) : "Check-in saves your location with today's entry."}</div>
      </section>`;
  },

  deptName(person) {
    const id = person?.departmentId || "";
    if (id && typeof getDepartment === "function") {
      const dept = getDepartment(id);
      if (dept?.name) return dept.name;
    }
    if (typeof Session !== "undefined" && Session.departmentForRole) {
      const dept = Session.departmentForRole(person?.role);
      if (dept?.name) return dept.name;
    }
    const role = String(person?.role || "");
    return role ? role.charAt(0).toUpperCase() + role.slice(1) : "Team";
  },

  htmlPersonActions(person, day) {
    if (!this.managesFloor()) return "";
    if (!person || person.role === "owner" || person.role === "client") return "";
    const id = attEsc(person.id);
    const started = !!day?.checkIn;
    const closed = !!day?.checkOut;
    const inTime = started ? `<div class="att-muted">${this.fmtClock(day.checkIn)}</div>` : "";
    const outTime = closed ? `<div class="att-muted">${this.fmtClock(day.checkOut)}</div>` : "";
    return `
      <td>
        <div class="att-sheet-actions">
          <button type="button" class="btn btn-sm btn-primary" ${started ? "disabled" : ""} onclick="Attendance.mark('${id}','checkIn')">Check in</button>
          ${inTime}
        </div>
      </td>
      <td>
        <div class="att-sheet-actions">
          <button type="button" class="btn btn-sm btn-danger" ${!started || closed ? "disabled" : ""} onclick="Attendance.mark('${id}','checkOut')">Check out</button>
          ${outTime}
        </div>
      </td>`;
  },

  htmlTeam() {
    const today = this.today();
    const others = this.roster();
    const counts = { in: 0, lunch: 0, out: 0, off: 0 };
    const bucket = (person) => {
      const key = this.statusOf(this.dayBy(person.id, today), today).key;
      return key === "in" || key === "lunch" || key === "out" ? key : "off";
    };
    for (const person of others) {
      counts[bucket(person)] += 1;
    }
    const floor = this.floorFilter || "all";
    const shown = others.filter((person) => floor === "all" || bucket(person) === floor);
    const rows = shown.map((person) => {
      const day = this.dayBy(person.id, today);
      const status = this.statusOf(day, today);
      const name = this.isClientWatch() ? this.shownName(person.id, person.name) : (person.name || "Staff");
      const actions = this.htmlPersonActions(person, day);
      const times = actions || `<td>${day?.checkIn ? this.fmtClock(day.checkIn) : "—"}</td><td>${day?.checkOut ? this.fmtClock(day.checkOut) : "—"}</td>`;
      return `
        <tr>
          <td><div class="att-person-name">${attEsc(name)}</div></td>
          <td>${attEsc(this.deptName(person))}</td>
          <td><span class="att-status is-${status.key}">${attEsc(status.label)}</span></td>
          ${times}
        </tr>`;
    }).join("");
    const floorOptions = [
      ["all", `Everyone (${others.length})`],
      ["in", `Checked in (${counts.in})`],
      ["lunch", `On lunch (${counts.lunch})`],
      ["out", `Checked out (${counts.out})`],
      ["off", `Not in (${counts.off})`],
    ];
    const empty = others.length
      ? "No one matches this status."
      : "No employees are on the team yet.";
    return `
      <section class="att-section" id="attCheckin">
        <div class="att-section-head">
          <div>
            <h2>Today</h2>
            <div class="att-section-sub">${this.isClientWatch() ? "Who is checked in and checked out." : "Every employee is listed with their department. Check in, then check out the same person."}</div>
          </div>
          ${this.htmlFilter("Status", floor, "Attendance.setFloor(this.value)", floorOptions)}
        </div>
        <div class="att-stats">
          <div><b>${counts.in}</b><span>Checked in</span></div>
          <div><b>${counts.lunch}</b><span>On lunch</span></div>
          <div><b>${counts.out}</b><span>Checked out</span></div>
          <div><b>${counts.off}</b><span>Not in</span></div>
        </div>
        ${rows ? `<div class="att-table-wrap"><table class="table no-stack att-sheet">
          <thead><tr><th>Employee</th><th>Department</th><th>Status</th><th>Check in</th><th>Check out</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>` : `<div class="empty">${empty}</div>`}
      </section>`;
  },

  htmlLeave(selfView) {
    const rows = this.leavesInScope();
    const today = this.today();
    const upcoming = (status) => rows
      .filter((leave) => leave.status === status && leave.endsOn >= today)
      .sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0];
    const approved = upcoming("approved");
    const submitted = upcoming("submitted");
    const count = (status) => rows.filter((leave) => leave.status === status).length;
    const unpaid = rows.filter((leave) => String(leave.type).toLowerCase() === "unpaid").length;
    const tab = ["all", "pending", "submitted", "approved", "rejected", "unpaid"].includes(this.leaveTab)
      ? this.leaveTab
      : "submitted";
    this.leaveTab = tab;
    const visible = tab === "all"
      ? rows
      : tab === "unpaid"
      ? rows.filter((leave) => String(leave.type).toLowerCase() === "unpaid")
      : rows.filter((leave) => leave.status === tab);
    const body = visible.length ? visible.map((leave) => {
      const actions = [];
      const canDecide = attRole() === "owner" && !this.isPreview() && !this.isClientWatch();
      if (canDecide && (leave.status === "submitted" || leave.status === "pending")) {
        actions.push(`<button type="button" class="btn btn-sm btn-primary" onclick="Attendance.setLeaveStatus('${attEsc(leave.id)}','approved')">Approve</button>`);
        actions.push(`<button type="button" class="btn btn-sm btn-danger" onclick="Attendance.setLeaveStatus('${attEsc(leave.id)}','rejected')">Reject</button>`);
      }
      if (leave.userId === this.self().id && (leave.status === "submitted" || leave.status === "pending")) {
        actions.push(`<button type="button" class="att-link danger" onclick="Attendance.cancelLeave('${attEsc(leave.id)}')">Cancel</button>`);
      }
      return `
        <tr>
          ${selfView ? "" : `<td>${attEsc(leave.userName || "Staff")}<div class="att-muted">${attEsc(leave.role || "")}</div></td>`}
          <td>${attEsc(leave.type)}</td>
          <td>${attEsc(this.fmtPretty(leave.startsOn))}</td>
          <td>${attEsc(this.fmtPretty(leave.endsOn))}</td>
          <td>${this.dayCount(leave.startsOn, leave.endsOn)}</td>
          <td>${leave.reason ? attEsc(leave.reason) : "—"}</td>
          <td><span class="att-status is-${attEsc(leave.status)}">${attEsc(leave.status)}</span></td>
          <td class="att-leave-actions">${actions.join("") || "—"}</td>
        </tr>`;
    }).join("") : `<tr><td colspan="${selfView ? 7 : 8}" class="empty">No leave in this list.</td></tr>`;
    const notes = [];
    if (approved) notes.push(`Next approved: ${approved.type}, ${this.fmtPretty(approved.startsOn)}`);
    if (submitted) notes.push(`Next submitted: ${submitted.type}, ${this.fmtPretty(submitted.startsOn)}`);
    const leaveOptions = [
      ["all", `All leave (${rows.length})`],
      ["submitted", `Submitted (${count("submitted")})`],
      ["pending", `Pending (${count("pending")})`],
      ["approved", `Approved (${count("approved")})`],
      ["rejected", `Rejected (${count("rejected")})`],
      ["unpaid", `Unpaid (${unpaid})`],
    ];
    return `
      <section class="att-section">
        <div class="att-section-head">
          <div>
            <h2>Leave</h2>
            <div class="att-section-sub">${attRole() === "owner" && !this.isPreview() ? "Approve or reject a request from the list." : "Leave requests from the team."}</div>
          </div>
          <div class="att-filters">
            ${this.htmlFilter("Status", this.leaveTab, "Attendance.setLeaveTab(this.value)", leaveOptions)}
            ${selfView ? `<button type="button" class="btn btn-primary" onclick="Attendance.openLeaveForm()">Apply leave</button>` : ""}
          </div>
        </div>
        ${notes.length ? `<div class="att-note-line">${attEsc(notes.join(" · "))}</div>` : ""}
        <div class="att-table-wrap">
          <table class="table no-stack">
            <thead>
              <tr>
                ${selfView ? "" : "<th>Employee</th>"}
                <th>Type</th><th>From</th><th>To</th><th>Days</th><th>Reason</th><th>Status</th><th></th>
              </tr>
            </thead>
            <tbody>${body}</tbody>
          </table>
        </div>
      </section>`;
  },

  htmlHolidays(locked) {
    const today = this.today();
    const show = this.holidayShow || "upcoming";
    const holidays = (this.store.holidays || []).slice().filter((holiday) => {
      if (show === "past") return holiday.date < today;
      if (show === "all") return true;
      return holiday.date >= today;
    }).sort((a, b) => show === "past" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date));
    const rows = holidays.map((holiday) => {
      const past = holiday.date < today;
      return `
        <article class="att-hol-row ${past ? "is-past" : ""}">
          <div class="att-hol-ico">${attEsc(holiday.icon || "🎉")}</div>
          <div class="att-hol-main">
            <div class="att-hol-name">${attEsc(holiday.name)}</div>
            <div class="att-muted">${attEsc(this.fmtWeekday(holiday.date))} · ${attEsc(this.fmtPretty(holiday.date))}</div>
          </div>
          ${locked ? "" : `<button type="button" class="att-link danger" onclick="Attendance.removeHoliday('${attEsc(holiday.id)}')">Remove</button>`}
        </article>`;
    }).join("");
    const empty = show === "past" ? "No past holidays." : show === "all" ? "No holidays yet." : "No upcoming holidays.";
    return `
      <section class="att-section">
        <div class="att-section-head">
          <div>
            <h2>Holidays</h2>
            <div class="att-section-sub">Upcoming days the studio is closed.</div>
          </div>
          <div class="att-filters">
            ${this.htmlFilter("When", show, "Attendance.setHolidayShow(this.value)", [
              ["upcoming", "Upcoming"],
              ["past", "Past"],
              ["all", "All holidays"],
            ])}
            ${locked ? "" : `<button type="button" class="btn btn-primary" onclick="Attendance.openHolidayForm()">Add holiday</button>`}
          </div>
        </div>
        ${rows ? `<div class="att-hol-list">${rows}</div>` : `<div class="empty">${empty}</div>`}
      </section>`;
  },

  htmlHistory(selfView) {
    const month = this.monthKey();
    const roster = selfView ? [this.self()] : this.roster();
    if (this.histPerson && !roster.some((person) => person.id === this.histPerson)) this.histPerson = "";
    const people = this.histPerson ? roster.filter((person) => person.id === this.histPerson) : roster;
    const rows = [];
    for (const person of people) {
      const byDate = this.store.days[person.id] || {};
      for (const day of Object.values(byDate)) {
        if (!day.checkIn || !String(day.date || "").startsWith(month)) continue;
        rows.push(day);
      }
    }
    rows.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.userName || "").localeCompare(String(b.userName || "")));
    const size = this.histSize || 5;
    const pages = Math.max(1, Math.ceil(rows.length / size));
    if (this.histPage > pages) this.histPage = pages;
    if (this.histPage < 1) this.histPage = 1;
    const slice = rows.slice((this.histPage - 1) * size, this.histPage * size);
    const now = Date.now();
    const showLocation = !this.isClientWatch();
    const columns = (selfView ? 7 : 8) - (showLocation ? 0 : 1);
    const body = slice.length ? slice.map((day) => {
      const extra = this.extraMs(day, now);
      const userId = attEsc(day.userId);
      const date = attEsc(day.date);
      return `
        <tr>
          <td>${attEsc(day.date)}</td>
          ${selfView ? "" : `<td>${attEsc(this.shownName(day.userId, day.userName))}<div class="att-muted">${attEsc(day.role || "")}</div></td>`}
          <td>${this.fmtClock(day.checkIn)}</td>
          <td>${day.checkOut ? this.fmtClock(day.checkOut) : "—"}</td>
          ${showLocation ? `<td>${day.location && day.location !== "Finding location…" ? attEsc(day.location) : "—"}</td>` : ""}
          <td><span class="att-hour" data-att-work="${userId}" data-att-date="${date}">${this.fmtDur(this.workMs(day, now), false)}</span></td>
          <td data-att-extra="${userId}" data-att-date="${date}">${extra > 0 ? this.fmtDur(extra, false) : "—"}</td>
          <td><span class="att-hour" data-att-break="${userId}" data-att-date="${date}">${this.fmtDur(this.breakMs(day, now), false)}</span></td>
        </tr>`;
    }).join("") : `<tr><td colspan="${columns}" class="empty">No punches in this month.</td></tr>`;
    const monthOptions = this.monthChoices().map((key) => [key, this.monthLabel(key)]);
    const personOptions = [["", "Everyone"]].concat(roster.map((person) => [person.id, this.shownName(person.id, person.name)]));
    return `
      <section class="att-section att-history">
        <div class="att-section-head">
          <div>
            <h2>Log</h2>
            <div class="att-section-sub">${selfView ? "Your punches" : "Team punches"} for the month you pick. Extra is time past a 9 hour day.</div>
          </div>
        </div>
        <div class="att-filters">
          ${this.htmlFilter("Month", month, "Attendance.setMonth(this.value)", monthOptions)}
          ${selfView ? "" : this.htmlFilter("Employee", this.histPerson, "Attendance.setHistPerson(this.value)", personOptions)}
          ${this.htmlFilter("Rows", String(size), "Attendance.setPageSize(this.value)", [["5", "5"], ["10", "10"], ["20", "20"]])}
        </div>
        <div class="att-table-wrap">
          <table class="table no-stack">
            <thead>
              <tr>
                <th>Date</th>
                ${selfView ? "" : "<th>Employee</th>"}
                <th>Login Time</th>
                <th>Logout Time</th>
                ${selfView || !this.isClientWatch() ? "<th>Location</th>" : ""}
                <th>Total Work Hour</th>
                <th>Extra Work</th>
                <th>Total Break Hour</th>
              </tr>
            </thead>
            <tbody>${body}</tbody>
          </table>
        </div>
        <div class="att-pager">
          <div class="att-pages">
            <button type="button" class="btn btn-sm" ${this.histPage <= 1 ? "disabled" : ""} onclick="Attendance.setPage(${this.histPage - 1})">Previous</button>
            <span>Page ${this.histPage} of ${pages}</span>
            <button type="button" class="btn btn-sm" ${this.histPage >= pages ? "disabled" : ""} onclick="Attendance.setPage(${this.histPage + 1})">Next</button>
          </div>
        </div>
      </section>`;
  },

  htmlHours() {
    const month = this.monthKey();
    const now = Date.now();
    const body = this.roster().filter((person) => !this.histPerson || person.id === this.histPerson).map((person) => {
      const days = Object.values(this.store.days[person.id] || {}).filter((day) => day.checkIn && String(day.date).startsWith(month));
      let work = 0;
      let brk = 0;
      let extra = 0;
      for (const day of days) {
        work += this.workMs(day, now);
        brk += this.breakMs(day, now);
        extra += this.extraMs(day, now);
      }
      return `
        <tr>
          <td>${attEsc(this.shownName(person.id, person.name))}</td>
          <td>${attEsc(person.role)}</td>
          <td>${days.length}</td>
          <td>${this.fmtDur(work, false)}</td>
          <td>${this.fmtDur(brk, false)}</td>
          <td>${extra > 0 ? this.fmtDur(extra, false) : "—"}</td>
        </tr>`;
    }).join("");
    return `
      <section class="att-section">
        <div class="att-section-head">
          <div>
            <h2>Hours</h2>
            <div class="att-section-sub">${attEsc(this.monthLabel(month))}. Work time does not include lunch.</div>
          </div>
        </div>
        <div class="att-table-wrap">
          <table class="table no-stack">
            <thead><tr><th>Employee</th><th>Role</th><th>Days in</th><th>Work</th><th>Break</th><th>Extra</th></tr></thead>
            <tbody>${body || `<tr><td colspan="6" class="empty">No staff yet.</td></tr>`}</tbody>
          </table>
        </div>
      </section>`;
  },
};

if (typeof window !== "undefined") window.Attendance = Attendance;
