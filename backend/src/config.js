// =============================================================
// Centralized config loader. Validates required env vars at boot.
// =============================================================
import "dotenv/config";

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

  isProd: optional("NODE_ENV") === "production",
  devAllowUnauth: optional("DEV_ALLOW_UNAUTH", "false") === "true",
};

export default config;
