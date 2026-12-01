// Vercel serverless entry — wraps the Fastify app for all /api, /health, /uploads
import { buildApp } from "../backend/src/app.js";

let appPromise;

async function getApp() {
  if (!appPromise) {
    appPromise = buildApp().then(async (app) => {
      await app.ready();
      return app;
    });
  }
  return appPromise;
}

export default async function handler(req, res) {
  const app = await getApp();
  app.server.emit("request", req, res);
}
