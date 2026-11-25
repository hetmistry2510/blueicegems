// Phone push through Firebase Cloud Messaging (HTTP v1).
import { createSign } from "node:crypto";
import config from "../config.js";
import { serviceClient } from "../supabase.js";
import { isMissingSchema } from "./db.js";

export const ANDROID_CHANNEL_ID = "alerts";

function readServiceAccount() {
  const raw = config.fcm.serviceAccount;
  if (!raw) return null;
  try {
    const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const json = JSON.parse(text);
    if (!json.project_id || !json.client_email || !json.private_key) throw new Error("missing fields");
    return json;
  } catch (err) {
    console.warn("[push] FCM_SERVICE_ACCOUNT is not a valid service account:", err.message);
    return null;
  }
}

const account = readServiceAccount();
let cachedToken = null;

export function pushConfigured() {
  return !!account;
}

function base64url(value) {
  return Buffer.from(value).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function accessToken() {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.value;
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = base64url(signer.sign(account.private_key));

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${signature}`,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) throw new Error(`FCM auth failed: ${json.error_description || res.status}`);
  cachedToken = { value: json.access_token, expiresAt: Date.now() + (json.expires_in - 120) * 1000 };
  return cachedToken.value;
}

async function sendOne(token, bearer, { title, body, data }) {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        token,
        notification: { title, body },
        data,
        android: {
          priority: "HIGH",
          notification: { channel_id: ANDROID_CHANNEL_ID, sound: "default", default_vibrate_timings: true },
        },
      },
    }),
  });
  if (res.ok) return { ok: true };
  const json = await res.json().catch(() => ({}));
  const code = json?.error?.details?.find(d => d.errorCode)?.errorCode || json?.error?.status || "";
  const dead = res.status === 404 || code === "UNREGISTERED" || code === "INVALID_ARGUMENT";
  return { ok: false, dead, reason: json?.error?.message || `HTTP ${res.status}` };
}

// Never throws: a failed push must not fail the request that caused it.
export async function pushToUsers(userIds, { title, body, data = {} }) {
  if (!account || !userIds?.length) return;
  try {
    const { data: devices, error } = await serviceClient.from("push_devices")
      .select("token").in("user_id", [...new Set(userIds)]);
    if (error) {
      if (!isMissingSchema(error)) console.warn("[push] device lookup failed:", error.message);
      return;
    }
    if (!devices?.length) return;
    const bearer = await accessToken();
    const payload = {
      title: title || config.company.name,
      body: String(body || "").slice(0, 500),
      data: Object.fromEntries(Object.entries(data).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])),
    };
    const results = await Promise.all(devices.map(d => sendOne(d.token, bearer, payload).then(r => ({ ...r, token: d.token }))));
    const dead = results.filter(r => r.dead).map(r => r.token);
    if (dead.length) await serviceClient.from("push_devices").delete().in("token", dead);
    results.filter(r => !r.ok && !r.dead).forEach(r => console.warn("[push] send failed:", r.reason));
  } catch (err) {
    console.warn("[push] failed:", err.message);
  }
}
