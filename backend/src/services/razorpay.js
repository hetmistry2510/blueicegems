// Razorpay orders and payment confirmation. The key id may be public.
// The key secret stays on the server and is used to open an order and
// to check the signature Razorpay returns after a payment.
import { createHmac, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function verifyPaymentSignature({ orderId, paymentId, signature, secret }) {
  const expected = createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
  return safeEqual(expected, signature);
}

export function verifyWebhookSignature({ body, signature, secret }) {
  const expected = createHmac("sha256", secret).update(body).digest("hex");
  return safeEqual(expected, signature);
}

function safeEqual(expected, signature) {
  const a = Buffer.from(String(expected || ""));
  const b = Buffer.from(String(signature || ""));
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

export async function createOrder({ amountMajor, currency, receipt, notes }) {
  const { keyId, keySecret } = await keys();
  const amount = Math.round(Number(amountMajor) * 100);
  if (!Number.isFinite(amount) || amount < 100) {
    const e = new Error("Razorpay needs an amount of at least 1.00");
    e.statusCode = 400;
    throw e;
  }
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: basic(keyId, keySecret),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount,
      currency: currency || "USD",
      receipt: String(receipt || "").slice(0, 40),
      notes: notes || {},
      payment_capture: 1,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(json?.error?.description || `Razorpay ${res.status}`);
    e.statusCode = 502;
    throw e;
  }
  return { id: json.id, amount: json.amount, currency: json.currency, keyId };
}

export async function fetchOrder(orderId) {
  const { keyId, keySecret } = await keys();
  const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {
    headers: { Authorization: basic(keyId, keySecret) },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(json?.error?.description || `Razorpay ${res.status}`);
    e.statusCode = 502;
    throw e;
  }
  return json;
}

export async function fetchPayment(paymentId) {
  const { keyId, keySecret } = await keys();
  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: basic(keyId, keySecret) },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(json?.error?.description || `Razorpay ${res.status}`);
    e.statusCode = 502;
    throw e;
  }
  return json;
}

function envValue(file, name) {
  if (!fs.existsSync(file)) return "";
  const text = fs.readFileSync(file, "utf8");
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    if (line.slice(0, eq).trim() !== name) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    return value.trim();
  }
  return "";
}

async function keys() {
  const { default: config } = await import("../config.js");
  const here = path.dirname(fileURLToPath(import.meta.url));
  const files = [path.join(here, "../../.env"), path.join(here, "../.env")];
  const pick = (name) => {
    for (const file of files) {
      const value = envValue(file, name);
      if (value) return value;
    }
    return "";
  };
  const keyId = pick("RAZORPAY_KEY_ID") || pick("NEXT_PUBLIC_RAZORPAY_KEY_ID") || config.razorpay.keyId;
  const keySecret = pick("RAZORPAY_KEY_SECRET") || config.razorpay.keySecret;
  if (!keyId || !keySecret) {
    const e = new Error("Add RAZORPAY_KEY_SECRET from Razorpay → API Keys, next to the Key Id, then restart the API.");
    e.statusCode = 400;
    throw e;
  }
  return { keyId, keySecret };
}

function basic(keyId, keySecret) {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
}
