// =============================================================
// Blueice Gems - local / Docker entrypoint
// On Vercel, api/[[...path]].js uses buildApp() instead.
// =============================================================
import config from "./config.js";
import { buildApp } from "./app.js";
import { startSchedulers } from "./services/scheduler.js";

const fastify = await buildApp();

try {
  await fastify.listen({ port: config.port, host: "0.0.0.0" });
  fastify.log.info(`✓ Blueice Gems API listening on :${config.port}`);
  startSchedulers(fastify.log);
} catch (err) {
  fastify.log.error(err);
  process.exit(1);
}

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, async () => {
    fastify.log.info(`Received ${sig}, shutting down…`);
    await fastify.close();
    process.exit(0);
  });
}
