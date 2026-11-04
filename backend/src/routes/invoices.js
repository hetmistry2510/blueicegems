// =============================================================
// Invoice routes - list, get, send, mark-paid
// =============================================================
import { z } from "zod";
import { serviceClient, userClient } from "../supabase.js";
import { emailInvoice } from "../email.js";
import { getSignedDownloadUrl } from "../spaces.js";
import { applyPayment } from "../services/money.js";
import { clientIdForUser } from "../helpers.js";
import { invoicePdfBuffer, keptLineImageIds } from "../services/invoicing.js";

async function resolveClientId(raw) {
  const s = String(raw || "").trim();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (uuid.test(s)) return s;
  const demo = /^c(\d+)$/i.exec(s);
  const code = demo ? `CL-${String(demo[1]).padStart(3, "0")}` : s;
  const { data: byCode } = await serviceClient.from("clients").select("id").eq("code", code).maybeSingle();
  if (byCode?.id) return byCode.id;
  const { data: byName } = await serviceClient.from("clients").select("id").eq("name", s).maybeSingle();
  return byName?.id || null;
}

function usd(n) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(n) || 0);
}

export default async function invoicesRoutes(fastify) {
  /** GET /api/invoices - list invoices the user can see (RLS enforces) */
  fastify.get("/", async (req) => {
    const user = req.requireAuth();
    const supabase = userClient(user.token);
    let query = supabase
      .from("invoices")
      .select("id, invoice_number, client_id, issue_date, due_date, amount, paid, status, currency")
      .order("issue_date", { ascending: false })
      .limit(200);
    if (user.roleId === "client") {
      const myClientId = await clientIdForUser(user);
      query = query.eq("client_id", myClientId || "00000000-0000-0000-0000-000000000000");
    }
    const { data, error } = await query;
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
    if (user.roleId === "client") {
      const myClientId = await clientIdForUser(user);
      if (!myClientId || data.client_id !== myClientId) {
        const e = new Error("Invoice not found");
        e.statusCode = 404;
        throw e;
      }
    }
    return data;
  });

  /** POST /api/invoices - create an invoice (auto invoice number) */
  fastify.post("/", async (req) => {
    const user = req.requirePermission("create_invoices");
    const schema = z.object({
      client_id: z.string().min(1).max(200),
      issue_date: z.string().optional(),
      due_date: z.string(),
      amount: z.number().positive().optional(),
      items: z.number().int().positive().optional(),
      rate: z.number().positive().optional(),
      description: z.string().max(2000).optional(),
      notes: z.string().optional(),
      shipping: z.number().min(0).optional(),
      po_number: z.string().max(40).optional(),
      terms: z.string().max(80).optional(),
      lines: z.array(z.object({
        item: z.string().max(80).optional(),
        description: z.string().max(500).optional(),
        quantity: z.number().positive(),
        unit: z.string().max(16).optional(),
        rate: z.number().min(0),
        image_url: z.string().max(2000).optional(),
        image_file_id: z.string().max(40).optional(),
      })).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const e = new Error(parsed.error.issues.map(i => i.message).join(". "));
      e.statusCode = 400;
      throw e;
    }
    const body = parsed.data;
    const clientId = await resolveClientId(body.client_id);
    if (!clientId) {
      const e = new Error("Choose a saved client, then create the invoice again");
      e.statusCode = 400;
      throw e;
    }
    body.client_id = clientId;
    const shipping = Math.round(Number(body.shipping || 0) * 100) / 100;
    const productLines = (body.lines || []).map((line) => {
      const item = String(line.item || "").trim();
      const detail = String(line.description || "").trim();
      const description = [item, detail].filter(Boolean).join("\n");
      const quantity = Number(line.quantity);
      const unitPrice = Math.round(Number(line.rate) * 100) / 100;
      const imageUrl = /^https?:\/\//i.test(String(line.image_url || "")) ? String(line.image_url).trim() : "";
      const imageFileId = String(line.image_file_id || "").trim();
      return {
        description,
        quantity,
        unit: (line.unit || "pcs").trim() || "pcs",
        unit_price: unitPrice,
        total: Math.round(quantity * unitPrice * 100) / 100,
        image_url: imageUrl,
        image_file_id: imageFileId,
      };
    }).filter((line) => line.description && line.unit_price > 0 && line.quantity > 0);

    // Next invoice number: INV-YYYY-####
    const year = new Date().getUTCFullYear();
    const { data: last } = await serviceClient.from("invoices")
      .select("invoice_number").like("invoice_number", `INV-${year}-%`)
      .order("invoice_number", { ascending: false }).limit(1);
    const lastNum = last?.[0]?.invoice_number ? parseInt(last[0].invoice_number.split("-")[2], 10) : 0;
    const invoiceNumber = `INV-${year}-${String(lastNum + 1).padStart(4, "0")}`;

    let itemRows;
    let amount;
    if (productLines.length) {
      const subtotal = Math.round(productLines.reduce((s, line) => s + line.total, 0) * 100) / 100;
      amount = Math.round((subtotal + shipping) * 100) / 100;
      itemRows = productLines.map((line, i) => ({
        description: line.description,
        quantity: line.quantity,
        unit_price: line.unit_price,
        total: line.total,
        sort_order: i,
      }));
    } else {
      if (!(body.amount > 0)) {
        const e = new Error("Add at least one product with a price");
        e.statusCode = 400;
        throw e;
      }
      const qty = body.items && body.items > 0 ? body.items : 1;
      const unitPrice = body.rate && body.rate > 0
        ? Math.round(body.rate * 100) / 100
        : Math.round((body.amount / qty) * 100) / 100;
      const description = (body.description || "").trim() || "Jewelry order";
      itemRows = [{ description, quantity: qty, unit_price: unitPrice, total: body.amount, sort_order: 0 }];
      amount = body.amount;
    }
    if (!(amount > 0)) {
      const e = new Error("Add at least one product with a price");
      e.statusCode = 400;
      throw e;
    }

    const lineImages = productLines.map((line) => line.image_url || "");
    const lineImageIds = productLines.length
      ? await keptLineImageIds({ id: "", client_id: body.client_id }, productLines.map((line) => line.image_file_id || ""))
      : [];
    const { data: inv, error } = await serviceClient.from("invoices").insert({
      invoice_number: invoiceNumber,
      client_id: body.client_id,
      issue_date: body.issue_date || new Date().toISOString().slice(0, 10),
      due_date: body.due_date,
      amount,
      paid: 0,
      status: "unpaid",
      notes: body.notes || null,
      metadata: {
        shipping,
        po_number: body.po_number || "",
        terms: body.terms || "",
        units: productLines.length ? productLines.map((line) => line.unit) : ["pcs"],
        ...(lineImages.some(Boolean) ? { line_images: lineImages } : {}),
        ...(lineImageIds.some(Boolean) ? { line_image_ids: lineImageIds } : {}),
      },
      created_by: user.id,
    }).select("*, client:clients(id, code, name)").single();
    if (error) throw error;

    const { error: itemErr } = await serviceClient.from("invoice_items").insert(
      itemRows.map((line) => ({ ...line, invoice_id: inv.id })),
    );
    if (itemErr) {
      await serviceClient.from("invoices").delete().eq("id", inv.id);
      throw itemErr;
    }
    inv.items = itemRows;

    // Bump client outstanding
    const { data: cl } = await serviceClient.from("clients").select("outstanding").eq("id", body.client_id).single();
    if (cl) {
      await serviceClient.from("clients").update({ outstanding: Number(cl.outstanding) + amount }).eq("id", body.client_id);
    }

    await serviceClient.from("audit_log").insert({
      actor_id: user.id, action: "invoice_created", entity_type: "invoice", entity_id: inv.id,
      meta: { invoice_number: invoiceNumber, amount },
    });
    return inv;
  });

  /** DELETE /api/invoices/:id - remove an invoice and its line items */
  fastify.delete("/:id", async (req) => {
    const user = req.requirePermission("edit_invoices");
    const { data: inv, error } = await serviceClient.from("invoices")
      .select("id, invoice_number, client_id, amount, paid")
      .eq("id", req.params.id)
      .single();
    if (error || !inv) {
      const e = new Error("Invoice not found");
      e.statusCode = 404;
      throw e;
    }
    const balance = Math.max(0, Number(inv.amount) - Number(inv.paid || 0));
    const { error: delErr } = await serviceClient.from("invoices").delete().eq("id", inv.id);
    if (delErr) throw delErr;
    if (balance > 0 && inv.client_id) {
      const { data: cl } = await serviceClient.from("clients").select("outstanding").eq("id", inv.client_id).single();
      if (cl) {
        const outstanding = Math.max(0, Math.round((Number(cl.outstanding) - balance) * 100) / 100);
        await serviceClient.from("clients").update({ outstanding }).eq("id", inv.client_id);
      }
    }
    await serviceClient.from("audit_log").insert({
      actor_id: user.isDev ? null : user.id,
      action: "invoice_deleted",
      entity_type: "invoice",
      entity_id: inv.id,
      meta: { invoice_number: inv.invoice_number, amount: Number(inv.amount) },
    });
    return { ok: true };
  });

  /** PATCH /api/invoices/:id - attach a photo to each product line */
  fastify.patch("/:id", async (req) => {
    req.requirePermission("edit_invoices");
    const body = z.object({
      line_images: z.array(z.string().max(2000)).max(80),
      line_image_ids: z.array(z.string().max(40)).max(80).optional(),
    }).parse(req.body);
    const { data: inv, error } = await serviceClient.from("invoices")
      .select("id, client_id, metadata")
      .eq("id", req.params.id)
      .single();
    if (error || !inv) {
      const e = new Error("Invoice not found");
      e.statusCode = 404;
      throw e;
    }
    const images = body.line_images.map((u) => (/^https?:\/\//i.test(u) ? u.trim() : ""));
    const ids = await keptLineImageIds(inv, body.line_image_ids || []);
    while (ids.length < images.length) ids.push("");
    ids.length = images.length;
    const metadata = {
      ...(inv.metadata && typeof inv.metadata === "object" ? inv.metadata : {}),
      line_images: images,
      line_image_ids: ids,
    };
    const { error: upErr } = await serviceClient.from("invoices").update({ metadata }).eq("id", inv.id);
    if (upErr) throw upErr;
    return { ok: true, line_images: images, line_image_ids: ids };
  });

  /** POST /api/invoices/:id/send - email the invoice to the client */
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

    let pdf;
    try {
      const built = await invoicePdfBuffer(inv.id);
      pdf = built?.pdf;
    } catch (err) {
      req.log.warn({ err: err.message }, "invoice pdf generation failed");
      if (inv.pdf_spaces_key) {
        const url = await getSignedDownloadUrl(inv.pdf_spaces_key);
        const resp = await fetch(url);
        if (resp.ok) pdf = Buffer.from(await resp.arrayBuffer());
      }
    }

    const { default: config } = await import("../config.js");
    const origin = config.publicAppUrl || req.headers.origin || "";
    const result = await emailInvoice({
      to: inv.client.email,
      clientName: inv.client.name,
      invoiceNumber: inv.invoice_number,
      amount: usd(inv.amount),
      dueDate: inv.due_date,
      payUrl: `${origin}/?pay=${inv.id}`,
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
    return applyPayment({
      invoiceId: req.params.id,
      amount: body.amount,
      mode: body.mode,
      paidAt: body.paid_at,
      notes: body.notes,
      actorId: user.isDev ? null : user.id,
      log: req.log,
    });
  });

  /** POST /api/invoices/:id/cash - cash payment plus a receipt photo URL.
   *  Staff who can record payments, or the client on their own invoice. */
  fastify.post("/:id/cash", async (req) => {
    const user = req.requireAuth();
    const body = z.object({
      amount: z.number().positive(),
      receipt_url: z.string().min(8).max(4000),
    }).parse(req.body);

    const { data: inv, error } = await serviceClient.from("invoices")
      .select("id, client_id, amount, paid")
      .eq("id", req.params.id)
      .single();
    if (error || !inv) {
      const e = new Error("Invoice not found");
      e.statusCode = 404;
      throw e;
    }

    const staff = user.roleId === "owner" || (user.permissions || []).includes("record_payment");
    if (!staff) {
      const { data: link } = await serviceClient.from("client_sub_users")
        .select("client_id")
        .eq("auth_user_id", user.id)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      if (!link || link.client_id !== inv.client_id) {
        const e = new Error("You can only record cash on your own invoice");
        e.statusCode = 403;
        throw e;
      }
    }

    const due = Math.max(0, Number(inv.amount) - Number(inv.paid || 0));
    if (body.amount > due + 0.009) {
      const e = new Error("Amount is more than the balance due");
      e.statusCode = 400;
      throw e;
    }

    return applyPayment({
      invoiceId: inv.id,
      amount: body.amount,
      mode: "cash",
      notes: `Cash receipt: ${body.receipt_url}`,
      actorId: user.roleId === "client" || user.isDev ? null : user.id,
      log: req.log,
    });
  });

  /** GET /api/invoices/:id/pdf - US invoice PDF */
  fastify.get("/:id/pdf", async (req, reply) => {
    req.requirePermission("view_invoices");
    const built = await invoicePdfBuffer(req.params.id);
    if (!built) {
      const e = new Error("Invoice not found");
      e.statusCode = 404;
      throw e;
    }
    reply.header("Content-Type", "application/pdf");
    reply.header("Content-Disposition", `inline; filename="${built.invoice.invoice_number}.pdf"`);
    return reply.send(built.pdf);
  });
}
