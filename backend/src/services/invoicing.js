// Create a USD invoice with state and local sales tax, and render its PDF.
import { serviceClient } from "../supabase.js";
import { nextNumber, raise } from "./db.js";
import { round2 } from "./ledger.js";
import { quoteTax } from "./tax.js";
import { renderInvoicePdf } from "./pdf.js";
import { syncCreditStatus } from "./money.js";
import { buildObjectKey, readObjectBuffer, uploadObject } from "../spaces.js";

export async function loadInvoice(idOrNumber) {
  const isUuid = /^[0-9a-f-]{36}$/i.test(String(idOrNumber || ""));
  let q = serviceClient.from("invoices").select("*, items:invoice_items(*), client:clients(*)");
  q = isUuid ? q.eq("id", idOrNumber) : q.eq("invoice_number", idOrNumber);
  const { data, error } = await q.maybeSingle();
  if (error) raise(error);
  return data;
}

export function shipToOf(client, override = {}) {
  const meta = client?.metadata || {};
  return {
    line: override.line || client?.address_line || meta.address_line || "",
    city: override.city || client?.city || meta.city || "",
    state: (override.state || client?.state || meta.state || "").toUpperCase(),
    postal: override.postal || client?.postal_code || meta.postal_code || "",
    name: client?.name || "",
    email: client?.email || "",
    phone: client?.phone || "",
  };
}

export async function createSalesInvoice({
  clientId, cardId, items, shipState, shipPostal, discount = 0, notes, dueDate, issueDate, actorId,
  shipping = 0, metadata = null,
}) {
  const lines = (items || []).map(it => {
    const quantity = Number(it.quantity ?? 1);
    const unit = Number(it.unit_price ?? it.unitPrice);
    return {
      description: String(it.description || "Jewelry"),
      quantity,
      unit_price: unit,
      total: round2(quantity * unit),
    };
  }).filter(it => it.description && Number.isFinite(it.unit_price));
  if (!lines.length) {
    const e = new Error("Add at least one line item");
    e.statusCode = 400;
    throw e;
  }

  const { data: client, error: clientErr } = await serviceClient.from("clients").select("*").eq("id", clientId).single();
  if (clientErr || !client) {
    const e = new Error("Client not found");
    e.statusCode = 404;
    throw e;
  }
  const ship = shipToOf(client, { state: shipState, postal: shipPostal });
  const subtotal = round2(lines.reduce((s, it) => s + it.total, 0));
  const discounted = round2(Math.max(0, subtotal - Number(discount || 0)));
  const shipAmt = round2(Number(shipping) || 0);
  const tax = await quoteTax({ toState: ship.state, toZip: ship.postal, amount: discounted, shipping: shipAmt });
  const total = round2(discounted + shipAmt + tax.stateTax + tax.localTax);
  const today = new Date().toISOString().slice(0, 10);
  const due = dueDate || addDays(today, 30);
  const meta = { ...(metadata && typeof metadata === "object" ? metadata : {}) };
  if (shipAmt) meta.shipping = shipAmt;

  const row = {
    client_id: clientId,
    card_id: cardId || null,
    issue_date: issueDate || today,
    due_date: due,
    amount: total,
    paid: 0,
    currency: "USD",
    status: "unpaid",
    subtotal: discounted,
    state_tax: tax.stateTax,
    local_tax: tax.localTax,
    tax_amount: tax.tax,
    tax_rate: tax.rate,
    tax_jurisdiction: tax.jurisdiction,
    ship_state: ship.state || null,
    ship_postal: ship.postal || null,
    bill_to: ship,
    discount: Number(discount || 0),
    notes: notes || null,
    created_by: actorId || null,
    metadata: Object.keys(meta).length ? meta : undefined,
  };

  let inv = null;
  let error = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    row.invoice_number = await nextNumber("invoices", "invoice_number", "INV");
    const inserted = await serviceClient.from("invoices").insert(row).select("*").single();
    inv = inserted.data;
    error = inserted.error;
    const dupNumber = error?.code === "23505"
      && /invoice_number/i.test(`${error.message || ""} ${error.details || ""} ${error.hint || ""}`);
    if (dupNumber) continue;
    break;
  }
  if (error && isUnknownColumn(error)) {
    const e = new Error("Run backend/db/us-commerce.sql in the Supabase SQL editor, then retry.");
    e.statusCode = 503;
    throw e;
  }
  if (error) raise(error);

  const itemRows = lines.map((it, i) => ({ ...it, invoice_id: inv.id, sort_order: i }));
  const { error: itemErr } = await serviceClient.from("invoice_items").insert(itemRows);
  if (itemErr) raise(itemErr);

  const outstanding = round2(Number(client.outstanding || 0) + total);
  await serviceClient.from("clients").update({ outstanding }).eq("id", clientId);
  const credit = await syncCreditStatus(clientId);

  if (actorId) {
    await serviceClient.from("audit_log").insert({
      actor_id: actorId, action: "invoice_created", entity_type: "invoice", entity_id: inv.id,
      meta: { invoice_number: inv.invoice_number, amount: total, tax: tax.tax, source: tax.source },
    });
  }

  const { runAutomations } = await import("./automation.js");
  if (credit.event) {
    await runAutomations({ event: credit.event, entityId: `${clientId}:${credit.event}`, context: { client: credit.client, invoice: inv } });
  }
  inv.items = itemRows;
  inv.client = client;
  inv.tax_source = tax.source;
  inv.tax_warning = tax.warning || null;
  return inv;
}

const FILE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function fileBelongsToInvoiceClient(invoice, file) {
  if (!file || !String(file.content_type || "").startsWith("image/")) return false;
  if (file.owner_type === "invoice" && invoice?.id && String(file.owner_id) === String(invoice.id)) return true;
  if (file.owner_type !== "card" || !invoice?.client_id) return false;
  const { data: card } = await serviceClient.from("cards").select("client_id").eq("id", file.owner_id).maybeSingle();
  return !!(card && card.client_id === invoice.client_id);
}

/** Keep only photo file ids this invoice is allowed to show. */
export async function keptLineImageIds(invoice, ids) {
  const out = [];
  for (const raw of ids || []) {
    const id = String(raw || "");
    if (!FILE_UUID.test(id)) {
      out.push("");
      continue;
    }
    const { data, error } = await serviceClient.from("files")
      .select("id, owner_type, owner_id, content_type")
      .eq("id", id)
      .maybeSingle();
    if (error || !data || !(await fileBelongsToInvoiceClient(invoice, data))) out.push("");
    else out.push(id);
  }
  return out;
}

async function loadInvoiceLineImages(inv) {
  const ids = (inv.metadata && Array.isArray(inv.metadata.line_image_ids)) ? inv.metadata.line_image_ids : [];
  const out = [];
  for (const fileId of ids) {
    const id = String(fileId || "");
    if (!FILE_UUID.test(id)) {
      out.push(null);
      continue;
    }
    const { data } = await serviceClient.from("files")
      .select("id, owner_type, owner_id, content_type, spaces_key")
      .eq("id", id)
      .maybeSingle();
    if (!data || !(await fileBelongsToInvoiceClient(inv, data))) {
      out.push(null);
      continue;
    }
    try {
      const buf = await readObjectBuffer(data.spaces_key);
      out.push(buf && buf.length >= 32 && buf.length <= 2_500_000 ? buf : null);
    } catch (err) {
      console.warn("[invoice pdf] photo skipped:", err.message);
      out.push(null);
    }
  }
  return out;
}

export async function invoicePdfBuffer(idOrNumber) {
  const { default: config } = await import("../config.js");
  const inv = await loadInvoice(idOrNumber);
  if (!inv) return null;
  try {
    inv.lineImageBuffers = await loadInvoiceLineImages(inv);
  } catch (err) {
    console.warn("[invoice pdf] photos skipped:", err.message);
  }
  const pdf = renderInvoicePdf(inv, config.company);
  try {
    const key = buildObjectKey({ ownerType: "invoice", ownerId: inv.id, filename: `${inv.invoice_number}.pdf` });
    await uploadObject({ key, body: pdf, contentType: "application/pdf" });
    await serviceClient.from("invoices").update({ pdf_spaces_key: key }).eq("id", inv.id);
  } catch (err) {
    console.warn("[invoice pdf] storage skipped:", err.message);
  }
  return { pdf, invoice: inv };
}

export async function createInvoiceForCard(card, actorId) {
  if (!card?.client_id) return null;
  const { data: existing } = await serviceClient.from("invoices").select("id, invoice_number").eq("card_id", card.id).limit(1);
  if (existing?.length) return existing[0];
  const price = Number(card.final_price || card.budget || 0);
  if (!(price > 0)) return null;
  return createSalesInvoice({
    clientId: card.client_id,
    cardId: card.id,
    items: [{ description: card.title || card.code || "Custom order", quantity: 1, unit_price: price }],
    notes: `Order ${card.code || ""}`.trim(),
    actorId,
  });
}

function addDays(iso, days) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isUnknownColumn(error) {
  return error?.code === "42703" || error?.code === "PGRST204" || /column/i.test(error?.message || "");
}
