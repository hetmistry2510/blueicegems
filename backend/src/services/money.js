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

  const booked = await bookPayment({
    invoiceId: inv.id,
    clientId: inv.client_id,
    amount,
    mode,
    paidAt,
    notes,
    actorId,
    gatewayPaymentId: stripePaymentIntent,
    stripeChargeId,
  });
  if (booked.duplicate) return { ok: true, duplicate: true, payment: booked.payment };
  const pay = booked.payment;
  const applied = booked.applied;
  const newPaid = booked.newPaid;
  const status = booked.newStatus;

  const credit = await syncCreditStatus(inv.client_id);

  if (actorId) {
    await serviceClient.from("audit_log").insert({
      actor_id: actorId,
      action: "payment_recorded",
      entity_type: "payment",
      entity_id: pay.id,
      meta: { amount: applied, invoice_id: inv.id, mode, stripe_payment_intent: stripePaymentIntent || null },
    });
  }

  if (inv.client?.email) {
    try {
      await emailPaymentReceipt({
        to: inv.client.email,
        clientName: inv.client.name,
        receiptNumber: pay.receipt_number ?? pay.id,
        amount: usd(applied),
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
  if (cash > 0) {
    const refund = {
      invoice_id: inv.id,
      client_id: inv.client_id,
      amount: cash,
      mode: "cash",
      direction: "out",
      notes: reason ? `Credit memo refund: ${reason}` : "Credit memo refund",
      recorded_by: actorId || null,
    };
    let payIns = await serviceClient.from("payments").insert(refund).select("id").maybeSingle();
    if (payIns.error && isUnknownColumn(payIns.error)) {
      delete refund.direction;
      refund.notes = `Refund out: ${refund.notes}`;
      payIns = await serviceClient.from("payments").insert(refund).select("id").maybeSingle();
    }
    if (payIns.error) log?.warn?.({ err: payIns.error.message }, "refund payment row failed");
  }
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

function isMissingPaymentFn(error) {
  if (!error) return false;
  const msg = `${error.message || ""} ${error.details || ""}`;
  return error.code === "PGRST202" || error.code === "42883" || /record_capped_payment/i.test(msg);
}

// Cap at the balance and add it with paid = paid + amount inside one transaction.
// Two payments that both read paid = 0 cannot both apply the full amount.
async function bookPayment({ invoiceId, clientId, amount, mode, paidAt, notes, actorId, gatewayPaymentId, stripeChargeId }) {
  const requested = round2(amount);
  if (!(requested > 0)) {
    const e = new Error("Payment amount must be greater than zero");
    e.statusCode = 400;
    throw e;
  }
  const rpc = await serviceClient.rpc("record_capped_payment", {
    p_invoice_id: invoiceId,
    p_amount: requested,
    p_mode: mode,
    p_paid_at: paidAt || new Date().toISOString(),
    p_notes: notes || null,
    p_actor: actorId || null,
    p_gateway: gatewayPaymentId || null,
    p_direction: "in",
  });
  if (!rpc.error) {
    const row = rpc.data || {};
    const payment = row.payment || {};
    if (stripeChargeId && payment.id) {
      await serviceClient.from("payments").update({ stripe_charge_id: stripeChargeId }).eq("id", payment.id);
      payment.stripe_charge_id = stripeChargeId;
    }
    return {
      payment,
      applied: round2(row.applied),
      newPaid: round2(row.newPaid),
      newStatus: row.newStatus,
    };
  }
  if (!isMissingPaymentFn(rpc.error)) {
    const msg = rpc.error.message || "Payment failed";
    if (/nothing due/i.test(msg)) {
      const e = new Error("Nothing due on this invoice");
      e.statusCode = 400;
      throw e;
    }
    if (/invoice not found/i.test(msg)) {
      const e = new Error("Invoice not found");
      e.statusCode = 404;
      throw e;
    }
    if ((rpc.error.code === "23505" || /duplicate|unique/i.test(msg)) && gatewayPaymentId) {
      const { data: existing } = await serviceClient.from("payments")
        .select("*")
        .eq("stripe_payment_intent", gatewayPaymentId)
        .maybeSingle();
      if (existing) {
        return { payment: existing, applied: round2(existing.amount), newPaid: null, newStatus: null, duplicate: true };
      }
    }
    raise(rpc.error);
  }
  return bookPaymentFallback({
    invoiceId, clientId, amount: requested, mode, paidAt, notes, actorId, gatewayPaymentId, stripeChargeId,
  });
}

async function bookPaymentFallback({ invoiceId, clientId, amount, mode, paidAt, notes, actorId, gatewayPaymentId, stripeChargeId }) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: fresh, error } = await serviceClient.from("invoices")
      .select("id, amount, paid, client_id")
      .eq("id", invoiceId)
      .single();
    if (error || !fresh) {
      const e = new Error("Invoice not found");
      e.statusCode = 404;
      throw e;
    }
    const due = round2(Math.max(0, Number(fresh.amount) - Number(fresh.paid || 0)));
    const applied = round2(Math.min(amount, due));
    if (!(applied > 0)) {
      const e = new Error("Nothing due on this invoice");
      e.statusCode = 400;
      throw e;
    }
    const newPaid = round2(Number(fresh.paid || 0) + applied);
    const newStatus = newPaid >= Number(fresh.amount) - 0.009 ? "paid" : "partial";
    const updated = await serviceClient.from("invoices")
      .update({ paid: newPaid, status: newStatus })
      .eq("id", fresh.id)
      .eq("paid", fresh.paid)
      .select("id");
    if (updated.error) raise(updated.error);
    if (!updated.data?.length) continue;
    const { data: client } = await serviceClient.from("clients").select("outstanding").eq("id", fresh.client_id).single();
    if (client) {
      const outstanding = round2(Math.max(0, Number(client.outstanding || 0) - applied));
      await serviceClient.from("clients")
        .update({ outstanding })
        .eq("id", fresh.client_id)
        .eq("outstanding", client.outstanding);
    }
    const payRow = {
      invoice_id: invoiceId,
      client_id: clientId || fresh.client_id,
      amount: applied,
      mode,
      direction: "in",
      paid_at: paidAt || new Date().toISOString(),
      recorded_by: actorId || null,
      notes: notes || null,
    };
    if (gatewayPaymentId) payRow.stripe_payment_intent = gatewayPaymentId;
    if (stripeChargeId) payRow.stripe_charge_id = stripeChargeId;
    let inserted = await serviceClient.from("payments").insert(payRow).select().single();
    if (inserted.error && isUnknownColumn(inserted.error)) {
      delete payRow.direction;
      delete payRow.stripe_payment_intent;
      delete payRow.stripe_charge_id;
      inserted = await serviceClient.from("payments").insert(payRow).select().single();
    }
    if (inserted.error) raise(inserted.error);
    return { payment: inserted.data, applied, newPaid, newStatus };
  }
  const e = new Error("Payment could not be applied. Try again.");
  e.statusCode = 409;
  throw e;
}
