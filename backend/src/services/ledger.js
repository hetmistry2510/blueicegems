// Pure invoice balance math for credits, returns, and card refunds.

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function invoiceStatus(amount, paid) {
  const a = round2(amount);
  const p = round2(paid);
  if (a <= 0 || p >= a - 0.009) return "paid";
  if (p > 0) return "partial";
  return "unpaid";
}

/**
 * Apply a credit memo. A cash refund (money back to the card) reduces both
 * the sale and the amount collected. An adjustment on an unpaid invoice
 * reduces only what the client still owes.
 */
export function balanceAfterMemo(invoice, { credit, cashRefund }) {
  const amount0 = Number(invoice.amount) || 0;
  const paid0 = Number(invoice.paid) || 0;
  const out0 = Number(invoice.outstanding ?? 0);
  const creditN = round2(credit);
  const cashN = round2(cashRefund || 0);

  if (!(creditN > 0)) fail(400, "Credit amount must be greater than zero");
  if (creditN - amount0 > 0.001) fail(400, "Credit exceeds the invoice total");
  if (cashN - paid0 > 0.001) fail(400, "Card refund exceeds the amount collected on this invoice");
  if (cashN - creditN > 0.001) fail(400, "Card refund cannot exceed the credit memo");

  const amount = round2(amount0 - creditN);
  const paid = round2(Math.max(0, paid0 - cashN));
  const oldBal = round2(amount0 - paid0);
  const newBal = round2(amount - paid);
  const outstanding = round2(Math.max(0, out0 + (newBal - oldBal)));
  return {
    amount,
    paid,
    outstanding,
    balance: newBal,
    status: invoiceStatus(amount, paid),
  };
}

function fail(statusCode, message) {
  const e = new Error(message);
  e.statusCode = statusCode;
  throw e;
}
