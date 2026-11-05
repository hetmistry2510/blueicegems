// US commerce HTTP API: card pay, tax, quotes, refunds, statements,
// accounting export, search, shipping, and voice transcription.
import { z } from "zod";
import { serviceClient } from "../supabase.js";
import { raise, nextNumber, isMissingSchema } from "../services/db.js";
import { quoteTax } from "../services/tax.js";
import { applyCreditMemo, applyPayment } from "../services/money.js";
import { createSalesInvoice, loadInvoice } from "../services/invoicing.js";
import { loadInvoicesForExport, toQuickBooksIif, toXeroCsv } from "../services/accounting.js";
import { sendMonthlyStatements, sendOverdueReminders, emailExistingStatement } from "../services/dunning.js";
import { runScheduledAutomations } from "../services/automation.js";
import { lookupTracking, notifyShipped, trackingUrl } from "../services/shipping.js";
import { extractOrderFields } from "../services/voice.js";
import { emailQuote } from "../email.js";
import { round2 } from "../services/ledger.js";
import { createOrder, fetchOrder, fetchPayment, verifyPaymentSignature, verifyWebhookSignature } from "../services/razorpay.js";
import { clientIdForUser } from "../helpers.js";
import { getSignedDownloadUrl, publicUrlFor, localFileUrl } from "../spaces.js";

export default async function commerceRoutes(fastify) {
  fastify.get("/api/commerce/status", async (req) => {
    req.requireAuth();
    const tables = ["quotes", "credit_memos", "statements", "shipments", "inventory_items", "metal_rates", "qr_tags"];
    const missing = [];
    for (const table of tables) {
      const { error } = await serviceClient.from(table).select("id").limit(1);
      if (error && isMissingSchema(error)) missing.push(table);
    }
    return {
      ready: missing.length === 0,
      missing,
      tax: "builtin",
      payments: "razorpay",
    };
  });

  fastify.post("/api/commerce/tax/quote", async (req) => {
    req.requirePermission("create_invoices");
    const body = z.object({
      state: z.string().min(2).max(2),
      postal: z.string().optional(),
      city: z.string().optional(),
      amount: z.number().nonnegative(),
      shipping: z.number().nonnegative().optional(),
    }).parse(req.body);
    return quoteTax({ toState: body.state, toZip: body.postal, toCity: body.city, amount: body.amount, shipping: body.shipping });
  });

  fastify.post("/api/invoices/:id/checkout", async (req) => {
    const user = req.requireAuth();
    const inv = await loadInvoice(req.params.id);
    if (!inv) {
      const e = new Error("Invoice not found");
      e.statusCode = 404;
      throw e;
    }
    await assertInvoicePayer(user, inv);
    const due = round2(Math.max(0, Number(inv.amount) - Number(inv.paid || 0)));
    if (due <= 0) {
      const e = new Error("This invoice is already paid");
      e.statusCode = 400;
      throw e;
    }
    const { default: config } = await import("../config.js");
    const order = await createOrder({
      amountMajor: due,
      currency: "USD",
      receipt: inv.invoice_number || inv.id,
      notes: { invoice_id: String(inv.id), client_id: String(inv.client_id) },
    });
    return {
      keyId: order.keyId,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      description: `Invoice ${inv.invoice_number || ""}`.trim(),
      company: config.company.name,
      customerName: inv.client?.name || "",
      email: inv.client?.email || "",
      phone: inv.client?.phone || "",
    };
  });

  fastify.post("/api/invoices/:id/razorpay/confirm", async (req) => {
    const user = req.requireAuth();
    const body = z.object({
      razorpay_order_id: z.string().min(3),
      razorpay_payment_id: z.string().min(3),
      razorpay_signature: z.string().min(8),
    }).parse(req.body);
    const { default: config } = await import("../config.js");
    const ok = verifyPaymentSignature({
      orderId: body.razorpay_order_id,
      paymentId: body.razorpay_payment_id,
      signature: body.razorpay_signature,
      secret: config.razorpay.keySecret,
    });
    if (!ok) {
      const e = new Error("Razorpay signature does not match");
      e.statusCode = 400;
      throw e;
    }
    const payment = await fetchPayment(body.razorpay_payment_id);
    const order = await fetchOrder(payment.order_id || body.razorpay_order_id);
    return settleRazorpay({
      payment,
      order,
      invoiceId: req.params.id,
      user,
      log: req.log,
    });
  });

  // Razorpay calls this after capture, even if the browser never reached /confirm.
  fastify.post("/api/razorpay/webhook", async (req) => {
    const { default: config } = await import("../config.js");
    const secret = config.razorpay.webhookSecret;
    if (!secret) {
      const e = new Error("Set RAZORPAY_WEBHOOK_SECRET, then retry.");
      e.statusCode = 503;
      throw e;
    }
    const signature = req.headers["x-razorpay-signature"];
    const raw = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
    if (!verifyWebhookSignature({ body: raw, signature, secret })) {
      const e = new Error("Razorpay webhook signature does not match");
      e.statusCode = 400;
      throw e;
    }
    const event = req.body || {};
    if (event.event !== "payment.captured") return { ok: true, ignored: true };
    const payment = event.payload?.payment?.entity;
    if (!payment?.id) return { ok: true, ignored: true };
    try {
      const order = payment.order_id ? await fetchOrder(payment.order_id) : null;
      const invoiceId = order?.notes?.invoice_id || payment.notes?.invoice_id;
      if (!invoiceId) return { ok: true, ignored: true };
      await settleRazorpay({ payment, order, invoiceId, user: null, log: req.log });
    } catch (err) {
      req.log.error({ err }, "razorpay webhook could not record the payment");
      if (err.statusCode === 400) return { ok: false, message: err.message };
      throw err;
    }
    return { ok: true };
  });

  fastify.get("/api/credit-memos", async (req) => {
    req.requirePermission("view_invoices");
    const { data, error } = await serviceClient.from("credit_memos")
      .select("*, client:clients(name, code), invoice:invoices(invoice_number)")
      .order("created_at", { ascending: false }).limit(200);
    raise(error);
    return { memos: data };
  });

  fastify.post("/api/invoices/:id/refund", async (req) => {
    const user = req.requirePermission("issue_refunds");
    const body = z.object({
      amount: z.number().positive(),
      cashRefund: z.number().nonnegative().optional(),
      toCard: z.boolean().optional(),
      reason: z.string().optional(),
    }).parse(req.body);
    const cashRefund = body.cashRefund || 0;
    return applyCreditMemo({
      invoiceId: req.params.id,
      amount: body.amount,
      cashRefund,
      reason: body.reason,
      actorId: user.isDev ? null : user.id,
      log: req.log,
    });
  });

  fastify.get("/api/statements", async (req) => {
    req.requirePermission("view_invoices");
    const { data, error } = await serviceClient.from("statements")
      .select("*, client:clients(name, code, email)")
      .order("period_end", { ascending: false }).limit(200);
    raise(error);
    return { statements: data };
  });

  fastify.post("/api/statements/send", async (req) => {
    const user = req.requirePermission("send_invoice");
    const body = z.object({
      periodStart: z.string().optional(),
      periodEnd: z.string().optional(),
    }).parse(req.body || {});
    return sendMonthlyStatements({ periodStart: body.periodStart, periodEnd: body.periodEnd, actorId: user.isDev ? null : user.id });
  });

  fastify.post("/api/statements/:id/send-to", async (req) => {
    req.requirePermission("send_invoice");
    const body = z.object({ to: z.string().email() }).parse(req.body || {});
    return emailExistingStatement(req.params.id, body.to);
  });

  fastify.post("/api/commerce/jobs/run", async (req) => {
    const user = req.requirePermission("manage_automations");
    const dunning = await sendOverdueReminders();
    await runScheduledAutomations();
    return { ok: true, dunning, actor: user.id };
  });

  fastify.get("/api/quotes", async (req) => {
    req.requirePermission("view_invoices");
    const { data, error } = await serviceClient.from("quotes")
      .select("*, items:quote_items(*), client:clients(id, name, code, email), card:cards(id, code, title)")
      .order("created_at", { ascending: false }).limit(200);
    raise(error);
    return { quotes: data };
  });

  fastify.post("/api/quotes", async (req) => {
    const user = req.requirePermission("create_invoices");
    const body = z.object({
      clientId: z.string().uuid(),
      validUntil: z.string().optional(),
      shipState: z.string().optional(),
      shipPostal: z.string().optional(),
      notes: z.string().optional(),
      items: z.array(z.object({
        description: z.string().min(1),
        quantity: z.number().positive().default(1),
        unitPrice: z.number().nonnegative(),
      })).min(1),
    }).parse(req.body);
    const { data: client, error: clientErr } = await serviceClient.from("clients").select("*").eq("id", body.clientId).single();
    if (clientErr || !client) {
      const e = new Error("Client not found");
      e.statusCode = 404;
      throw e;
    }
    const lines = body.items.map((it, i) => ({
      description: it.description,
      quantity: it.quantity,
      unit_price: it.unitPrice,
      total: round2(it.quantity * it.unitPrice),
      sort_order: i,
    }));
    const subtotal = round2(lines.reduce((s, it) => s + it.total, 0));
    const state = (body.shipState || client.state || client.metadata?.state || "").toUpperCase();
    const postal = body.shipPostal || client.postal_code || client.metadata?.postal_code || "";
    const tax = await quoteTax({ toState: state, toZip: postal, amount: subtotal });
    const quoteNumber = await nextNumber("quotes", "quote_number", "QTE");
    const { data: quote, error } = await serviceClient.from("quotes").insert({
      quote_number: quoteNumber,
      client_id: client.id,
      status: "draft",
      subtotal,
      state_tax: tax.stateTax,
      local_tax: tax.localTax,
      tax_rate: tax.rate,
      tax_jurisdiction: tax.jurisdiction,
      total: round2(subtotal + tax.stateTax + tax.localTax),
      valid_until: body.validUntil || null,
      ship_state: state || null,
      ship_postal: postal || null,
      notes: body.notes || null,
      created_by: user.isDev ? null : user.id,
    }).select().single();
    raise(error);
    const { error: itemErr } = await serviceClient.from("quote_items").insert(lines.map(it => ({ ...it, quote_id: quote.id })));
    raise(itemErr);
    quote.items = lines;
    quote.tax_source = tax.source;
    return quote;
  });

  fastify.post("/api/quotes/:id/send", async (req) => {
    req.requirePermission("send_invoice");
    const quote = await loadQuote(req.params.id);
    const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(quote.total));
    if (quote.client?.email) {
      await emailQuote({
        to: quote.client.email,
        clientName: quote.client.name,
        quoteNumber: quote.quote_number,
        total: usd,
        validUntil: quote.valid_until,
      });
    }
    await serviceClient.from("quotes").update({ status: "sent" }).eq("id", quote.id);
    return { ok: true };
  });

  fastify.post("/api/quotes/:id/accept", async (req) => {
    const user = req.requirePermission("create_invoices");
    const quote = await loadQuote(req.params.id);
    let card = null;
    if (quote.card_id) {
      const { data } = await serviceClient.from("cards").select("*").eq("id", quote.card_id).maybeSingle();
      card = data;
    }
    if (!card) card = await quoteToOrder(quote, user);
    await serviceClient.from("quotes").update({ status: "accepted", card_id: card.id }).eq("id", quote.id);
    card = await attachCardDetail(card, req);
    return { ok: true, cardId: card.id, code: card.code || null, card };
  });

  fastify.post("/api/quotes/:id/invoice", async (req) => {
    const user = req.requirePermission("create_invoices");
    const quote = await loadQuote(req.params.id);
    let cardId = quote.card_id;
    if (!cardId) {
      const card = await quoteToOrder(quote, user);
      cardId = card.id;
    }
    const inv = quote.invoice_id
      ? await loadInvoice(quote.invoice_id)
      : await createSalesInvoice({
        clientId: quote.client_id,
        cardId,
        items: (quote.items || []).map(it => ({
          description: it.description, quantity: Number(it.quantity), unit_price: Number(it.unit_price),
        })),
        shipState: quote.ship_state,
        shipPostal: quote.ship_postal,
        notes: `From estimate ${quote.quote_number}`,
        actorId: user.isDev ? null : user.id,
      });
    await serviceClient.from("quotes").update({
      status: "invoiced", card_id: cardId, invoice_id: inv.id,
    }).eq("id", quote.id);
    return { ok: true, invoice: inv, cardId };
  });

  fastify.get("/api/shipments", async (req) => {
    req.requireAuth();
    const { data, error } = await serviceClient.from("shipments")
      .select("*, card:cards(id, code, title), client:clients(name)")
      .order("shipped_at", { ascending: false }).limit(200);
    raise(error);
    return { shipments: data };
  });

  fastify.post("/api/shipments", async (req) => {
    const user = req.requireAuth();
    const body = z.object({
      cardId: z.string().uuid(),
      carrier: z.enum(["ups", "fedex", "usps"]),
      trackingNumber: z.string().min(4),
    }).parse(req.body);
    const { data: card, error: cardErr } = await serviceClient.from("cards")
      .select("id, code, title, client_id, client:clients(id, name, email, phone)")
      .eq("id", body.cardId).single();
    if (cardErr || !card) {
      const e = new Error("Order not found");
      e.statusCode = 404;
      throw e;
    }
    const tracked = await lookupTracking({ carrier: body.carrier, trackingNumber: body.trackingNumber.trim() });
    const { data: row, error } = await serviceClient.from("shipments").insert({
      card_id: card.id,
      client_id: card.client_id,
      carrier: body.carrier,
      tracking_number: body.trackingNumber.trim(),
      status: tracked.status || "shipped",
      tracking_url: tracked.trackingUrl || trackingUrl(body.carrier, body.trackingNumber.trim()),
      events: tracked.events || [],
      created_by: user.isDev ? null : user.id,
    }).select().single();
    raise(error);
    const notice = await notifyShipped({
      client: card.client,
      cardCode: card.code || card.title,
      carrier: body.carrier,
      trackingNumber: row.tracking_number,
      url: row.tracking_url,
    });
    const { runAutomations } = await import("../services/automation.js");
    await runAutomations({
      event: "shipment_added",
      entityId: row.id,
      context: { card, client: card.client },
    });
    return { shipment: row, notice, tracking: tracked };
  });

  fastify.get("/api/search", async (req) => {
    const user = req.requireAuth();
    const q = String(req.query.q || "").trim().replace(/[%_,.*()'"\\]/g, "");
    if (q.length < 2) return { q, results: [] };
    const like = `%${q}%`;
    let clientId = null;
    if (user.roleId === "client") {
      const { data: link } = await serviceClient.from("client_sub_users")
        .select("client_id").eq("auth_user_id", user.id).eq("is_active", true).limit(1).maybeSingle();
      clientId = link?.client_id || "00000000-0000-0000-0000-000000000000";
    }
    const cardQ = (column) => {
      let query = serviceClient.from("cards").select("id, code, title").ilike(column, like).limit(8);
      if (clientId) query = query.eq("client_id", clientId);
      return query;
    };
    const invoiceQ = serviceClient.from("invoices").select("id, invoice_number, amount").ilike("invoice_number", like).limit(8);
    const [boards, cardsByTitle, cardsByCode, clients, invoices, files] = await Promise.all([
      clientId ? { data: [] } : serviceClient.from("boards").select("id, name").ilike("name", like).limit(8),
      cardQ("title"),
      cardQ("code"),
      clientId
        ? serviceClient.from("clients").select("id, code, name").eq("id", clientId).ilike("name", like).limit(8)
        : serviceClient.from("clients").select("id, code, name").ilike("name", like).limit(8),
      clientId ? invoiceQ.eq("client_id", clientId) : invoiceQ,
      serviceClient.from("files").select("id, filename, owner_type, owner_id").ilike("filename", like).limit(8),
    ]);
    let fileRows = files.data || [];
    if (clientId) {
      const ownerIds = [...new Set(fileRows.map(f => f.owner_id).filter(Boolean))];
      const allowed = new Set();
      if (ownerIds.length) {
        const [cardHits, invoiceHits] = await Promise.all([
          serviceClient.from("cards").select("id").eq("client_id", clientId).in("id", ownerIds),
          serviceClient.from("invoices").select("id").eq("client_id", clientId).in("id", ownerIds),
        ]);
        for (const row of cardHits.data || []) allowed.add(row.id);
        for (const row of invoiceHits.data || []) allowed.add(row.id);
      }
      fileRows = fileRows.filter(f =>
        (f.owner_type === "client" && f.owner_id === clientId) || allowed.has(f.owner_id)
      );
    }
    const results = [];
    const seenCards = new Set();
    for (const b of boards.data || []) results.push({ type: "board", id: b.id, title: b.name });
    for (const c of [...(cardsByTitle.data || []), ...(cardsByCode.data || [])]) {
      if (seenCards.has(c.id)) continue;
      seenCards.add(c.id);
      results.push({ type: "card", id: c.id, title: c.title, code: c.code });
    }
    for (const c of clients.data || []) results.push({ type: "client", id: c.id, title: c.name, code: c.code });
    for (const i of invoices.data || []) results.push({ type: "invoice", id: i.id, title: i.invoice_number, amount: i.amount });
    for (const f of fileRows) results.push({ type: "file", id: f.id, title: f.filename, ownerType: f.owner_type, ownerId: f.owner_id });
    return { q, results };
  });

  fastify.post("/api/voice/transcribe", async (req) => {
    req.requireAuth();
    let transcript = "";
    if (req.isMultipart && req.isMultipart()) {
      for await (const part of req.parts()) {
        if (part.type === "file") await part.toBuffer();
        else if (part.fieldname === "transcript") transcript = String(part.value || "");
      }
    } else {
      transcript = String(req.body?.transcript || "");
    }
    return { transcript, source: transcript ? "browser" : "none", fields: extractOrderFields(transcript) };
  });

  fastify.get("/api/commerce/export/quickbooks", async (req, reply) => {
    req.requirePermission("export_data");
    const rows = await loadInvoicesForExport();
    reply.header("Content-Type", "text/plain; charset=utf-8");
    reply.header("Content-Disposition", "attachment; filename=\"aurum-quickbooks.iif\"");
    return reply.send(toQuickBooksIif(rows));
  });

  fastify.get("/api/commerce/export/xero", async (req, reply) => {
    req.requirePermission("export_data");
    const rows = await loadInvoicesForExport();
    reply.header("Content-Type", "text/csv; charset=utf-8");
    reply.header("Content-Disposition", "attachment; filename=\"aurum-xero-invoices.csv\"");
    return reply.send(toXeroCsv(rows));
  });
}

async function assertInvoicePayer(user, inv) {
  const staff = user.roleId === "owner" || user.isDev || (user.permissions || []).includes("record_payment");
  if (staff) return;
  const myClientId = await clientIdForUser(user);
  if (!myClientId || myClientId !== inv.client_id) {
    const e = new Error("You can only pay your own invoice");
    e.statusCode = 403;
    throw e;
  }
}

async function settleRazorpay({ payment, order, invoiceId, user, log }) {
  if (payment?.status !== "captured") {
    const e = new Error(`Razorpay payment is ${payment?.status || "incomplete"}`);
    e.statusCode = 400;
    throw e;
  }
  const inv = await loadInvoice(invoiceId);
  if (!inv) {
    const e = new Error("Invoice not found");
    e.statusCode = 404;
    throw e;
  }
  if (user) await assertInvoicePayer(user, inv);
  const orderNotes = order?.notes || {};
  const payNotes = payment.notes || {};
  if (!order?.id || !payment.order_id || String(order.id) !== String(payment.order_id)) {
    const e = new Error("This payment does not belong to that order");
    e.statusCode = 400;
    throw e;
  }
  if (String(orderNotes.invoice_id || "") !== String(inv.id)) {
    const e = new Error("This order does not belong to that invoice");
    e.statusCode = 400;
    throw e;
  }
  if (payNotes.invoice_id && String(payNotes.invoice_id) !== String(inv.id)) {
    const e = new Error("This payment does not belong to that invoice");
    e.statusCode = 400;
    throw e;
  }
  if (orderNotes.client_id && String(orderNotes.client_id) !== String(inv.client_id)) {
    const e = new Error("This order does not belong to that client");
    e.statusCode = 400;
    throw e;
  }
  const due = round2(Math.max(0, Number(inv.amount) - Number(inv.paid || 0)));
  const amount = round2(Number(payment.amount) / 100);
  if (!(amount > 0) || amount - due > 0.009) {
    const e = new Error("Payment amount is more than the balance due");
    e.statusCode = 400;
    throw e;
  }
  return applyPayment({
    invoiceId: inv.id,
    amount,
    mode: "online_gateway",
    gatewayPaymentId: payment.id,
    notes: `Razorpay ${payment.id}`,
    actorId: user && !user.isDev ? user.id : null,
    log,
  });
}

async function loadQuote(id) {
  const { data, error } = await serviceClient.from("quotes")
    .select("*, items:quote_items(*), client:clients(*)")
    .eq("id", id).single();
  if (error || !data) {
    const e = new Error("Quote not found");
    e.statusCode = 404;
    throw e;
  }
  return data;
}

// The cards row alone has no photos, comments, or checklists. Make order /
// Edit order need those joined in, or the client rebuilds an empty card.
async function attachCardDetail(card, req) {
  if (!card?.id) return card;
  const [comments, checklists, files] = await Promise.all([
    serviceClient.from("card_comments").select("*").eq("card_id", card.id).order("created_at", { ascending: false }),
    serviceClient.from("card_checklists").select("*, items:card_checklist_items(*)").eq("card_id", card.id),
    serviceClient.from("files").select("*").eq("owner_type", "card").eq("owner_id", card.id),
  ]);
  if (comments.error || checklists.error || files.error) return card;
  const origin = `${req.protocol}://${req.headers.host}`;
  const withUrl = async (f) => {
    let url = localFileUrl(f.spaces_key, origin);
    if (!url && f.spaces_key) {
      try {
        url = f.visibility === "public" ? publicUrlFor(f.spaces_key) : await getSignedDownloadUrl(f.spaces_key);
      } catch {
        url = null;
      }
    }
    return { ...f, url };
  };
  return {
    ...card,
    comments: comments.data || [],
    checklists: checklists.data || [],
    files: await Promise.all((files.data || []).map(withUrl)),
  };
}

async function quoteToOrder(quote, user) {
  const { data: boards } = await serviceClient.from("boards").select("id, name").eq("archived", false).limit(30);
  const board = (boards || []).find(b => /design|order/i.test(b.name)) || boards?.[0];
  if (!board) {
    const e = new Error("Create a board before turning a quote into an order");
    e.statusCode = 400;
    throw e;
  }
  const { data: cols } = await serviceClient.from("board_columns").select("id, name, sort_order").eq("board_id", board.id).order("sort_order");
  const col = (cols || []).find(c => /order confirmed|confirmed order/i.test(c.name))
    || (cols || []).find(c => /confirmed/i.test(c.name) && !/awaiting/i.test(c.name))
    || cols?.[0];
  if (!col) {
    const e = new Error("The order board has no columns");
    e.statusCode = 400;
    throw e;
  }
  const { data: tail } = await serviceClient.from("cards").select("position").eq("column_id", col.id).order("position", { ascending: false }).limit(1);
  const code = await nextNumber("cards", "code", "ORD");
  const title = quote.items?.[0]?.description || quote.quote_number;
  const { data: card, error } = await serviceClient.from("cards").insert({
    code,
    board_id: board.id,
    column_id: col.id,
    title,
    description: quote.notes || `Accepted estimate ${quote.quote_number}`,
    client_id: quote.client_id,
    budget: Number(quote.total),
    final_price: Number(quote.total),
    position: (tail?.[0]?.position ?? -1) + 1,
    created_by: user.isDev ? null : user.id,
    labels: ["Quote"],
  }).select().single();
  if (error) raise(error);
  return card;
}
