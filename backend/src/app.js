// =============================================================
// Fastify app factory — used by local server and Vercel serverless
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
import { runScheduledJobs } from "./services/scheduler.js";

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

export async function buildApp() {
  const fastify = Fastify({
    logger: config.isProd
      ? true
      : { transport: { target: "pino-pretty", options: { colorize: true } } },
    trustProxy: true,
    bodyLimit: config.storage.maxUploadBytes + 1024 * 1024,
  });

  await fastify.register(cors, {
    origin: config.corsOrigins.length ? config.corsOrigins : true,
    credentials: true,
  });

  await fastify.register(multipart, {
    limits: {
      fileSize: config.storage.maxUploadBytes,
      files: 10,
    },
  });

  try {
    await fastify.register(staticPlugin, {
      root: path.join(process.cwd(), "uploads"),
      prefix: "/uploads/",
      wildcard: true,
    });
  } catch (e) {
    fastify.log.warn("Could not register @fastify/static:", e?.message ?? e);
  }

  fastify.removeContentTypeParser("application/json");
  fastify.addContentTypeParser(/^application\/json($|;)/, { parseAs: "buffer" }, (req, body, done) => {
    req.rawBody = body;
    if (!body || body.length === 0) { done(null, {}); return; }
    try { done(null, JSON.parse(body.toString("utf8"))); }
    catch (err) { err.statusCode = 400; done(err); }
  });

  await fastify.register(authPlugin);

  fastify.get("/", async () => ({
    service: "Blueice Gems API",
    status: "ok",
    env: config.env,
    version: "1.0.0",
  }));

  const health = async () => ({
    ok: true,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
  fastify.get("/health", health);
  fastify.get("/api/health", health);

  // Vercel Cron → every 15 minutes (Pro). Protect with CRON_SECRET when set.
  fastify.get("/api/cron/tick", async (req, reply) => {
    const secret = process.env.CRON_SECRET || "";
    const auth = String(req.headers.authorization || "");
    const isVercelCron = req.headers["x-vercel-cron"] === "1";
    if (secret && auth !== `Bearer ${secret}` && !isVercelCron) {
      return reply.code(401).send({ error: "unauthorized" });
    }
    await runScheduledJobs(fastify.log);
    return { ok: true, ranAt: new Date().toISOString() };
  });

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

  fastify.setErrorHandler((err, req, reply) => {
    req.log.error({ err }, "request failed");
    const pub = clientError(err);
    reply.status(pub.status).send({
      error: pub.code,
      message: pub.message,
      ...(config.isProd ? {} : { stack: err.stack }),
    });
  });

  return fastify;
}

export default buildApp;
