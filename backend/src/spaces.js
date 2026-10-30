// =============================================================
// DigitalOcean Spaces - S3-compatible object storage
// Used for: catalog images, card cover art, attachments, voice notes, invoice PDFs
// =============================================================
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { NodeHttpHandler } from "@smithy/node-http-handler";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import config from "./config.js";

// S3 client pointed at DO Spaces. forcePathStyle stays false because
// Spaces uses virtual-hosted-style URLs (bucket.endpoint), like AWS S3.
// No timeouts here used to leave a dead or slow Spaces host sitting on
// the OS TCP timeout (about two minutes on Windows) before the photo
// could be saved. Fail that connection in a few seconds instead.
export const spaces = new S3Client({
  region: config.spaces.region,
  endpoint: config.spaces.endpoint,
  credentials: {
    accessKeyId: config.spaces.accessKey,
    secretAccessKey: config.spaces.secretKey,
  },
  forcePathStyle: false,
  maxAttempts: 2,
  requestHandler: new NodeHttpHandler({
    connectionTimeout: 2500,
    requestTimeout: 12000,
    throwOnRequestTimeout: true,
  }),
});

// Mime-types we allow. Reject anything else.
const ALLOWED_MIME = new Set([
  // Images
  "image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif",
  // Documents
  "application/pdf",
  // CAD / 3D
  "application/octet-stream", // .stl, .obj, etc. - also covers many CAD exports
  "model/stl",
  // Audio (voice notes)
  "audio/mpeg", "audio/mp4", "audio/ogg", "audio/wav", "audio/webm", "audio/m4a", "audio/x-m4a",
  // Office / spreadsheets (Excel, Word) for invoices/exports
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

/**
 * Generate a unique object key for a file.
 * Layout: {ownerType}/{ownerId}/{yyyy}/{mm}/{uuid}{ext}
 * e.g.  card/DES-101/2026/05/4a8c.../voice-note.m4a
 */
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

/**
 * Upload a buffer/stream to DO Spaces.
 *
 * @param {object} opts
 * @param {string} opts.key       Object key (use buildObjectKey)
 * @param {Buffer|Uint8Array|ReadableStream} opts.body
 * @param {string} opts.contentType
 * @param {"public-read"|"private"} [opts.acl="private"]  Public files use CDN URL, private use signed URLs.
 * @param {object} [opts.metadata] Optional user-defined metadata
 */
// After Spaces fails to connect, don't make every later photo pay that
// wait again. Local dev falls back to disk; this only skips the dead host.
let spacesUnusableUntil = 0;

export async function uploadObject({ key, body, contentType, acl = "private", metadata }) {
  if (!ALLOWED_MIME.has(contentType)) {
    const e = new Error(`File type not allowed: ${contentType}`);
    e.statusCode = 415;
    e.code = "unsupported_media_type";
    throw e;
  }
  if (!config.isProd && Date.now() < spacesUnusableUntil) {
    const e = new Error("Spaces skipped after a recent timeout");
    e.code = "spaces_unavailable";
    throw e;
  }
  try {
    await spaces.send(new PutObjectCommand({
      Bucket: config.spaces.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      ACL: acl,
      Metadata: metadata,
      // Cache hint for images served via CDN
      CacheControl: acl === "public-read" ? "public, max-age=2592000, immutable" : "private, max-age=0",
    }));
  } catch (err) {
    const detail = `${err?.name || ""} ${err?.code || ""} ${err?.message || ""}`;
    if (!config.isProd && /timeout|aborted|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|spaces_unavailable/i.test(detail)) {
      spacesUnusableUntil = Date.now() + 10 * 60 * 1000;
    }
    throw err;
  }
  return {
    bucket: config.spaces.bucket,
    key,
    acl,
    publicUrl: acl === "public-read" ? publicUrlFor(key) : null,
  };
}

/** Build the CDN URL for a public object. */
export function publicUrlFor(key) {
  if (config.spaces.cdnUrl) return `${config.spaces.cdnUrl}/${key}`;
  const host = config.spaces.endpoint.replace(/^https?:\/\//, "");
  return `https://${config.spaces.bucket}.${host}/${key}`;
}

const LOCAL_KEY_PREFIX = "local:";

/** Object key for a file kept on this server when Spaces is unavailable. */
export function localObjectKey(relativePath) {
  return LOCAL_KEY_PREFIX + String(relativePath || "").replace(/^\/+/, "");
}

export function isLocalObjectKey(key) {
  return typeof key === "string" && key.startsWith(LOCAL_KEY_PREFIX);
}

/** Bytes for a stored object. Local uploads are read from disk; Spaces objects are read with our own key. */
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
  const res = await spaces.send(new GetObjectCommand({ Bucket: config.spaces.bucket, Key: key }));
  const bytes = await res.Body.transformToByteArray();
  return Buffer.from(bytes);
}

/** Absolute URL for a locally stored file. Null when the key lives in Spaces. */
export function localFileUrl(key, origin) {
  if (!isLocalObjectKey(key)) return null;
  const rel = key.slice(LOCAL_KEY_PREFIX.length).replace(/^\/+/, "");
  const base = String(origin || "").replace(/\/$/, "");
  return `${base}/uploads/${rel}`;
}

// Cache signed URLs in memory so repeated requests don't regenerate HMAC signatures
const SIGNED_URL_CACHE = new Map();

/** Get a time-limited signed URL for downloading a private object (defaults to 24h validity). */
export async function getSignedDownloadUrl(key, { expiresInSeconds = 86400 } = {}) {
  const now = Date.now();
  const cached = SIGNED_URL_CACHE.get(key);
  if (cached && cached.expiresAt > now + 3600000) {
    return cached.url;
  }
  const cmd = new GetObjectCommand({ Bucket: config.spaces.bucket, Key: key });
  const url = await getSignedUrl(spaces, cmd, { expiresIn: expiresInSeconds });
  SIGNED_URL_CACHE.set(key, { url, expiresAt: now + expiresInSeconds * 1000 });
  return url;
}

/** Get a time-limited signed URL for direct browser uploads (bypasses backend). */
export async function getSignedUploadUrl({ key, contentType, expiresInSeconds = 600 }) {
  if (!ALLOWED_MIME.has(contentType)) {
    const e = new Error(`File type not allowed: ${contentType}`);
    e.statusCode = 415;
    throw e;
  }
  const cmd = new PutObjectCommand({
    Bucket: config.spaces.bucket,
    Key: key,
    ContentType: contentType,
    ACL: "private",
  });
  return getSignedUrl(spaces, cmd, { expiresIn: expiresInSeconds });
}

export async function deleteObject(key) {
  await spaces.send(new DeleteObjectCommand({
    Bucket: config.spaces.bucket,
    Key: key,
  }));
}

export async function objectExists(key) {
  try {
    await spaces.send(new HeadObjectCommand({ Bucket: config.spaces.bucket, Key: key }));
    return true;
  } catch (err) {
    if (err?.$metadata?.httpStatusCode === 404) return false;
    throw err;
  }
}
