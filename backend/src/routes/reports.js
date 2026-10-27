// =============================================================
// Reports - aggregations. Some are Owner-only (P&L, margin).
// =============================================================
import { serviceClient } from "../supabase.js";
import { isMissingSchema } from "../services/db.js";
import { round2 } from "../services/ledger.js";

export default async function reportsRoutes(fastify) {
  /** Sales by client (Owner gets names, others get codes via client) */
  fastify.get("/sales-by-client", async (req) => {
    req.requirePermission("view_reports");
    const { data, error } = await serviceClient.rpc("report_sales_by_client").select("*");
    // Fallback if RPC isn't defined: do it in JS
    if (error?.code === "PGRST116" || error?.message?.includes("function")) {
      const { data: invs } = await serviceClient.from("invoices")
        .select("client_id, amount, client:clients(code, name, tier)");
      const map = new Map();
      for (const i of invs ?? []) {
        const k = i.client_id;
        const cur = map.get(k) ?? { client_id: k, code: i.client?.code, name: i.client?.name, tier: i.client?.tier, total: 0 };
        cur.total += Number(i.amount);
        map.set(k, cur);
      }
      return { rows: [...map.values()].sort((a,b) => b.total - a.total) };
    }
    if (error) throw error;
    return { rows: data };
  });

  /** Aging receivables - buckets 0-30 / 31-60 / 61-90 / 90+ days past due */
  fastify.get("/aging-receivables", async (req) => {
    req.requirePermission("view_reports");
    const { data: invs, error } = await serviceClient.from("invoices")
      .select("client_id, amount, paid, due_date, client:clients(code, name)")
      .neq("status", "paid");
    if (error) throw error;
    const today = new Date();
    const buckets = { "0-30": 0, "31-60": 0, "61-90": 0, "90+": 0 };
    for (const i of invs ?? []) {
      const due = new Date(i.due_date);
      const days = Math.round((today - due) / 86400000);
      const owed = Number(i.amount) - Number(i.paid);
      if (days <= 30)      buckets["0-30"]  += owed;
      else if (days <= 60) buckets["31-60"] += owed;
      else if (days <= 90) buckets["61-90"] += owed;
      else                  buckets["90+"]  += owed;
    }
    return { buckets };
  });

  /** Sales tax report. /gst remains as an alias so older clients keep working. */
  fastify.get("/gst", async (req) => salesTaxReport(req));
  fastify.get("/sales-tax", async (req) => salesTaxReport(req));

  /** Profit & Loss - Owner only */
  fastify.get("/pnl", async (req) => {
    req.requirePermission("view_pnl");
    const { data: invs } = await serviceClient.from("invoices").select("amount, paid, status");
    const { data: logs } = await serviceClient.from("card_time_logs").select("hours, user:profiles(hourly_cost)");
    const revenue = (invs ?? []).reduce((s, i) => s + Number(i.paid), 0);
    const invoiced = (invs ?? []).reduce((s, i) => s + Number(i.amount), 0);
    const salaryCost = (logs ?? []).reduce((s, l) => s + Number(l.hours) * Number(l.user?.hourly_cost ?? 0), 0);
    // Simple material & overhead ratios - refine in production
    const materialCost = revenue * 0.38;
    const overhead     = revenue * 0.08;
    const totalCost    = salaryCost + materialCost + overhead;
    const grossProfit  = revenue - totalCost;
    const marginPct    = revenue > 0 ? Math.round((grossProfit / revenue) * 100) : 0;
    return { revenue, invoiced, salaryCost, materialCost, overhead, totalCost, grossProfit, marginPct };
  });

  /** Credit utilization - list of clients sorted by % of limit used */
  fastify.get("/credit-utilization", async (req) => {
    req.requirePermission("view_reports");
    const { data, error } = await serviceClient.from("clients")
      .select("id, code, name, tier, credit_limit, outstanding, status")
      .gt("credit_limit", 0);
    if (error) throw error;
    const rows = (data ?? []).map(c => ({
      ...c,
      utilization_pct: c.credit_limit > 0 ? Math.round((Number(c.outstanding) / Number(c.credit_limit)) * 100) : 0,
    })).sort((a,b) => b.utilization_pct - a.utilization_pct);
    return { rows };
  });
}

async function salesTaxReport(req) {
  req.requirePermission("view_gst");
  let { data, error } = await serviceClient.from("invoices")
    .select("issue_date, invoice_number, amount, subtotal, state_tax, local_tax, tax_amount, tax_jurisdiction, ship_state")
    .order("issue_date", { ascending: false }).limit(2000);
  if (error && isMissingSchema(error)) {
    const fallback = await serviceClient.from("invoices")
      .select("issue_date, invoice_number, amount, tax_amount").limit(2000);
    data = (fallback.data || []).map(i => ({ ...i, subtotal: i.amount, state_tax: 0, local_tax: 0 }));
    error = fallback.error;
  }
  if (error) throw error;
  const months = new Map();
  const jurisdictions = new Map();
  for (const i of data || []) {
    const ym = String(i.issue_date || "").slice(0, 7);
    const stateTax = Number(i.state_tax) || 0;
    const localTax = Number(i.local_tax) || 0;
    const taxable = Number(i.subtotal) || Math.max(0, Number(i.amount) - stateTax - localTax);
    if (ym) {
      const cur = months.get(ym) || { period: ym, taxable: 0, state_tax: 0, local_tax: 0, total_tax: 0 };
      cur.taxable += taxable;
      cur.state_tax += stateTax;
      cur.local_tax += localTax;
      cur.total_tax += stateTax + localTax;
      months.set(ym, cur);
    }
    const key = i.tax_jurisdiction || i.ship_state || "Unspecified";
    const j = jurisdictions.get(key) || { jurisdiction: key, taxable: 0, state_tax: 0, local_tax: 0 };
    j.taxable += taxable;
    j.state_tax += stateTax;
    j.local_tax += localTax;
    jurisdictions.set(key, j);
  }
  const tidy = (rows) => rows.map(r => ({
    ...r,
    taxable: round2(r.taxable),
    state_tax: round2(r.state_tax),
    local_tax: round2(r.local_tax),
    ...(r.total_tax != null ? { total_tax: round2(r.total_tax) } : {}),
  }));
  return {
    rows: tidy([...months.values()]).sort((a, b) => b.period.localeCompare(a.period)),
    jurisdictions: tidy([...jurisdictions.values()]).sort((a, b) => (b.state_tax + b.local_tax) - (a.state_tax + a.local_tax)),
  };
}
