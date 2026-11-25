import { translateText, translationEnabled, translationProvider } from "../services/translate.js";

const MAX_CHARS = 4000;

export default async function translateRoutes(fastify) {
  fastify.get("/status", async (req) => {
    req.requireAuth();
    return { enabled: translationEnabled(), provider: translationProvider() };
  });

  fastify.post("/", async (req, reply) => {
    req.requireAuth();
    const { text, to = "Hindi" } = req.body || {};
    if (!text || typeof text !== "string") {
      return reply.code(400).send({ error: "text is required" });
    }
    if (text.length > MAX_CHARS) {
      return reply.code(400).send({ error: `text must be under ${MAX_CHARS} characters` });
    }
    return { text: await translateText(text, String(to)) };
  });
}
