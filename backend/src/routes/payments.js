// =============================================================
// Payments — read-only listing (writes happen via /api/invoices/:id/record-payment)
// =============================================================
import { userClient } from "../supabase.js";

export default async function paymentsRoutes(fastify) {
  fastify.get("/", async (req) => {
    const user = req.requireAuth();
    const supabase = userClient(user.token);
    const { data, error } = await supabase.from("payments")
      .select("*, client:clients(id, code, name), invoice:invoices(id, invoice_number)")
      .order("paid_at", { ascending: false }).limit(200);
    if (error) throw error;
    return { payments: data };
  });

  fastify.get("/:id", async (req) => {
    const user = req.requireAuth();
    const supabase = userClient(user.token);
    const { data, error } = await supabase.from("payments")
      .select("*, client:clients(*), invoice:invoices(*)")
      .eq("id", req.params.id).single();
    if (error || !data) {
      const e = new Error("Payment not found"); e.statusCode = 404; throw e;
    }
    return data;
  });
}
