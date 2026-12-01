// =============================================================
// Supabase Storage - file uploads for catalog, cards, voice, PDFs
// (Replaces DigitalOcean Spaces. Same helpers so routes stay unchanged.)
// =============================================================
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import config from "./config.js";
import { serviceClient } from "./supabase.js";

const bucket = () => config.storage.bucket;

const ALLOWED_MIME = new Set([
  "image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif",
  "application/pdf",
  "application/octet-stream",
  "model/stl",
  "audio/mpeg", "audio/mp4", "audio/ogg", "audio/wav", "audio/webm", "audio/m4a", "audio/x-m4a",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export function buildObjectKey({ ownerType, ownerId, filename }) {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const ext = path.extname(filename || "").toLowerCase() || "";
  const safeName = path.basename(filename || "file", ext)
    .replace(/[^a-z0-9_-]+/gi, "_")
    .slice(0, 40);
  const id = randomUUID();
  return `${ownerType}/${ownerId}/${yyyy}/${mm}/${id}-${safeName}${ext}`;
}

let storageUnusableUntil = 0;

export async function uploadObject({ key, body, contentType, acl = "private" }) {
  if (!ALLOWED_MIME.has(contentType)) {
    const e = new Error(`File type not allowed: ${contentType}`);
    e.statusCode = 415;
    e.code = "unsupported_media_type";
    throw e;
  }
  if (!config.isProd && Date.now() < storageUnusableUntil) {
    const e = new Error("Storage skipped after a recent failure");
    e.code = "spaces_unavailable";
    throw e;
  }

  const payload = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const { error } = await serviceClient.storage.from(bucket()).upload(key, payload, {
    contentType,
    upsert: true,
    cacheControl: acl === "public-read" ? "2592000" : "0",
  });

  if (error) {
    const detail = `${error.message || ""} ${error.name || ""}`;
    if (!config.isProd && /timeout|fetch failed|ECONN|ENOTFOUND|Bucket not found|not found/i.test(detail)) {
      storageUnusableUntil = Date.now() + 10 * 60 * 1000;
    }
    const err = new Error(error.message || "Storage upload failed");
    err.code = error.name || "storage_error";
    throw err;
  }

  return {
    bucket: bucket(),
    key,
    acl,
    publicUrl: acl === "public-read" ? publicUrlFor(key) : null,
  };
}

/** Public object URL (works when the Supabase bucket is public). */
export function publicUrlFor(key) {
  const { data } = serviceClient.storage.from(bucket()).getPublicUrl(key);
  return data?.publicUrl || null;
}

const LOCAL_KEY_PREFIX = "local:";

export function localObjectKey(relativePath) {
  return LOCAL_KEY_PREFIX + String(relativePath || "").replace(/^\/+/, "");
}

export function isLocalObjectKey(key) {
  return typeof key === "string" && key.startsWith(LOCAL_KEY_PREFIX);
}

export async function readObjectBuffer(key) {
  if (!key) return null;
  if (isLocalObjectKey(key)) {
    const rel = key.slice(LOCAL_KEY_PREFIX.length).replace(/^\/+/, "");
    const root = path.resolve(process.cwd(), "uploads");
    const full = path.resolve(root, rel);
    const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
    if (full !== root && !full.startsWith(rootWithSep)) return null;
    try {
      return fs.readFileSync(full);
    } catch {
      return null;
    }
  }
  const { data, error } = await serviceClient.storage.from(bucket()).download(key);
  if (error || !data) return null;
  const bytes = await data.arrayBuffer();
  return Buffer.from(bytes);
}

export function localFileUrl(key, origin) {
  if (!isLocalObjectKey(key)) return null;
  const rel = key.slice(LOCAL_KEY_PREFIX.length).replace(/^\/+/, "");
  const base = String(origin || "").replace(/\/$/, "");
  return `${base}/uploads/${rel}`;
}

const SIGNED_URL_CACHE = new Map();

export async function getSignedDownloadUrl(key, { expiresInSeconds = 86400 } = {}) {
  const now = Date.now();
  const cached = SIGNED_URL_CACHE.get(key);
  if (cached && cached.expiresAt > now + 3600000) {
    return cached.url;
  }
  const { data, error } = await serviceClient.storage
    .from(bucket())
    .createSignedUrl(key, expiresInSeconds);
  if (error) throw error;
  const url = data.signedUrl;
  SIGNED_URL_CACHE.set(key, { url, expiresAt: now + expiresInSeconds * 1000 });
  return url;
}

export async function getSignedUploadUrl({ key, contentType, expiresInSeconds = 600 }) {
  if (!ALLOWED_MIME.has(contentType)) {
    const e = new Error(`File type not allowed: ${contentType}`);
    e.statusCode = 415;
    throw e;
  }
  const { data, error } = await serviceClient.storage
    .from(bucket())
    .createSignedUploadUrl(key);
  if (error) throw error;
  return data.signedUrl;
}

export async function deleteObject(key) {
  const { error } = await serviceClient.storage.from(bucket()).remove([key]);
  if (error) throw error;
}

export async function objectExists(key) {
  const dir = key.includes("/") ? key.slice(0, key.lastIndexOf("/")) : "";
  const name = key.includes("/") ? key.slice(key.lastIndexOf("/") + 1) : key;
  const { data, error } = await serviceClient.storage.from(bucket()).list(dir, {
    search: name,
    limit: 100,
  });
  if (error) throw error;
  return (data || []).some((f) => f.name === name);
}

// Kept for older imports that expected an S3 client export.
export const spaces = null;
