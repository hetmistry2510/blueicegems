/* =============================================================
   Session / Identity layer
   Resolves "who am I" dynamically so the app works with both:
     • DEMO mode  - the "View as" role switcher (no login)
     • LIVE mode  - a real Supabase-authenticated user

   Every place that used to hardcode u1/c1/b1 should call these
   resolvers instead. They never throw - they fall back gracefully.
   ============================================================= */

const Session = {
  // Set after a real login (null in demo mode).
  // { id, code, name, email, roleId, roleName, permissions[], clientId, clientName, initials, color }
  user: null,

  // Set when a CLIENT'S OWN TEAM MEMBER signs in with the email/password
  // their account owner created for them (see Auth.memberSignIn).
  // { id, name, email, password, permissions:{view,editor,delete,payment,invoice,archive}, active, _clientId }
  subUser: null,

  // True once a real Supabase user is authenticated.
  get isLive() { return !!Session.user; },

  // True when the current session is a client's team member (not the account owner).
  isSubUser() { return !!Session.subUser; },

  // Effective client-portal permissions (view / editor / delete / payment / invoice / archive).
  // The account owner (primary client) always has full access. A team member is
  // restricted to whatever the owner granted them - and can only ever see their own.
  clientPerms() {
    if (Session.subUser) return Session.subUser.permissions || {};
    return { view: true, editor: true, delete: true, payment: true, invoice: true, archive: true };
  },

  hasClientPerm(key) {
    return !!Session.clientPerms()[key];
  },

  // The account owner can change orders. A team member can only when Editor is checked.
  allowsPortalEdit() {
    if (!Session.isSubUser()) return true;
    return Session.hasClientPerm("editor");
  },

  blockPortalEdit() {
    if (Session.allowsPortalEdit()) return false;
    if (typeof showToast === "function") {
      showToast("🔒 View only. Ask your account owner for Editor access to change this.");
    }
    return true;
  },

  // ---- Preview: a logged-in Owner can "Preview as" another role via the switcher ----
  isPreviewing() {
    return !!(Session.user
      && Session.user.roleId === "owner"
      && typeof AppState !== "undefined"
      && AppState.role
      && AppState.role !== "owner");
  },

  // ---- Role (accounts for owner preview) ----
  roleId() {
    if (Session.user) {
      if (Session.isPreviewing()) return AppState.role;
      return Session.user.roleId;
    }
    return (typeof AppState !== "undefined" && AppState.role) || "owner";
  },

  isOwner()  { return Session.roleId() === "owner"; },
  isClient() { return Session.roleId() === "client"; },

  // ---- Current internal user id (resolves to a real profile) ----
  userId() {
    // A department preview is the whole department, not one employee.
    if (Session.isPreviewing()) return null;
    // Real logged-in user (not a client)
    if (Session.user && Session.user.roleId !== "client") {
      return Session.user.id;
    }
    const role = Session.roleId();
    if (role === "client") return "client";
    const u = (DATA.users || []).find(x => (x.roleId || x.role) === role);
    if (u) return u.id;
    return (DATA.users || [])[0]?.id || null;
  },

  departmentForRole(role) {
    const id = ({
      owner: "d1",
      sales: "d2",
      production: "d4",
      accountant: "d5",
    })[role];
    return (typeof DATA !== "undefined" && DATA.departments || []).find(d => d.id === id) || null;
  },

  // People whose work belongs in the current view.
  // Signed in: just you. Previewing a department: everyone in it.
  // Previewing a role with no department: everyone in that role.
  scopeIds() {
    if (Session.isPreviewing()) {
      if (typeof DATA === "undefined") return [];
      const dept = Session.departmentForRole(Session.roleId());
      if (dept) return (DATA.users || []).filter(u => u.departmentId === dept.id).map(u => u.id);
      const role = Session.roleId();
      return (DATA.users || []).filter(u => (u.roleId || u.role) === role).map(u => u.id);
    }
    const id = Session.userId();
    return id ? [id] : [];
  },

  // ---- Current client id (for client portal + catalog pricing) ----
  clientId() {
    if (Session.subUser) return Session.subUser._clientId;
    if (Session.user?.clientId) return Session.user.clientId;
    const cl = (DATA.clients || [])[0];
    return cl?.id || null;
  },

  client() {
    const id = Session.clientId();
    return (DATA.clients || []).find(c => c.id === id) || null;
  },

  // ---- The current client's own board ----
  // Boards belonging to a client carry board.clientId (this is the same
  // relationship kanban.js already uses to detect a client board, e.g.
  // `board.clientId === c.clientId`). Boards are named per-client (e.g.
  // "Indi Jewels Board"), not a single shared "Custom Design Pipeline",
  // so matching by name never found the real board and fell back to
  // DATA.boards[0] - an arbitrary board unrelated to the current client.
  designBoardId() {
    const cid = Session.clientId();
    const own = (DATA.boards || []).find(b => b.clientId === cid);
    if (own) return own.id;
    // A signed-in client must never fall through to another client's board.
    if (Session.user && Session.user.roleId === "client") return null;
    const b = (DATA.boards || []).find(b => b.name === "Custom Design Pipeline")
           || (DATA.boards || [])[0];
    return b?.id || null;
  },

  // ---- Permissions ----
  permissions() {
    // Real logged-in user (not previewing) → use their server-provided permissions
    if (Session.user && !Session.isPreviewing()) return Session.user.permissions || [];
    // Preview or demo → derive from the role definition
    const role = (DATA.roles || []).find(r => r.id === Session.roleId());
    return role ? (role.permissions || []) : [];
  },

  can(perm) {
    if (!perm) return true;
    if (Session.roleId() === "owner") return true; // owner can do everything
    return Session.permissions().includes(perm);
  },

  // ---- Display identity (name/initials/color for the topbar chip) ----
  display() {
    if (Session.subUser) {
      const cl = Session.client();
      return {
        name: Session.subUser.name,
        roleLabel: "Team Member" + (cl ? " · " + cl.name : ""),
        initials: initialsOf(Session.subUser.name),
        color: "#c9a86c",
      };
    }
    if (Session.user && !Session.isPreviewing()) {
      return {
        name: Session.user.name,
        roleLabel: Session.user.roleName || roleLabelFor(Session.user.roleId),
        initials: Session.user.initials || initialsOf(Session.user.name),
        color: Session.user.color || "#1e2a5e",
      };
    }
    if (Session.user && Session.isPreviewing()) {
      const role = AppState.role;
      if (role === "client") {
        const cl = Session.client();
        const name = cl?.name || "Client";
        return { name, roleLabel: "Client", initials: initialsOf(name), color: "#c9a86c" };
      }
      const dept = Session.departmentForRole(role);
      const roleMeta = (typeof DATA !== "undefined" && DATA.roles || []).find(r => r.id === role);
      const name = dept?.name || roleLabelFor(role);
      return {
        name,
        roleLabel: dept ? "Department" : roleLabelFor(role),
        initials: initialsOf(name),
        color: dept?.color || roleMeta?.color || "#1e2a5e",
      };
    }
    // Demo fallback
    const role = Session.roleId();
    const u = (DATA.users || []).find(x => (x.roleId || x.role) === role);
    if (u) {
      return { name: u.name, roleLabel: roleLabelFor(role), initials: u.initials || initialsOf(u.name), color: u.color || "#1e2a5e" };
    }
    const cl = Session.client();
    if (role === "client" && cl) {
      return { name: cl.contact || cl.name, roleLabel: "Client · " + cl.name, initials: initialsOf(cl.contact || cl.name), color: "#c9a86c" };
    }
    return { name: roleLabelFor(role), roleLabel: roleLabelFor(role), initials: "AU", color: "#1e2a5e" };
  },
};

function roleLabelFor(roleId) {
  const r = (DATA.roles || []).find(r => r.id === roleId);
  if (r) return r.name;
  return ({ owner: "Owner", sales: "Sales", hod: "Head of Design", designer: "Designer", accountant: "Accountant", client: "Client" })[roleId] || roleId;
}

function initialsOf(name) {
  const parts = (name || "?").split(/\s+/).map(w => w.replace(/[^A-Za-z]/g, "")).filter(Boolean);
  return (parts.map(w => w[0]).join("").slice(0, 2).toUpperCase()) || "D";
}

if (typeof window !== "undefined") window.Session = Session;