// =============================================================
// Centralized config loader. Validates required env vars at boot.
// =============================================================
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const srcDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(srcDir, "../.env") });
dotenv.config({ path: path.join(srcDir, "../../.env") });

function required(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`[config] Missing required env var: ${name}`);
    process.exit(1);
  }
  return v;
}

function optional(name, defaultValue) {
  return process.env[name] ?? defaultValue;
}

function brand(value, fallback) {
  const text = String(value ?? "").trim();
  if (!text) return fallback;
  if (/^(aurum(\s+erp)?|gateway of diamonds)$/i.test(text)) return "Blueice Gems";
  return text;
}

export const config = {
  env: optional("NODE_ENV", "development"),
  port: parseInt(optional("PORT", "8080"), 10),
  corsOrigins: optional("CORS_ORIGINS", "").split(",").map(s => s.trim()).filter(Boolean),

  supabase: {
    url: required("SUPABASE_URL"),
    anonKey: required("SUPABASE_ANON_KEY"),
    serviceKey: required("SUPABASE_SERVICE_KEY"),
  },

  spaces: {
    endpoint: required("DO_SPACES_ENDPOINT"),
    region: required("DO_SPACES_REGION"),
    bucket: required("DO_SPACES_BUCKET"),
    accessKey: required("DO_SPACES_ACCESS_KEY"),
    secretKey: required("DO_SPACES_SECRET_KEY"),
    cdnUrl: optional("DO_SPACES_CDN_URL", ""),
    maxUploadBytes: parseInt(optional("MAX_UPLOAD_BYTES", "26214400"), 10),
  },

  email: {
    apiKey: required("RESEND_API_KEY"),
    from: required("EMAIL_FROM"),
    replyTo: optional("EMAIL_REPLY_TO", ""),
  },

  publicAppUrl: optional("PUBLIC_APP_URL", ""),

  razorpay: {
    keyId: optional("RAZORPAY_KEY_ID", optional("NEXT_PUBLIC_RAZORPAY_KEY_ID", "")).trim(),
    keySecret: optional("RAZORPAY_KEY_SECRET", "").trim(),
    webhookSecret: optional("RAZORPAY_WEBHOOK_SECRET", "").trim(),
  },

  // Firebase service account JSON (raw or base64) for phone push. Empty = in-app only.
  fcm: {
    serviceAccount: optional("FCM_SERVICE_ACCOUNT", "").trim(),
  },

  goldapi: {
    key: optional("GOLDAPI_API_KEY", "").trim(),
  },

  openai: {
    apiKey: optional("OPENAI_API_KEY", "").trim(),
    model: optional("OPENAI_MODEL", "gpt-4o-mini").trim(),
  },

  // Google AI Studio key. Used for translation before OpenAI when both are set.
  gemini: {
    apiKey: optional("GEMINI_API_KEY", "").trim(),
    model: optional("GEMINI_MODEL", "gemini-flash-latest").trim(),
  },

  company: {
    name: brand(optional("COMPANY_NAME", ""), "Blueice Gems"),
    address: optional("COMPANY_ADDRESS", ""),
    phone: optional("COMPANY_PHONE", ""),
    email: optional("COMPANY_EMAIL", ""),
    bankName: optional("COMPANY_BANK_NAME", ""),
    accountName: brand(optional("COMPANY_ACCOUNT_NAME", ""), ""),
    accountNumber: optional("COMPANY_ACCOUNT_NUMBER", ""),
    zelle: optional("COMPANY_ZELLE", ""),
    achRouting: optional("COMPANY_ACH_ROUTING", ""),
    wireRouting: optional("COMPANY_WIRE_ROUTING", ""),
    terms: optional("COMPANY_INVOICE_TERMS", ""),
  },

  isProd: optional("NODE_ENV") === "production",
  devAllowUnauth: optional("DEV_ALLOW_UNAUTH", "false") === "true",
};

export default config;
