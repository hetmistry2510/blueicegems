// =============================================================
// Gateway of Diamonds - backend entrypoint
// Fastify HTTP server with Supabase, DO Spaces, Resend wired in.
// Deployed to DigitalOcean App Platform.
// =============================================================
import Fastify from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import staticPlugin from "@fastify/static";
import path from "path";

import config from "./config.js";
import { authPlugin } from "./middleware/auth.js";

import filesRoutes         from "./routes/files.js";
import invoicesRoutes      from "./routes/invoices.js";
import clientsRoutes       from "./routes/clients.js";
import boardsRoutes        from "./routes/boards.js";
import cardsRoutes         from "./routes/cards.js";
import catalogRoutes       from "./routes/catalog.js";
import teamRoutes          from "./routes/team.js";
import todosRoutes         from "./routes/todos.js";
import notificationsRoutes from "./routes/notifications.js";
import paymentsRoutes      from "./routes/payments.js";
import automationsRoutes   from "./routes/automations.js";
import reportsRoutes       from "./routes/reports.js";
import activityRoutes      from "./routes/activity.js";
import bootstrapRoutes     from "./routes/bootstrap.js";
import meRoutes            from "./routes/me.js";
import commerceRoutes      from "./routes/commerce.js";
import floorRoutes         from "./routes/floor.js";
import attendanceRoutes    from "./routes/attendance.js";
import translateRoutes     from "./routes/translate.js";
import { startSchedulers } from "./services/scheduler.js";

const fastify = Fastify({
  logger: config.isProd
    ? true
    : { transport: { target: "pino-pretty", options: { colorize: true } } },
  trustProxy: true, // we're behind DO App Platform's proxy
  bodyLimit: config.spaces.maxUploadBytes + 1024 * 1024, // upload + headroom
});

await fastify.register(cors, {
  origin: config.corsOrigins.length ? config.corsOrigins : true,
  credentials: true,
});

await fastify.register(multipart, {
  limits: {
    fileSize: config.spaces.maxUploadBytes,
    files: 10,
  },
});

// Serve local uploads folder for development fallback storage
try {
  await fastify.register(staticPlugin, {
    root: path.join(process.cwd(), "uploads"),
    prefix: "/uploads/",
    wildcard: true,
  });
  fastify.log.info('Registered static /uploads route for local file fallbacks');
} catch (e) {
  fastify.log.warn('Could not register @fastify/static; uploaded local fallbacks may not be served:', e?.message ?? e);
}

// Keep the raw JSON body on the request for handlers that need the exact bytes.
fastify.removeContentTypeParser("application/json");
fastify.addContentTypeParser(/^application\/json($|;)/, { parseAs: "buffer" }, (req, body, done) => {
  req.rawBody = body;
  if (!body || body.length === 0) { done(null, {}); return; }
  try { done(null, JSON.parse(body.toString("utf8"))); }
  catch (err) { err.statusCode = 400; done(err); }
});

// Auth: every protected route uses `request.requireAuth()` from this plugin
await fastify.register(authPlugin);

// ---- Routes ----
fastify.get("/", async () => ({
  service: "Gateway of Diamonds API",
  status: "ok",
  env: config.env,
  version: "1.0.0",
}));

// Health check - used by DO App Platform's health probe
fastify.get("/health", async () => ({
  ok: true,
  uptime: process.uptime(),
  timestamp: new Date().toISOString(),
}));

await fastify.register(filesRoutes,         { prefix: "/api/files" });
await fastify.register(invoicesRoutes,      { prefix: "/api/invoices" });
await fastify.register(paymentsRoutes,      { prefix: "/api/payments" });
await fastify.register(clientsRoutes,       { prefix: "/api/clients" });
await fastify.register(boardsRoutes,        { prefix: "/api/boards" });
await fastify.register(cardsRoutes,         { prefix: "/api/cards" });
await fastify.register(catalogRoutes,       { prefix: "/api/catalog" });
await fastify.register(teamRoutes,          { prefix: "/api/team" });
await fastify.register(todosRoutes,         { prefix: "/api/todos" });
await fastify.register(notificationsRoutes, { prefix: "/api/notifications" });
await fastify.register(automationsRoutes,   { prefix: "/api/automations" });
await fastify.register(reportsRoutes,       { prefix: "/api/reports" });
await fastify.register(activityRoutes,      { prefix: "/api/activity" });
await fastify.register(bootstrapRoutes,     { prefix: "/api/bootstrap" });
await fastify.register(meRoutes,            { prefix: "/api" });
await fastify.register(commerceRoutes);
await fastify.register(floorRoutes);
await fastify.register(attendanceRoutes, { prefix: "/api/attendance" });
await fastify.register(translateRoutes,  { prefix: "/api/translate" });

// Database and schema errors used to reach the screen as raw SQL.
// Keep the real message in the log and send a short one to the browser.
function clientError(err) {
  const code = String(err?.code || "");
  const message = String(err?.message || "");
  const isZod = err?.name === "ZodError" || Array.isArray(err?.issues);
  const isDb = /^[0-9A-Z]{5}$/.test(code)
    || /^PGRST/.test(code)
    || /violates |invalid input syntax|column |relation |Could not find the/i.test(message);
  if (isZod || isDb) {
    return { status: 400, code: "bad_request", message: "That could not be saved. Check the fields and try again." };
  }
  const status = err?.statusCode ?? 500;
  const safe = message && message.length < 300 ? message : "Something went wrong. Please try again.";
  return { status, code: code || "internal_error", message: safe };
}

// ---- Error handler ----
fastify.setErrorHandler((err, req, reply) => {
  req.log.error({ err }, "request failed");
  const pub = clientError(err);
  reply.status(pub.status).send({
    error: pub.code,
    message: pub.message,
    ...(config.isProd ? {} : { stack: err.stack }),
  });
});

// ---- Start ----
try {
  await fastify.listen({ port: config.port, host: "0.0.0.0" });
  fastify.log.info(`✓ Gateway of Diamonds API listening on :${config.port}`);
  startSchedulers(fastify.log);
} catch (err) {
  fastify.log.error(err);
  process.exit(1);
}

// Graceful shutdown
for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, async () => {
    fastify.log.info(`Received ${sig}, shutting down…`);
    await fastify.close();
    process.exit(0);
  });
}