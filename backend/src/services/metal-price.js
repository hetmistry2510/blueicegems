// Spot price → piece price. weight (grams) × purity × USD/oz rate + labor + stones.
import { round2 } from "./ledger.js";

export const GRAMS_PER_TROY_OZ = 31.1034768;

export const PURITY = {
  "24k": 1,
  "22k": 0.9167,
  "18k": 0.75,
  "14k": 0.585,
  "10k": 0.417,
  fine: 0.999,
  sterling: 0.925,
};

export function pricePiece({ metal, karat, weightGrams, labor = 0, stones = 0, ratePerOz }) {
  const key = String(karat || "").toLowerCase();
  const purity = PURITY[key] ?? (String(metal).toLowerCase() === "silver" ? PURITY.sterling : PURITY["14k"]);
  const rate = Number(ratePerOz);
  const grams = Number(weightGrams);
  if (!Number.isFinite(rate) || rate <= 0) {
    const e = new Error("A USD spot rate is required");
    e.statusCode = 400;
    throw e;
  }
  if (!Number.isFinite(grams) || grams < 0) {
    const e = new Error("Weight in grams is required");
    e.statusCode = 400;
    throw e;
  }
  const metalCost = round2((grams / GRAMS_PER_TROY_OZ) * rate * purity);
  const laborN = round2(labor || 0);
  const stonesN = round2(stones || 0);
  return {
    metal: String(metal || "gold").toLowerCase(),
    karat: key || (String(metal).toLowerCase() === "silver" ? "sterling" : "14k"),
    purity,
    weightGrams: grams,
    ratePerOz: rate,
    metalCost,
    labor: laborN,
    stones: stonesN,
    total: round2(metalCost + laborN + stonesN),
    currency: "USD",
  };
}
