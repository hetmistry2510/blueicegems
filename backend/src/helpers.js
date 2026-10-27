// =============================================================
// Shared helpers used across route files
// =============================================================
import { serviceClient } from "./supabase.js";

export function notFound(message = "Not found") {
  const e = new Error(message);
  e.statusCode = 404;
  e.code = "not_found";
  return e;
}

export function badRequest(message) {
  const e = new Error(message);
  e.statusCode = 400;
  e.code = "bad_request";
  return e;
}

/** Client id linked to a logged-in client account, or null for staff. */
export async function clientIdForUser(user) {
  if (!user || user.roleId !== "client" || !user.id) return null;
  const { data: link } = await serviceClient
    .from("client_sub_users")
    .select("client_id")
    .eq("auth_user_id", user.id)
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();
  return link?.client_id || null;
}

/** Append a row to audit_log. Never throws - logging failures shouldn't break user actions. */
export async function audit({ actorId, action, entityType, entityId, meta }) {
  try {
    await serviceClient.from("audit_log").insert({
      actor_id: actorId,
      action,
      entity_type: entityType,
      entity_id: entityId ? String(entityId) : null,
      meta: meta ?? {},
    });
  } catch (err) {
    console.warn("[audit] failed:", err.message);
  }
}

/** Append a card_activity entry. */
export async function logCardActivity({ cardId, actorId, action, meta }) {
  try {
    await serviceClient.from("card_activity").insert({
      card_id: cardId,
      actor_id: actorId,
      action,
      meta: meta ?? {},
    });
  } catch (err) {
    console.warn("[card_activity] failed:", err.message);
  }
}
