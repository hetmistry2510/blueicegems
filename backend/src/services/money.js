// Record a payment, release a credit hold, and apply a credit memo.
import { serviceClient } from "../supabase.js";
import { raise } from "./db.js";
import { balanceAfterMemo, round2 } from "./ledger.js";
import { emailPaymentReceipt } from "../email.js";

function usd(n) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(n) || 0);
}

export async function syncCreditStatus(clientId) {
  const { data: cl, error } = await serviceClient.from("clients")
    .select("id, name, email, phone, status, outstanding, credit_limit")
    .eq("id", clientId)
    .single();
  if (error || !cl) return { client: cl, event: null };
  const limit = Number(cl.credit_limit) || 0;
  const out = Number(cl.outstanding) || 0;
  if (limit <= 0) return { client: cl, event: null };
  if (out > limit && cl.status !== "credit-hold") {
    await serviceClient.from("clients").update({ status: "credit-hold" }).eq("id", clientId);
    return { client: { ...cl, status: "credit-hold" }, event: "credit_exceeded" };
  }
  if (out <= limit && cl.status === "credit-hold") {
    await serviceClient.from("clients").update({ status: "active" }).eq("id", clientId);
    return { client: { ...cl, status: "active" }, event: "credit_released" };
  }
  if (out >= limit * 0.8 && out <= limit) return { client: cl, event: "credit_warning" };
  return { client: cl, event: null };
}

export async function applyPayment({ invoiceId, amount, mode, paidAt, notes, actorId, stripePaymentIntent, stripeChargeId, gatewayPaymentId, log }) {
  if (gatewayPaymentId) stripePaymentIntent = stripePaymentIntent || gatewayPaymentId;
  if (stripePaymentIntent) {
    const { data: existing, error: existErr } = await serviceClient.from("payments")
      .select("*")
      .eq("stripe_payment_intent", stripePaymentIntent)
      .maybeSingle();
    if (existErr) raise(existErr);
    if (existing) return { ok: true, duplicate: true, payment: existing };
  }

  const { data: inv, error: invErr } = await serviceClient.from("invoices")
    .select("*, client:clients(id, name, email, phone, outstanding, credit_limit, status)")
    .eq("id", invoiceId)
    .single();
  if (invErr || !inv) {
    const e = new Error("Invoice not found");
    e.statusCode = 404;
    throw e;
  }

  const payRow = {
    invoice_id: inv.id,
    client_id: inv.client_id,
    amount,
    mode,
    direction: "in",
    paid_at: paidAt ?? new Date().toISOString(),
    recorded_by: actorId || null,
    notes: notes || null,
  };
  if (stripePaymentIntent) payRow.stripe_payment_intent = stripePaymentIntent;
  if (stripeChargeId) payRow.stripe_charge_id = stripeChargeId;

  let { data: pay, error: payErr } = await serviceClient.from("payments").insert(payRow).select().single();
  if (payErr && isUnknownColumn(payErr)) {
    delete payRow.direction;
    delete payRow.stripe_payment_intent;
    delete payRow.stripe_charge_id;
    if (stripePaymentIntent) payRow.notes = `${notes || ""} stripe:${stripePaymentIntent}`.trim();
    const retry = await serviceClient.from("payments").insert(payRow).select().single();
    pay = retry.data;
    payErr = retry.error;
  }
  if (payErr) raise(payErr);

  const newPaid = round2(Number(inv.paid) + Number(amount));
  const status = newPaid >= Number(inv.amount) - 0.009 ? "paid" : newPaid > 0 ? "partial" : "unpaid";
  await serviceClient.from("invoices").update({ paid: newPaid, status }).eq("id", inv.id);

  const newOutstanding = round2(Math.max(0, Number(inv.client?.outstanding || 0) - Number(amount)));
  await serviceClient.from("clients").update({ outstanding: newOutstanding }).eq("id", inv.client_id);

  const credit = await syncCreditStatus(inv.client_id);

  if (actorId) {
    await serviceClient.from("audit_log").insert({
      actor_id: actorId,
      action: "payment_recorded",
      entity_type: "payment",
      entity_id: pay.id,
      meta: { amount, invoice_id: inv.id, mode, stripe_payment_intent: stripePaymentIntent || null },
    });
  }

  if (inv.client?.email) {
    try {
      await emailPaymentReceipt({
        to: inv.client.email,
        clientName: inv.client.name,
        receiptNumber: pay.receipt_number ?? pay.id,
        amount: usd(amount),
        invoiceNumber: inv.invoice_number,
        paidAt: (paidAt || new Date().toISOString()).slice(0, 10),
      });
    } catch (mailErr) {
      log?.warn?.({ mailErr: mailErr?.message }, "receipt email failed");
    }
  }

  const { runAutomations } = await import("./automation.js");
  await runAutomations({
    event: "payment_received",
    entityId: pay.id,
    context: { invoice: inv, payment: pay, client: credit.client },
  });
  if (credit.event === "credit_released") {
    await runAutomations({
      event: "payment_received",
      entityId: `${inv.client_id}:released`,
      context: { client: credit.client, invoice: inv },
    });
  }

  return { ok: true, payment: pay, newPaid, newStatus: status, creditHoldReleased: credit.event === "credit_released" };
}

export async function applyCreditMemo({ invoiceId, amount, cashRefund, reason, actorId, log }) {
  const { data: inv, error } = await serviceClient.from("invoices")
    .select("*, client:clients(id, name, email, outstanding)")
    .eq("id", invoiceId)
    .single();
  if (error || !inv) {
    const e = new Error("Invoice not found");
    e.statusCode = 404;
    throw e;
  }

  const cash = round2(cashRefund || 0);
  const next = balanceAfterMemo(
    { amount: inv.amount, paid: inv.paid, outstanding: inv.client?.outstanding || 0 },
    { credit: amount, cashRefund: cash },
  );

  const { nextNumber } = await import("./db.js");
  const memoNumber = await nextNumber("credit_memos", "memo_number", "CM");
  const { data: memo, error: memoErr } = await serviceClient.from("credit_memos").insert({
    memo_number: memoNumber,
    invoice_id: inv.id,
    client_id: inv.client_id,
    amount: round2(amount),
    cash_refund: cash,
    reason: reason || null,
    stripe_refund_id: null,
    created_by: actorId || null,
  }).select().single();
  if (memoErr) raise(memoErr);

  await serviceClient.from("invoices").update({
    amount: next.amount,
    paid: next.paid,
    status: next.status,
  }).eq("id", inv.id);
  await serviceClient.from("clients").update({ outstanding: next.outstanding }).eq("id", inv.client_id);
  await syncCreditStatus(inv.client_id);

  if (actorId) {
    await serviceClient.from("audit_log").insert({
      actor_id: actorId,
      action: cash > 0 ? "card_refund" : "credit_memo",
      entity_type: "credit_memo",
      entity_id: memo.id,
      meta: { amount, cash_refund: cash, invoice_id: inv.id },
    });
  }
  log?.info?.({ memo: memo.memo_number }, "credit memo recorded");
  return { memo, invoice: { id: inv.id, ...next } };
}

function isUnknownColumn(error) {
  return error?.code === "42703" || error?.code === "PGRST204" || /column/i.test(error?.message || "");
}
