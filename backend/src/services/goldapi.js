// Live gold and silver spot from GoldAPI.io. The key stays on the server.
// The free plan is 250 requests a month, so a saved row for today is enough.
const BASE = "https://www.goldapi.io/api/price";

const SYMBOL = { gold: "XAU", silver: "XAG" };
const SETTLED = new Set(["goldapi", "cached"]);

export function spotSettledToday(row, today) {
  if (!row || !SETTLED.has(row.source)) return false;
  return String(row.as_of).slice(0, 10) === String(today);
}

export function isQuotaError(err) {
  if (Number(err?.statusCode) === 429) return true;
  return /limit|quota|exceed|credit|run out/i.test(String(err?.message || ""));
}

export function isAuthError(err) {
  const code = Number(err?.statusCode);
  return (code === 401 || code === 403) && !isQuotaError(err);
}

export function readSpot(payload, metal) {
  const price = Number(payload?.price);
  if (!Number.isFinite(price) || price <= 0) {
    const e = new Error("GoldAPI did not return a spot price");
    e.statusCode = 502;
    throw e;
  }
  return {
    metal,
    usdPerOz: Math.round(price * 10000) / 10000,
    quotedAt: payload.datetime || null,
    bid: Number(payload.bid) || null,
    ask: Number(payload.ask) || null,
  };
}

export async function fetchSpot(metal, apiKey) {
  const symbol = SYMBOL[metal];
  if (!symbol) {
    const e = new Error("Spot price is available for gold and silver");
    e.statusCode = 400;
    throw e;
  }
  if (!apiKey) {
    const e = new Error("Add GOLDAPI_API_KEY to the server .env and restart the API.");
    e.statusCode = 503;
    throw e;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${BASE}/${symbol}/USD?melt_price=false&currency_info=false`, {
      headers: { "x-access-token": apiKey, Accept: "application/json" },
      signal: ctrl.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.error) {
      const e = new Error(json?.error || json?.message || `GoldAPI ${res.status}`);
      if (res.status === 429 || isQuotaError({ statusCode: res.status, message: e.message })) e.statusCode = 429;
      else if (res.status === 401 || res.status === 403) e.statusCode = res.status;
      else e.statusCode = 502;
      throw e;
    }
    return readSpot(json, metal);
  } catch (err) {
    if (err.name === "AbortError") {
      const e = new Error("GoldAPI took too long to answer");
      e.statusCode = 504;
      throw e;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
