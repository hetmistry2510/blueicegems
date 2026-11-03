// =============================================================
// Identity endpoints
//   GET /api/public-config - anon Supabase config (safe to expose)
//   GET /api/me            - current user profile + role + permissions + client link
// =============================================================
import config from "../config.js";
import { serviceClient } from "../supabase.js";
import { isTeamMemberMeta, normalizePortalPermissions, authUserRecord } from "../helpers.js";

export default async function meRoutes(fastify) {
  // ---- Public config (no auth) - frontend needs anon key to run Supabase Auth ----
  fastify.get("/public-config", async () => ({
    supabaseUrl: config.supabase.url,
    supabaseAnonKey: config.supabase.anonKey,
    devAllowUnauth: !config.isProd && config.devAllowUnauth,
    env: config.env,
    tax: "builtin",
  }));

  // Company name → login email. Password is checked by Supabase afterwards,
  // so this never accepts or returns a password.
  fastify.post("/auth/resolve-login", async (req, reply) => {
    const identifier = String(req.body?.identifier || "").trim();
    if (!identifier || identifier.length > 200) {
      reply.code(400);
      return { error: "bad_request", message: "Enter your company name or email." };
    }
    if (identifier.includes("@")) {
      return { email: identifier.toLowerCase() };
    }

    const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
    const want = norm(identifier);
    const { data, error } = await serviceClient.from("clients").select("id, name, email, code");
    if (error) throw error;
    const matches = (data || []).filter(c => norm(c.name) === want || norm(c.code) === want);
    if (matches.length === 0) {
      reply.code(404);
      return { error: "not_found", message: "No client found with that company name. Try the email instead." };
    }
    if (matches.length > 1) {
      reply.code(409);
      return { error: "ambiguous", message: "More than one client uses that name. Sign in with the email instead." };
    }

    const client = matches[0];
    const { data: links } = await serviceClient
      .from("client_sub_users")
      .select("email, role, auth_user_id")
      .eq("client_id", client.id)
      .eq("is_active", true)
      .not("auth_user_id", "is", null);
    const primary = (links || []).find(l => (l.email || "").toLowerCase() === (client.email || "").toLowerCase())
      || (links || []).find(l => l.role === "full_access")
      || (links || [])[0];
    const email = (primary?.email || client.email || "").trim().toLowerCase();
    if (!email || !primary) {
      reply.code(404);
      return { error: "not_found", message: "This client does not have a login yet. Ask the owner to set a password." };
    }
    return { email };
  });

  // ---- Current user ----
  fastify.get("/me", async (req) => {
    const user = req.requireAuth();

    // For a logged-in client, resolve which company they belong to.
    // Team members are also role "client", distinguished by auth metadata.
    let clientId = null;
    let clientName = null;
    let teamMember = false;
    let teamActive = true;
    let portalPermissions = null;
    let subUserId = null;
    if (user.roleId === "client" && user.id && !user.isDev) {
      let meta = user.supabaseUser?.user_metadata || {};
      try {
        const { data: authData } = await serviceClient.auth.admin.getUserById(user.id);
        const authUser = authUserRecord(authData);
        if (authUser?.user_metadata) meta = authUser.user_metadata;
      } catch (err) {
        // The verified token still carries metadata if the admin lookup fails.
      }
      teamMember = isTeamMemberMeta(meta);

      const { data: links, error: linkErr } = await serviceClient
        .from("client_sub_users")
        .select("id, client_id, is_active, email, client:clients(id, code, name)")
        .eq("auth_user_id", user.id);
      if (linkErr) throw linkErr;
      const link = (links || []).find(l => l.is_active !== false) || (links || [])[0] || null;
      if (link) {
        clientId = link.client_id;
        clientName = link.client?.name ?? null;
        subUserId = link.id;
        teamActive = link.is_active !== false;
      }
      if (teamMember) {
        portalPermissions = meta.portal_permissions && typeof meta.portal_permissions === "object"
          ? normalizePortalPermissions(meta.portal_permissions)
          : { view: true, editor: false, delete: false, payment: false, invoice: false, archive: false };
      }
    }

    // Permissions: Owner implicitly has all. Others use their role's set.
    let permissions = user.permissions || [];
    if (user.roleId === "owner") {
      const { data: allPerms } = await serviceClient
        .from("role_permissions")
        .select("permission_key")
        .eq("role_id", "owner");
      permissions = (allPerms ?? []).map(p => p.permission_key);
      // Fallback: if owner has no rows, grant the well-known full set
      if (permissions.length === 0) permissions = OWNER_FALLBACK;
    }

    return {
      id: user.id,
      code: user.code,
      name: user.name,
      email: user.email,
      roleId: user.roleId,
      roleName: user.roleName,
      departmentId: user.departmentId,
      departmentName: user.departmentName,
      permissions,
      clientId,
      clientName,
      teamMember,
      teamActive,
      portalPermissions,
      subUserId,
      isDev: !!user.isDev,
    };
  });
}

const OWNER_FALLBACK = [
  "view_all_boards","create_boards","edit_boards","delete_boards",
  "create_cards","edit_cards","delete_cards","assign_designers","approve_designs","manage_columns",
  "view_clients","create_clients","edit_clients","delete_clients","view_opportunity",
  "view_invoices","create_invoices","edit_invoices","record_payment","issue_refunds",
  "set_credit_limits","override_credit_hold","view_cost_data","view_margin","send_invoice",
  "view_catalog","manage_catalog","manage_pricing_tiers",
  "view_reports","view_pnl","view_gst","export_data",
  "invite_members","edit_members","remove_members","manage_roles","manage_departments","view_salary",
  "manage_automations","view_audit_log","manage_settings",
];
