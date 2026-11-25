// =============================================================
// English -> Hindi (or other language) translation via Gemini
// (Google AI Studio) or OpenAI. Both accept the OpenAI chat format.
// =============================================================
import config from "../config.js";

const GLOSSARY = `Use simple, natural business Hindi that Indian jewelers speak, not textbook Hindi.
Write common trade words as English in Devanagari: Order=ऑर्डर, Invoice=बिल, Design=डिज़ाइन,
Carat=कैरेट, Hallmark=हॉलमार्क, Diamond=डायमंड, Client=क्लाइंट, Payment=पेमेंट.
Gold=सोना, Silver=चाँदी, Ring=अंगूठी, Necklace=हार, Earrings=झुमके.
Keep numbers, ₹ amounts, weights, sizes, person names, SKUs and codes exactly as given.`;

const cache = new Map();
const MAX_CACHE = 2000;

// Tried in order when a model is overloaded (503), rate limited (429) or retired (404).
const GEMINI_FALLBACKS = ["gemini-flash-lite-latest", "gemini-3.5-flash", "gemini-2.5-flash-lite"];
const RETRY_STATUSES = new Set([404, 429, 500, 503]);

function provider() {
  if (config.gemini.apiKey) {
    return {
      name: "Gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      apiKey: config.gemini.apiKey,
      models: [...new Set([config.gemini.model, ...GEMINI_FALLBACKS])],
    };
  }
  if (config.openai.apiKey) {
    return {
      name: "OpenAI",
      url: "https://api.openai.com/v1/chat/completions",
      apiKey: config.openai.apiKey,
      models: [config.openai.model],
    };
  }
  return null;
}

export function translationEnabled() {
  return Boolean(provider());
}

export function translationProvider() {
  return provider()?.name || null;
}

export async function translateText(text, to = "Hindi") {
  const input = String(text ?? "").trim();
  if (!input) return "";

  const key = `${to}\u0000${input}`;
  if (cache.has(key)) return cache.get(key);

  const p = provider();
  if (!p) {
    const err = new Error("Translation is not configured. Add GEMINI_API_KEY or OPENAI_API_KEY to backend/.env.");
    err.statusCode = 503;
    throw err;
  }

  let res;
  for (const model of p.models) {
    res = await fetch(p.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${p.apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content: `Translate the user's text to ${to}. ${GLOSSARY} Reply with only the translation, nothing else.`,
          },
          { role: "user", content: input },
        ],
      }),
    });
    if (res.ok || !RETRY_STATUSES.has(res.status)) break;
  }

  if (!res.ok) {
    const busy = res.status === 429 || res.status === 503;
    const detail = await res.text().catch(() => "");
    const err = new Error(busy
      ? `${p.name} is busy right now. Please try again in a minute.`
      : `${p.name} error ${res.status}: ${detail.slice(0, 200)}`);
    err.statusCode = busy ? 503 : 502;
    throw err;
  }

  const data = await res.json();
  const out = String(data?.choices?.[0]?.message?.content ?? "").trim();

  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(key, out);
  return out;
}
