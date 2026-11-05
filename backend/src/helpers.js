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

export function forbidden(message = "Forbidden") {
  const e = new Error(message);
  e.statusCode = 403;
  e.code = "forbidden";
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

const PORTAL_PERM_KEYS = ["view", "editor", "delete", "payment", "invoice", "archive"];

/** Client-portal checkboxes (view / editor / delete / payment / invoice / archive). */
export function normalizePortalPermissions(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const key of PORTAL_PERM_KEYS) out[key] = !!src[key];
  return out;
}

/**
 * Portal "editor" is required for a client's team member.
 * The account owner (not flagged as a team member) can edit their own orders.
 */
export async function clientMayEdit(user) {
  if (!user || user.roleId !== "client") return false;
  if (user.isDev) return true;
  let meta = user.supabaseUser?.user_metadata || {};
  try {
    const { data } = await serviceClient.auth.admin.getUserById(user.id);
    const rec = authUserRecord(data);
    if (rec?.user_metadata) meta = rec.user_metadata;
  } catch (err) {
    // Token metadata is enough when the admin lookup is down.
  }
  if (!isTeamMemberMeta(meta)) return true;
  return !!normalizePortalPermissions(meta.portal_permissions).editor;
}

/** Staff need edit_cards. A client must own the card and have portal editor. */
export async function assertCardEditor(user, cardId) {
  const { data: card, error } = await serviceClient
    .from("cards")
    .select("id, client_id")
    .eq("id", cardId)
    .maybeSingle();
  if (error) throw error;
  if (!card) throw notFound("Card not found");
  if (user.roleId === "owner" || user.isDev) return card;
  if (user.roleId === "client") {
    const myClientId = await clientIdForUser(user);
    if (!myClientId || card.client_id !== myClientId) throw notFound("Card not found");
    if (!(await clientMayEdit(user))) throw forbidden("View only. Editor access is required to change this order.");
    return card;
  }
  if (!(user.permissions || []).includes("edit_cards")) {
    throw forbidden("Missing required permission(s): edit_cards");
  }
  return card;
}

/** True when this Supabase user was created as a client's team member, not the account owner. */
export function isTeamMemberMeta(meta) {
  return meta?.team_member === true || meta?.team_member === "true";
}

/** Admin getUserById payloads differ slightly across client versions. */
export function authUserRecord(data) {
  if (!data) return null;
  if (data.user && (data.user.id || data.user.user_metadata || data.user.email)) return data.user;
  if (data.id || data.user_metadata || data.email) return data;
  return null;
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
