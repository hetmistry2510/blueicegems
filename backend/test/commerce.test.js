import test from "node:test";
import assert from "node:assert/strict";
import { balanceAfterMemo } from "../src/services/ledger.js";
import { quoteBuiltin } from "../src/services/tax-builtin.js";
import { renderInvoicePdf } from "../src/services/pdf.js";
import { extractOrderFields } from "../src/services/voice-extract.js";
import { actionKinds, eventsForColumn, ruleMatches } from "../src/services/automation-match.js";
import { toQuickBooksIif, toXeroCsv } from "../src/services/accounting-export.js";
import { pricePiece } from "../src/services/metal-price.js";
import { isAuthError, isQuotaError, readSpot, spotSettledToday } from "../src/services/goldapi.js";
import { verifyPaymentSignature } from "../src/services/razorpay.js";
import { createHmac } from "node:crypto";

test("credit memo reduces a paid invoice without creating a new balance", () => {
  const next = balanceAfterMemo(
    { amount: 1000, paid: 1000, outstanding: 400 },
    { credit: 200, cashRefund: 200 },
  );
  assert.equal(next.amount, 800);
  assert.equal(next.paid, 800);
  assert.equal(next.outstanding, 400);
  assert.equal(next.status, "paid");
});

test("an adjustment on an unpaid invoice lowers what is owed", () => {
  const next = balanceAfterMemo(
    { amount: 1000, paid: 0, outstanding: 1000 },
    { credit: 200, cashRefund: 0 },
  );
  assert.equal(next.amount, 800);
  assert.equal(next.paid, 0);
  assert.equal(next.outstanding, 800);
  assert.equal(next.balance, 800);
});

test("card refund cannot exceed what was collected", () => {
  assert.throws(
    () => balanceAfterMemo({ amount: 1000, paid: 100, outstanding: 900 }, { credit: 200, cashRefund: 200 }),
    /exceeds the amount collected/,
  );
});

test("builtin sales tax splits New York state and local", () => {
  const tax = quoteBuiltin({ toState: "NY", toZip: "10001", amount: 1000 });
  assert.equal(tax.source, "builtin");
  assert.equal(tax.stateTax, 40);
  assert.equal(tax.localTax, 45);
  assert.equal(tax.jurisdiction, "NY 100");
});

test("Oregon has no sales tax", () => {
  const tax = quoteBuiltin({ toState: "OR", toZip: "97201", amount: 500 });
  assert.equal(tax.tax, 0);
});

test("invoice PDF lists each product with qty, rate, shipping, and balance due", () => {
  const pdf = renderInvoicePdf({
    invoice_number: "INV-111268",
    issue_date: "2026-10-16",
    due_date: "2026-10-16",
    amount: 1073.86,
    paid: 0,
    currency: "USD",
    notes: "Thank you",
    metadata: { shipping: 125, po_number: "324", terms: "Due on Receipt", units: ["pcs", "pcs"] },
    bill_to: { name: "Indi Jewels", line: "Mumbai", email: "rakesh@indijewels.com" },
    items: [
      { description: "RING\nKAMENSAID", quantity: 40.72, unit_price: 8, total: 325.76 },
      { description: "PENDENT\nP LETTER", quantity: 23.96, unit_price: 8, total: 191.68 },
    ],
  }, {
    name: "Aurum",
    address: "New York",
    phone: "646 284 1191",
    email: "billing@aurum.test",
    bankName: "Bank of America",
    accountName: "Aurum",
    accountNumber: "483115310451",
  });
  const text = pdf.toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.match(text, /INV-111268/);
  assert.match(text, /Indi Jewels/);
  assert.match(text, /RING/);
  assert.match(text, /KAMENSAID/);
  assert.match(text, /PENDENT/);
  assert.match(text, /Sub Total/);
  assert.match(text, /Shipping charge/);
  assert.match(text, /Balance Due/);
  assert.match(text, /pcs/);
  assert.match(text, /Terms & Conditions/);
  assert.match(text, /ACCOUNT NUMBER/);
});

test("invoice PDF draws a product photo beside that line", () => {
  const jpeg = Buffer.from([
    0xFF, 0xD8,
    0xFF, 0xFE, 0x00, 0x10,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0xFF, 0xC0, 0x00, 0x11, 0x08,
    0x00, 0x01, 0x00, 0x01, 0x03,
    0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
    0xFF, 0xD9,
  ]);
  const pdf = renderInvoicePdf({
    invoice_number: "INV-PHOTO",
    issue_date: "2026-10-16",
    due_date: "2026-10-16",
    amount: 100,
    paid: 0,
    items: [{ description: "RING\nPhoto style", quantity: 1, unit_price: 100, total: 100 }],
    lineImageBuffers: [jpeg, null],
  }, { name: "Aurum" });
  const text = pdf.toString("latin1");
  assert.match(text, /RING/);
  assert.match(text, /DCTDecode/);
  assert.match(text, /\/Im0 Do/);
});

test("invoice PDF still shows sales tax when the invoice has tax", () => {
  const pdf = renderInvoicePdf({
    invoice_number: "INV-2026-0042",
    issue_date: "2026-10-01",
    due_date: "2026-10-31",
    subtotal: 1000,
    state_tax: 40,
    local_tax: 45,
    amount: 1085,
    paid: 0,
    currency: "USD",
    bill_to: { name: "Ada Jewel", city: "New York", state: "NY", postal: "10001", email: "ada@example.com" },
    items: [{ description: "14K ring", quantity: 1, unit_price: 1000, total: 1000 }],
  }, { name: "Aurum", address: "New York, NY" });
  const text = pdf.toString("latin1");
  assert.match(text, /INV-2026-0042/);
  assert.match(text, /State sales tax/);
  assert.match(text, /Local sales tax/);
  assert.match(text, /Balance Due/);
});

test("voice extraction fills metal, stone, size, and budget", () => {
  const fields = extractOrderFields(
    "I want a yellow gold ring with a 1.5 carat diamond, size 6.5, budget $4,500",
  );
  assert.equal(fields.metal, "Yellow Gold");
  assert.equal(fields.stone, "Diamond");
  assert.equal(fields.size, "US 6.5");
  assert.equal(fields.budget, 4500);
  assert.equal(fields.carat, "1.5");
  assert.match(fields.title, /Yellow Gold/);
});

test("stored automation sentences map onto events", () => {
  assert.deepEqual(eventsForColumn("Confirmed Order"), ["order_confirmed"]);
  assert.deepEqual(eventsForColumn("Order Confirmed"), ["order_confirmed"]);
  assert.deepEqual(eventsForColumn("Awaiting Confirmation"), []);
  assert.equal(ruleMatches("Client confirms order", "order_confirmed"), true);
  assert.equal(ruleMatches("Sales approval pending > 2 days", "approval_stale_1"), false);
  assert.equal(ruleMatches("Sales approval pending > 1 day", "approval_stale_1"), true);
  assert.ok(actionKinds("Move to Confirmed Order, auto-generate invoice").includes("invoice"));
  assert.ok(actionKinds("Notify client via SMS + Email").includes("sms"));
});

test("QuickBooks and Xero exports include sales tax", () => {
  const invoices = [{
    invoice_number: "INV-1",
    issue_date: "2026-10-01",
    due_date: "2026-10-15",
    amount: 108.5,
    subtotal: 100,
    state_tax: 4,
    local_tax: 4.5,
    currency: "USD",
    client: { name: "Ada", email: "ada@example.com" },
    ship_state: "NY",
    items: [{ description: "Ring", quantity: 1, unit_price: 100, total: 100 }],
  }];
  const iif = toQuickBooksIif(invoices);
  assert.match(iif, /Sales Tax Payable/);
  assert.match(iif, /INV-1/);
  const csv = toXeroCsv(invoices);
  assert.match(csv, /Ada/);
  assert.match(csv, /USD/);
});

test("Razorpay signature accepts the matching payment and rejects a tampered one", () => {
  const secret = "test_secret";
  const orderId = "order_1";
  const paymentId = "pay_1";
  const signature = createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
  assert.equal(verifyPaymentSignature({ orderId, paymentId, signature, secret }), true);
  assert.equal(verifyPaymentSignature({ orderId, paymentId, signature: "0".repeat(signature.length), secret }), false);
});

test("a spot row for today blocks another GoldAPI call", () => {
  const today = "2026-10-24";
  assert.equal(spotSettledToday(null, today), false);
  assert.equal(spotSettledToday({ source: "seed", as_of: today }, today), false);
  assert.equal(spotSettledToday({ source: "goldapi", as_of: "2026-10-23" }, today), false);
  assert.equal(spotSettledToday({ source: "goldapi", as_of: today }, today), true);
  assert.equal(spotSettledToday({ source: "cached", as_of: today }, today), true);
});

test("a monthly GoldAPI limit is recognized and a bad key is not", () => {
  const quota = new Error("You have exceeded your API call limit");
  quota.statusCode = 429;
  assert.equal(isQuotaError(quota), true);
  assert.equal(isQuotaError(new Error("Monthly API limit reached")), true);
  const denied = new Error("Invalid API key");
  denied.statusCode = 401;
  assert.equal(isQuotaError(denied), false);
  assert.equal(isAuthError(denied), true);
  assert.equal(isAuthError(quota), false);
});

test("GoldAPI spot payload becomes a price per troy ounce", () => {
  const spot = readSpot({ price: 3996.295, datetime: "2026-10-24T05:58:17Z", bid: 3994.92, ask: 3997.67 }, "gold");
  assert.equal(spot.metal, "gold");
  assert.equal(spot.usdPerOz, 3996.295);
  assert.equal(spot.quotedAt, "2026-10-24T05:58:17Z");
  assert.throws(() => readSpot({ price: 0 }, "silver"));
});

test("piece price is weight times spot plus labor and stones", () => {
  const quote = pricePiece({ metal: "gold", karat: "14k", weightGrams: 10, labor: 150, stones: 400, ratePerOz: 3100 });
  assert.ok(quote.metalCost > 500 && quote.metalCost < 700);
  assert.equal(quote.total, Math.round((quote.metalCost + 550) * 100) / 100);
  assert.equal(quote.currency, "USD");
});

