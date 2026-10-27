// Shared database helpers for commerce routes.
import { serviceClient } from "../supabase.js";

export function isMissingSchema(error) {
  if (!error) return false;
  const code = error.code || "";
  const msg = `${error.message || ""} ${error.details || ""}`;
  return code === "42P01" || code === "42703" || code === "PGRST204" || code === "PGRST205"
    || /does not exist|schema cache|Could not find the/i.test(msg);
}

export function schemaHint(error) {
  if (!isMissingSchema(error)) return null;
  const e = new Error("Run backend/db/us-commerce.sql in the Supabase SQL editor, then retry.");
  e.statusCode = 503;
  e.code = "schema_missing";
  return e;
}

export function raise(error) {
  if (!error) return;
  const hint = schemaHint(error);
  if (hint) throw hint;
  throw error;
}

export async function nextNumber(table, column, prefix) {
  const year = new Date().getUTCFullYear();
  const { data, error } = await serviceClient.from(table)
    .select(column)
    .like(column, `${prefix}-${year}-%`)
    .order(column, { ascending: false })
    .limit(1);
  raise(error);
  const raw = data?.[0]?.[column];
  const last = raw ? parseInt(String(raw).split("-").pop(), 10) : 0;
  const n = Number.isFinite(last) ? last : 0;
  return `${prefix}-${year}-${String(n + 1).padStart(4, "0")}`;
}
