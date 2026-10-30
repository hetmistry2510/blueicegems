// Pull metal, stone, size, and budget out of a spoken order.
// Works on the browser speech-recognition text.

const METALS = [
  ["925 silver", "925 Silver"],
  ["sterling", "925 Silver"],
  ["9k gold", "9K Gold"],
  ["9k", "9K Gold"],
  ["10k gold", "10K Gold"],
  ["10k", "10K Gold"],
  ["14k gold", "14K Gold"],
  ["14k", "14K Gold"],
  ["18k gold", "18K Gold"],
  ["18k", "18K Gold"],
  ["22k gold", "22K Gold"],
  ["22k", "22K Gold"],
  ["titanium", "Titanium"],
  ["brass", "Brass"],
  ["steel", "Steel"],
  ["rose gold", "Rose Gold"],
  ["white gold", "White Gold"],
  ["yellow gold", "Yellow Gold"],
  ["platinum", "Platinum"],
  ["silver", "925 Silver"],
  ["gold", "14K Gold"],
];

const STONES = ["diamond", "ruby", "emerald", "sapphire", "moissanite", "opal", "pearl", "alexandrite"];

export function extractOrderFields(transcript) {
  const text = String(transcript || "").trim();
  const lower = text.toLowerCase();

  let metal = null;
  for (const [needle, label] of METALS) {
    if (lower.includes(needle)) { metal = label; break; }
  }
  if (!metal && /\b9\s*k\b/.test(lower)) metal = "9K Gold";
  if (!metal && /\b(10|14|18|22)\s*k\b/.test(lower)) {
    const karat = lower.match(/\b(10|14|18|22)\s*k\b/);
    metal = karat ? `${karat[1]}K Gold` : "14K Gold";
  }

  const stoneHit = STONES.find(s => lower.includes(s)) || null;
  const stone = stoneHit ? stoneHit.charAt(0).toUpperCase() + stoneHit.slice(1) : null;

  let diamondType = null;
  if (/lab[-\s]?grown/.test(lower)) diamondType = "Lab-grown";
  else if (stoneHit === "moissanite") diamondType = "Moissanite";
  else if (/natural/.test(lower) && (stoneHit === "diamond" || /diamond/.test(lower))) diamondType = "Natural";
  else if (stoneHit === "diamond") diamondType = "Natural";

  const sizeMatch = lower.match(/(?:ring\s*)?size\s*(?:us\s*)?#?\s*(\d{1,2}(?:\.\d)?)/)
    || lower.match(/\bus\s*#?\s*(\d{1,2}(?:\.\d)?)\b/)
    || lower.match(/\b(\d{1,2}(?:\.\d)?)\s*(?:us|ring size)\b/);
  const size = sizeMatch ? `US ${sizeMatch[1]}` : null;

  let budget = null;
  const money = lower.match(/\$\s*([0-9][0-9,]*(?:\.\d{1,2})?)/)
    || lower.match(/\b([0-9][0-9,]*(?:\.\d{1,2})?)\s*(?:dollars|usd|bucks)\b/);
  if (money) budget = Number(money[1].replace(/,/g, ""));
  else {
    const thou = lower.match(/\b(\d+(?:\.\d+)?)\s*thousand\b/);
    if (thou) budget = Math.round(Number(thou[1]) * 1000);
  }
  if (budget != null && !Number.isFinite(budget)) budget = null;

  const caratMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:carat|carats|\bct\b)/);
  const carat = caratMatch ? caratMatch[1] : null;

  const kind = /earring/.test(lower) ? "Earrings"
    : /necklace/.test(lower) ? "Necklace"
    : /bracelet|bangle/.test(lower) ? "Bracelet"
    : /pendant/.test(lower) ? "Pendant"
    : /ring/.test(lower) ? "Ring"
    : "Custom Piece";
  const title = [metal, carat ? `${carat}ct` : null, stone, kind].filter(Boolean).join(" ");

  const confidence = {
    metal: metal ? "high" : "low",
    stone: stone ? "high" : "low",
    size: size ? "high" : "low",
    budget: budget ? "high" : "low",
  };

  return { transcript: text, title, metal, stone, diamondType, size, budget, carat, kind, confidence };
}
