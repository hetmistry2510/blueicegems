// Piece pricing from a rate you type, or the spot saved from GoldAPI.
// Free plan: 250 requests a month. Gold and silver are two calls, so this
// asks once per day and then reuses the saved rows. A failed day is not
// retried, because retries are what use up the allowance and break pricing.
import { serviceClient } from "../supabase.js";
import config from "../config.js";
import { isMissingSchema, schemaHint } from "./db.js";
import { fetchSpot, isAuthError, isQuotaError, spotSettledToday } from "./goldapi.js";
import { pricePiece } from "./metal-price.js";

export { pricePiece };

const FALLBACK = { gold: 3996, silver: 54 };
const QUOTA_WARNING = "GoldAPI monthly limit is used up. Showing the last saved spot until tomorrow.";
const DAY_WARNING = "GoldAPI could not be reached. Showing the last saved spot.";

let inflight = null;
let attemptedDay = null;
let lastWarning = null;
let memoryRates = [];

export async function latestRates() {
  const { data, error } = await serviceClient.from("metal_rates")
    .select("*")
    .order("as_of", { ascending: false })
    .limit(14);
  if (error) {
    if (isMissingSchema(error)) return [];
    throw error;
  }
  const latest = {};
  for (const row of data || []) {
    if (!latest[row.metal]) latest[row.metal] = row;
  }
  return Object.values(latest);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function withFallback(rows) {
  const out = Array.isArray(rows) ? [...rows] : [];
  for (const metal of ["gold", "silver"]) {
    if (!out.some(row => row.metal === metal)) {
      out.push({ metal, usd_per_oz: FALLBACK[metal], as_of: todayIso(), source: "fallback" });
    }
  }
  return out;
}

function remember(row) {
  memoryRates = [
    row,
    ...memoryRates.filter(item => item.metal !== row.metal),
  ];
}

function preferFresh(rows) {
  const today = todayIso();
  const byMetal = new Map();
  for (const row of rows || []) {
    if (row?.metal) byMetal.set(row.metal, row);
  }
  for (const row of memoryRates) {
    const current = byMetal.get(row.metal);
    if (!current || (spotSettledToday(row, today) && !spotSettledToday(current, today))) {
      byMetal.set(row.metal, row);
    }
  }
  return [...byMetal.values()];
}

async function saveRate(spot, asOf, source = "goldapi") {
  const payload = {
    metal: spot.metal,
    usd_per_oz: spot.usdPerOz,
    as_of: asOf,
    source,
    created_at: new Date().toISOString(),
  };
  remember(payload);
  const { error } = await serviceClient.from("metal_rates")
    .upsert(payload, { onConflict: "metal,as_of" });
  if (!error) return;
  if (isMissingSchema(error)) throw schemaHint(error);
  const { data: existing, error: findErr } = await serviceClient.from("metal_rates")
    .select("id").eq("metal", spot.metal).eq("as_of", asOf).maybeSingle();
  if (findErr) {
    if (isMissingSchema(findErr)) throw schemaHint(findErr);
    throw findErr;
  }
  if (existing) {
    const { error: upd } = await serviceClient.from("metal_rates").update(payload).eq("id", existing.id);
    if (upd) throw upd;
    return;
  }
  const { error: ins } = await serviceClient.from("metal_rates").insert(payload);
  if (ins) {
    if (isMissingSchema(ins)) throw schemaHint(ins);
    throw ins;
  }
}

async function settleMissing(asOf, savedMetals) {
  let stored = memoryRates;
  try {
    const latest = await latestRates();
    if (latest.length) stored = latest;
  } catch { /* keep the in-memory copy */ }
  for (const metal of ["gold", "silver"]) {
    if (savedMetals.has(metal)) continue;
    const prev = stored.find(row => row.metal === metal);
    if (prev?.source === "goldapi" && spotSettledToday(prev, asOf)) continue;
    const price = Number(prev?.usd_per_oz);
    await saveRate({ metal, usdPerOz: Number.isFinite(price) && price > 0 ? price : FALLBACK[metal] }, asOf, "cached");
  }
}

async function pullRates(today, saved) {
  const key = config.goldapi.key;
  const need = ["gold", "silver"].filter(metal => !spotSettledToday(saved.find(row => row.metal === metal), today));
  if (!need.length) {
    return { rates: withFallback(saved), fetched: false, limited: true, warning: null };
  }

  const spots = [];
  const problems = [];
  let quotaHit = false;
  let authHit = false;
  for (const metal of need) {
    if (quotaHit || authHit) break;
    try {
      const spot = await fetchSpot(metal, key);
      spots.push(spot);
      try {
        await saveRate(spot, today, "goldapi");
      } catch (err) {
        problems.push(err.message || "Could not save the spot price");
      }
    } catch (err) {
      if (isQuotaError(err)) {
        quotaHit = true;
        problems.push(QUOTA_WARNING);
      } else if (isAuthError(err)) {
        authHit = true;
        problems.push(err.message || "GoldAPI rejected the API key.");
      } else {
        problems.push(DAY_WARNING);
      }
    }
  }

  // This process will not call again today. A quota error is also saved, so a
  // restart cannot keep spending the monthly allowance. A bad key or a network
  // miss is not saved, so a restart can try once more.
  attemptedDay = today;
  if (quotaHit) {
    try {
      await settleMissing(today, new Set(spots.map(spot => spot.metal)));
    } catch (err) {
      problems.push(err.message || "Could not save the spot price");
    }
  }

  lastWarning = problems[0] || null;
  let rates = saved;
  try {
    const latest = await latestRates();
    if (latest.length) rates = latest;
  } catch { /* the request already happened; serve what we have */ }
  return {
    rates: withFallback(preferFresh(rates)),
    fetched: spots.length > 0,
    limited: true,
    warning: lastWarning,
  };
}

export function ensureFreshRates() {
  if (inflight) return inflight;
  inflight = refreshRates().catch(err => {
    attemptedDay = todayIso();
    lastWarning = err.message || DAY_WARNING;
    return { rates: withFallback(memoryRates), fetched: false, limited: true, warning: lastWarning };
  }).finally(() => { inflight = null; });
  return inflight;
}

async function refreshRates() {
  const today = todayIso();
  let stored = [];
  try {
    stored = await latestRates();
  } catch (err) {
    lastWarning = err.message || lastWarning;
  }
  const saved = preferFresh(stored);
  const gold = saved.find(row => row.metal === "gold");
  const silver = saved.find(row => row.metal === "silver");
  const settled = spotSettledToday(gold, today) && spotSettledToday(silver, today);
  if (settled || attemptedDay === today) {
    return {
      rates: withFallback(saved),
      fetched: false,
      limited: true,
      warning: settled ? null : lastWarning,
    };
  }
  if (!config.goldapi.key) {
    return {
      rates: withFallback(saved),
      fetched: false,
      limited: false,
      warning: "Add GOLDAPI_API_KEY to the server .env and restart the API.",
    };
  }
  return pullRates(today, saved);
}

export async function quotePiece(input) {
  const metal = String(input.metal || "gold").toLowerCase() === "silver" ? "silver" : "gold";
  let rate = Number(input.ratePerOz);
  if (!Number.isFinite(rate) || rate <= 0) {
    const fresh = await ensureFreshRates();
    const row = fresh.rates.find(r => r.metal === metal);
    rate = Number(row?.usd_per_oz || FALLBACK[metal]);
  }
  return pricePiece({ ...input, metal, ratePerOz: rate });
}
