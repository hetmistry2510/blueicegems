// =============================================================
// Identity endpoints
//   GET /api/public-config — anon Supabase config (safe to expose)
//   GET /api/me            — current user profile + role + permissions + client link
// =============================================================
import config from "../config.js";
import { serviceClient } from "../supabase.js";

export default async function meRoutes(fastify) {
  // ---- Public config (no auth) — frontend needs anon key to run Supabase Auth ----
  fastify.get("/public-config", async () => ({
    supabaseUrl: config.supabase.url,
    supabaseAnonKey: config.supabase.anonKey,
    devAllowUnauth: !config.isProd && config.devAllowUnauth,
    env: config.env,
  }));

  // ---- Current user ----
  fastify.get("/me", async (req) => {
    const user = req.requireAuth();

    // For a logged-in client sub-user, resolve which client they belong to.
    let clientId = null;
    let clientName = null;
    if (user.roleId === "client") {
      const { data: link } = await serviceClient
        .from("client_sub_users")
        .select("client_id, client:clients(id, code, name)")
        .eq("auth_user_id", user.id)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      if (link) {
        clientId = link.client_id;
        clientName = link.client?.name ?? null;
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
