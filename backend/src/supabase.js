// =============================================================
// Supabase clients
//   - serviceClient: bypasses RLS, used for trusted backend ops
//   - userClient(jwt): acts as the requesting user, RLS enforced
// =============================================================
import { createClient } from "@supabase/supabase-js";
import config from "./config.js";

// Service-role client (NEVER expose this client to the browser).
// Use it for: webhooks, cron jobs, automation rules, admin tasks,
// or anywhere RLS would be in the way intentionally.
export const serviceClient = createClient(
  config.supabase.url,
  config.supabase.serviceKey,
  {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { "x-aurum-service": "backend" } },
  }
);

// Per-request user client. Pass the user's JWT and Supabase RLS
// will scope every query to that user automatically.
export function userClient(jwt) {
  return createClient(config.supabase.url, config.supabase.anonKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// Convenience: fetch a user's profile + role + permissions in one shot.
// Used by auth middleware after JWT verification.
export async function getUserContext(userId) {
  const { data: profile, error: profileErr } = await serviceClient
    .from("profiles")
    .select(`
      id, code, name, email, role_id, department_id, hourly_cost,
      role:roles ( id, name, icon, color, permissions:role_permissions(permission_key) ),
      department:departments!profiles_department_id_fkey ( id, name )
    `)
    .eq("id", userId)
    .single();
  if (profileErr) throw profileErr;
  if (!profile) return null;
  const permissions = (profile.role?.permissions ?? []).map(p => p.permission_key);
  return {
    id: profile.id,
    code: profile.code,
    name: profile.name,
    email: profile.email,
    roleId: profile.role_id,
    roleName: profile.role?.name,
    departmentId: profile.department_id,
    departmentName: profile.department?.name,
    permissions,
    hourlyCost: profile.hourly_cost,
  };
}
