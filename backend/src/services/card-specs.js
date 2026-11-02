// Length, width, height, and weight are real card fields. The live
// database was created before those columns existed, and PostgREST
// rejects the whole update when a column is missing (PGRST204). Values
// are stored on the card's labels array under a private prefix so they
// survive refresh, and also written to real columns when those columns
// exist. The prefix is stripped before any card is sent to the browser.

export const CARD_SPEC_KEYS = ["length", "width", "height", "weight"];
const PREFIX = "__spec:";

export function readCardSpecs(labels) {
  const specs = {};
  const visible = [];
  for (const label of labels || []) {
    const text = String(label);
    if (!text.startsWith(PREFIX)) {
      visible.push(label);
      continue;
    }
    const body = text.slice(PREFIX.length);
    const eq = body.indexOf("=");
    if (eq <= 0) continue;
    const key = body.slice(0, eq);
    if (!CARD_SPEC_KEYS.includes(key)) continue;
    try {
      specs[key] = decodeURIComponent(body.slice(eq + 1));
    } catch {
      specs[key] = body.slice(eq + 1);
    }
  }
  return { specs, labels: visible };
}

export function writeCardSpecs(labels, specs) {
  const { labels: visible } = readCardSpecs(labels);
  const next = visible.slice();
  for (const key of CARD_SPEC_KEYS) {
    const value = specs[key];
    if (value == null || !String(value).trim()) continue;
    next.push(PREFIX + key + "=" + encodeURIComponent(String(value).trim()));
  }
  return next;
}

export function applyCardSpecs(card) {
  if (!card) return card;
  const { specs, labels } = readCardSpecs(card.labels);
  const next = { ...card, labels };
  for (const key of CARD_SPEC_KEYS) {
    const column = next[key];
    if ((column == null || !String(column).trim()) && specs[key]) next[key] = specs[key];
  }
  return next;
}

function takeSpecs(row) {
  const specs = {};
  const rest = { ...row };
  for (const key of CARD_SPEC_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(rest, key)) continue;
    const value = rest[key];
    if (value != null && String(value).trim()) specs[key] = String(value).trim();
    else specs[key] = "";
    delete rest[key];
  }
  return { specs, rest };
}

function withoutSpecColumns(row) {
  const next = { ...row };
  for (const key of CARD_SPEC_KEYS) delete next[key];
  return next;
}

export function isMissingColumn(error) {
  return error?.code === "PGRST204";
}

// Keep measurements on the row even when the database has no column for them.
export async function updateCardFields(db, id, patch) {
  const { specs, rest } = takeSpecs(patch);
  const hasSpec = Object.keys(specs).length > 0;
  if (hasSpec || Object.prototype.hasOwnProperty.call(rest, "labels")) {
    const { data: current } = await db.from("cards").select("labels").eq("id", id).maybeSingle();
    const stored = readCardSpecs(current?.labels);
    const merged = { ...stored.specs };
    for (const [key, value] of Object.entries(specs)) {
      if (String(value).trim()) merged[key] = String(value).trim();
      else delete merged[key];
    }
    const visible = Object.prototype.hasOwnProperty.call(rest, "labels")
      ? readCardSpecs(rest.labels).labels
      : stored.labels;
    rest.labels = writeCardSpecs(visible, merged);
  }

  const columnPatch = { ...rest };
  for (const [key, value] of Object.entries(specs)) columnPatch[key] = value;
  let result = await db.from("cards").update(columnPatch).eq("id", id).select().single();
  if (result.error && isMissingColumn(result.error)) {
    result = await db.from("cards").update(rest).eq("id", id).select().single();
  }
  if (result.error) return result;
  return { data: applyCardSpecs(result.data), error: null };
}

export async function insertCardRow(db, row) {
  const prepared = { ...row };
  const overlay = {};
  for (const key of CARD_SPEC_KEYS) {
    const value = prepared[key];
    if (value != null && String(value).trim()) overlay[key] = String(value).trim();
  }
  // An empty column value must not wipe a measurement already stored on the
  // card. Only a non-empty value is copied onto the saved specs.
  if (Object.keys(overlay).length) {
    const { specs, labels } = readCardSpecs(prepared.labels);
    prepared.labels = writeCardSpecs(labels, { ...specs, ...overlay });
  }
  let result = await db.from("cards").insert(prepared).select().single();
  if (result.error && isMissingColumn(result.error)) {
    result = await db.from("cards").insert(withoutSpecColumns(prepared)).select().single();
  }
  if (result.error) return result;
  return { data: applyCardSpecs(result.data), error: null };
}
