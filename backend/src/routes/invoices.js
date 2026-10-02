// =============================================================
// Invoice routes — list, get, send, mark-paid
// =============================================================
import { z } from "zod";
import { serviceClient, userClient } from "../supabase.js";
import { emailInvoice, emailPaymentReceipt } from "../email.js";
import { getSignedDownloadUrl } from "../spaces.js";

function inr(n) {
  return "$" + Number(n).toLocaleString("en-IN");
}

export default async function invoicesRoutes(fastify) {
  /** GET /api/invoices — list invoices the user can see (RLS enforces) */
  fastify.get("/", async (req) => {
    const user = req.requireAuth();
    const supabase = userClient(user.token);
    const { data, error } = await supabase
      .from("invoices")
      .select("id, invoice_number, client_id, issue_date, due_date, amount, paid, status, currency")
      .order("issue_date", { ascending: false })
      .limit(200);
    if (error) throw error;
    return { invoices: data };
  });

  /** GET /api/invoices/:id */
  fastify.get("/:id", async (req) => {
    const user = req.requireAuth();
    const supabase = userClient(user.token);
    const { data, error } = await supabase
      .from("invoices")
      .select("*, items:invoice_items(*), client:clients(id, code, name, email, tier)")
      .eq("id", req.params.id)
      .single();
    if (error || !data) {
      const e = new Error("Invoice not found");
      e.statusCode = 404;
      throw e;
    }
    return data;
  });

  /** POST /api/invoices — create an invoice (auto invoice number) */
  fastify.post("/", async (req) => {
    const user = req.requirePermission("create_invoices");
    const schema = z.object({
      client_id: z.string().uuid(),
      issue_date: z.string().optional(),
      due_date: z.string(),
      amount: z.number().positive(),
      items: z.number().int().optional(),
      notes: z.string().optional(),
    });
    const body = schema.parse(req.body);

    // Next invoice number: INV-YYYY-####
    const year = new Date().getUTCFullYear();
    const { data: last } = await serviceClient.from("invoices")
      .select("invoice_number").like("invoice_number", `INV-${year}-%`)
      .order("invoice_number", { ascending: false }).limit(1);
    const lastNum = last?.[0]?.invoice_number ? parseInt(last[0].invoice_number.split("-")[2], 10) : 0;
    const invoiceNumber = `INV-${year}-${String(lastNum + 1).padStart(4, "0")}`;

    const { data: inv, error } = await serviceClient.from("invoices").insert({
      invoice_number: invoiceNumber,
      client_id: body.client_id,
      issue_date: body.issue_date || new Date().toISOString().slice(0, 10),
      due_date: body.due_date,
      amount: body.amount,
      paid: 0,
      status: "unpaid",
      notes: body.notes,
      created_by: user.id,
    }).select("*, client:clients(id, code, name)").single();
    if (error) throw error;

    // Bump client outstanding
    const { data: cl } = await serviceClient.from("clients").select("outstanding").eq("id", body.client_id).single();
    if (cl) {
      await serviceClient.from("clients").update({ outstanding: Number(cl.outstanding) + body.amount }).eq("id", body.client_id);
    }

    await serviceClient.from("audit_log").insert({
      actor_id: user.id, action: "invoice_created", entity_type: "invoice", entity_id: inv.id,
      meta: { invoice_number: invoiceNumber, amount: body.amount },
    });
    return inv;
  });

  /** POST /api/invoices/:id/send — email the invoice to the client */
  fastify.post("/:id/send", async (req) => {
    const user = req.requirePermission("send_invoice");
    const { data: inv, error } = await serviceClient
      .from("invoices")
      .select("*, client:clients(id, code, name, email)")
      .eq("id", req.params.id)
      .single();
    if (error || !inv) {
      const e = new Error("Invoice not found");
      e.statusCode = 404;
      throw e;
    }

    // Try to attach the latest invoice PDF from Spaces (if backend has generated one)
    let pdf;
    if (inv.pdf_spaces_key) {
      const url = await getSignedDownloadUrl(inv.pdf_spaces_key);
      const resp = await fetch(url);
      if (resp.ok) pdf = Buffer.from(await resp.arrayBuffer());
    }

    const result = await emailInvoice({
      to: inv.client.email,
      clientName: inv.client.name,
      invoiceNumber: inv.invoice_number,
      amount: inr(inv.amount),
      dueDate: inv.due_date,
      payUrl: `${req.headers.origin || ""}/client/pay/${inv.id}`,
      pdf,
    });

    // Log the send event for the audit trail
    await serviceClient.from("audit_log").insert({
      actor_id: user.id,
      action: "invoice_sent",
      entity_type: "invoice",
      entity_id: inv.id,
      meta: { email_id: result?.id, to: inv.client.email },
    });

    return { ok: true, emailId: result?.id };
  });

  /** POST /api/invoices/:id/record-payment */
  fastify.post("/:id/record-payment", async (req) => {
    const user = req.requirePermission("record_payment");
    const schema = z.object({
      amount: z.number().positive(),
      mode: z.enum(["cash", "bank_transfer", "upi", "cheque", "card", "online_gateway"]),
      paid_at: z.string().datetime().optional(),
      notes: z.string().optional(),
    });
    const body = schema.parse(req.body);

    // Use serviceClient so we can atomically update invoice + client outstanding.
    // Production note: move this into a Postgres transaction (RPC) to keep it atomic.
    const { data: inv } = await serviceClient
      .from("invoices").select("*, client:clients(id, name, email, outstanding)").eq("id", req.params.id).single();
    if (!inv) {
      const e = new Error("Invoice not found");
      e.statusCode = 404;
      throw e;
    }

    const { data: pay, error: payErr } = await serviceClient
      .from("payments")
      .insert({
        invoice_id: inv.id,
        client_id: inv.client_id,
        amount: body.amount,
        mode: body.mode,
        paid_at: body.paid_at ?? new Date().toISOString(),
        recorded_by: user.id,
        notes: body.notes,
      })
      .select()
      .single();
    if (payErr) throw payErr;

    const newPaid = Number(inv.paid) + body.amount;
    const status =
      newPaid >= Number(inv.amount) ? "paid" :
      newPaid > 0                   ? "partial" :
                                       "unpaid";

    await serviceClient.from("invoices")
      .update({ paid: newPaid, status })
      .eq("id", inv.id);

    // Reduce client outstanding
    const newOutstanding = Math.max(0, Number(inv.client.outstanding) - body.amount);
    await serviceClient.from("clients")
      .update({ outstanding: newOutstanding })
      .eq("id", inv.client_id);

    // Audit
    await serviceClient.from("audit_log").insert({
      actor_id: user.id,
      action: "payment_recorded",
      entity_type: "payment",
      entity_id: pay.id,
      meta: { amount: body.amount, invoice_id: inv.id },
    });

    // Email receipt — best-effort; a mail failure must never fail the payment.
    if (inv.client.email) {
      try {
        await emailPaymentReceipt({
          to: inv.client.email,
          clientName: inv.client.name,
          receiptNumber: pay.receipt_number ?? pay.id,
          amount: inr(body.amount),
          invoiceNumber: inv.invoice_number,
          paidAt: body.paid_at ?? new Date().toISOString().slice(0, 10),
        });
      } catch (mailErr) {
        req.log.warn({ mailErr: mailErr?.message }, "receipt email failed (payment still recorded)");
      }
    }

    return { ok: true, payment: pay, newPaid, newStatus: status };
  });
}
