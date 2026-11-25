// Save a notification for each user and push it to their phones.
import { serviceClient } from "../supabase.js";
import { isMissingSchema } from "./db.js";
import { pushToUsers } from "./push.js";

export const STAFF_ROLES = ["owner", "sales", "hod", "designer", "production", "accountant"];

async function insertRows(rows) {
  let { data, error } = await serviceClient.from("notifications").insert(rows).select("id, user_id");
  if (error && isMissingSchema(error)) {
    // Databases without backend/db/push-notifications.sql have no title column.
    const legacy = rows.map(({ title, ...rest }) => ({ ...rest, body: title ? `${title}: ${rest.body}` : rest.body }));
    ({ data, error } = await serviceClient.from("notifications").insert(legacy).select("id, user_id"));
  }
  if (error) throw error;
  return data || [];
}

// Never throws, so a failed notification cannot undo the action that caused it.
export async function notifyUsers(userIds, { title = null, body, level = "info", link = null }, { exclude = null } = {}) {
  const ids = [...new Set((userIds || []).filter(id => id && id !== exclude))];
  if (!ids.length || !body) return [];
  try {
    const saved = await insertRows(ids.map(user_id => ({ user_id, title, body, level, link })));
    const byUser = new Map(saved.map(r => [r.user_id, r.id]));
    await Promise.all(ids.map(id => pushToUsers([id], {
      title, body, data: { notificationId: byUser.get(id), link },
    })));
    return saved;
  } catch (err) {
    console.warn("[notifications] failed:", err.message);
    return [];
  }
}

export async function userIdsWithRoles(roles) {
  const wanted = (roles || []).filter(r => STAFF_ROLES.includes(r));
  if (!wanted.length) return [];
  const { data, error } = await serviceClient.from("profiles")
    .select("id").in("role_id", wanted).eq("is_active", true);
  if (error) {
    console.warn("[notifications] role lookup failed:", error.message);
    return [];
  }
  return (data || []).map(p => p.id);
}

export async function clientUserIds(clientId) {
  if (!clientId) return [];
  const { data, error } = await serviceClient.from("client_sub_users")
    .select("auth_user_id").eq("client_id", clientId).eq("is_active", true)
    .not("auth_user_id", "is", null);
  if (error) {
    console.warn("[notifications] client lookup failed:", error.message);
    return [];
  }
  return (data || []).map(r => r.auth_user_id);
}

export async function notifyRoles(roles, message, options) {
  return notifyUsers(await userIdsWithRoles(roles), message, options);
}

export async function notifyClient(clientId, message, options) {
  return notifyUsers(await clientUserIds(clientId), message, options);
}
