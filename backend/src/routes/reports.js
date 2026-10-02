// =============================================================
// Reports — aggregations. Some are Owner-only (P&L, margin).
// =============================================================
import { serviceClient } from "../supabase.js";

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

  /** Aging receivables — buckets 0-30 / 31-60 / 61-90 / 90+ days past due */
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

  /** GST report — month-by-month aggregate (last 12 months) */
  fastify.get("/gst", async (req) => {
    req.requirePermission("view_gst");
    const { data, error } = await serviceClient.from("invoices")
      .select("issue_date, amount, cgst, sgst, igst, tax_amount").order("issue_date", { ascending: false }).limit(2000);
    if (error) throw error;
    const months = new Map();
    for (const i of data ?? []) {
      const ym = i.issue_date?.slice(0, 7);
      if (!ym) continue;
      const cur = months.get(ym) ?? { period: ym, taxable: 0, cgst: 0, sgst: 0, igst: 0, total_tax: 0 };
      cur.taxable += Number(i.amount);
      cur.cgst    += Number(i.cgst);
      cur.sgst    += Number(i.sgst);
      cur.igst    += Number(i.igst);
      cur.total_tax += Number(i.tax_amount);
      months.set(ym, cur);
    }
    return { rows: [...months.values()].sort((a,b) => b.period.localeCompare(a.period)) };
  });

  /** Profit & Loss — Owner only */
  fastify.get("/pnl", async (req) => {
    req.requirePermission("view_pnl");
    const { data: invs } = await serviceClient.from("invoices").select("amount, paid, status");
    const { data: logs } = await serviceClient.from("card_time_logs").select("hours, user:profiles(hourly_cost)");
    const revenue = (invs ?? []).reduce((s, i) => s + Number(i.paid), 0);
    const invoiced = (invs ?? []).reduce((s, i) => s + Number(i.amount), 0);
    const salaryCost = (logs ?? []).reduce((s, l) => s + Number(l.hours) * Number(l.user?.hourly_cost ?? 0), 0);
    // Simple material & overhead ratios — refine in production
    const materialCost = revenue * 0.38;
    const overhead     = revenue * 0.08;
    const totalCost    = salaryCost + materialCost + overhead;
    const grossProfit  = revenue - totalCost;
    const marginPct    = revenue > 0 ? Math.round((grossProfit / revenue) * 100) : 0;
    return { revenue, invoiced, salaryCost, materialCost, overhead, totalCost, grossProfit, marginPct };
  });

  /** Credit utilization — list of clients sorted by % of limit used */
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
