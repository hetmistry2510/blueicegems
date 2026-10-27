// Downloadable QuickBooks IIF and Xero CSV. No live account connection.
import { serviceClient } from "../supabase.js";
import { toQuickBooksIif, toXeroCsv } from "./accounting-export.js";

export { toQuickBooksIif, toXeroCsv };

export async function loadInvoicesForExport() {
  const { data, error } = await serviceClient.from("invoices")
    .select("*, items:invoice_items(*), client:clients(name, email)")
    .order("issue_date", { ascending: false })
    .limit(500);
  if (error) throw error;
  return data || [];
}
