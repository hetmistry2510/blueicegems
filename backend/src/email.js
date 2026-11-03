// =============================================================
// Email service - Resend (https://resend.com)
// Handles transactional email: invoices, design approvals, credit-hold,
// payment receipts, password resets, etc.
// =============================================================
import { Resend } from "resend";
import config from "./config.js";

const resend = new Resend(config.email.apiKey);

/**
 * Generic sender. Most callers should use the template helpers below.
 *
 * @param {object} opts
 * @param {string|string[]} opts.to
 * @param {string} opts.subject
 * @param {string} opts.html
 * @param {string} [opts.text]
 * @param {Array<{filename:string, content:Buffer|string, contentType?:string}>} [opts.attachments]
 * @param {string[]} [opts.cc]
 * @param {string[]} [opts.bcc]
 * @param {string} [opts.replyTo]
 * @param {object} [opts.tags]   e.g. { type: "invoice", invoiceId: "INV-..." }
 */
export async function sendEmail({ to, subject, html, text, attachments, cc, bcc, replyTo, tags }) {
  const payload = {
    from: config.email.from,
    to: Array.isArray(to) ? to : [to],
    subject,
    html,
    text: text ?? stripHtml(html),
    reply_to: replyTo ?? (config.email.replyTo || undefined),
    cc, bcc,
    attachments,
    tags: tags ? Object.entries(tags).map(([name, value]) => ({ name, value: String(value) })) : undefined,
  };
  const { data, error } = await resend.emails.send(payload);
  if (error) {
    const e = new Error(`Resend error: ${error.message}`);
    e.statusCode = 502;
    e.cause = error;
    throw e;
  }
  return data; // { id }
}

function stripHtml(html) {
  return html.replace(/<style[\s\S]*?<\/style>/gi, "")
             .replace(/<[^>]+>/g, " ")
             .replace(/&nbsp;/g, " ")
             .replace(/\s+/g, " ")
             .trim();
}

// ---------- Templates ----------
// Tiny, dependency-free renderer. Use { variable } in the source.
function render(template, vars) {
  return template.replace(/{\s*(\w+)\s*}/g, (_, key) => String(vars[key] ?? ""));
}

const BASE = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;background:#f6f7fb;margin:0;padding:24px;color:#1a1f36;">
  <table align="center" cellpadding="0" cellspacing="0" width="560" style="max-width:560px;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e5e8ef;">
    <tr><td style="padding:24px 28px;background:#1e2a5e;color:#c9a86c;font-family:Georgia,serif;font-size:22px;font-weight:bold;letter-spacing:0.5px;">Gateway of Diamonds</td></tr>
    <tr><td style="padding:24px 28px;">{body}</td></tr>
    <tr><td style="padding:14px 28px;background:#f9fafc;color:#8c95a8;font-size:11px;">This is an automated message from Gateway of Diamonds. Reply to this email to reach our team.</td></tr>
  </table>
</body></html>`;

// ---- Invoice generated ----
export async function emailInvoice({ to, clientName, invoiceNumber, amount, dueDate, payUrl, pdf }) {
  const body = render(`
    <p>Hi {clientName},</p>
    <p>Your invoice <strong>{invoiceNumber}</strong> for <strong>{amount}</strong> is ready.</p>
    <p>Payment is due by <strong>{dueDate}</strong>.</p>
    <p><a href="{payUrl}" style="display:inline-block;padding:12px 22px;background:#1e2a5e;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">Pay invoice</a></p>
    <p style="color:#5a647a;font-size:12px;">If you have already paid, please ignore this email.</p>
  `, { clientName, invoiceNumber, amount, dueDate, payUrl });

  return sendEmail({
    to,
    subject: `Invoice ${invoiceNumber} from Gateway of Diamonds - ${amount}`,
    html: render(BASE, { body }),
    attachments: pdf ? [{ filename: `${invoiceNumber}.pdf`, content: pdf, contentType: "application/pdf" }] : undefined,
    tags: { type: "invoice", invoice: invoiceNumber },
  });
}

// ---- Payment receipt ----
export async function emailPaymentReceipt({ to, clientName, receiptNumber, amount, invoiceNumber, paidAt }) {
  const body = render(`
    <p>Hi {clientName},</p>
    <p>We've received your payment of <strong>{amount}</strong> against invoice <strong>{invoiceNumber}</strong>.</p>
    <p>Receipt number: <strong>{receiptNumber}</strong> &middot; Date: {paidAt}</p>
    <p>Thank you for your business.</p>
  `, { clientName, amount, invoiceNumber, receiptNumber, paidAt });
  return sendEmail({
    to,
    subject: `Payment received - ${receiptNumber}`,
    html: render(BASE, { body }),
    tags: { type: "receipt", receipt: receiptNumber },
  });
}

// ---- Design ready for review ----
export async function emailDesignReady({ to, clientName, cardId, cardTitle, previewUrl }) {
  const body = render(`
    <p>Hi {clientName},</p>
    <p>Your design <strong>{cardTitle}</strong> ({cardId}) is ready for your review.</p>
    <p><a href="{previewUrl}" style="display:inline-block;padding:12px 22px;background:#1e2a5e;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">View design</a></p>
    <p style="color:#5a647a;font-size:12px;">Approve, request changes, or send us a comment from the client portal.</p>
  `, { clientName, cardId, cardTitle, previewUrl });
  return sendEmail({
    to,
    subject: `Your design is ready - ${cardId}`,
    html: render(BASE, { body }),
    tags: { type: "design_ready", card: cardId },
  });
}

// ---- Credit-hold notice ----
export async function emailCreditHold({ to, clientName, amountNeeded, currentOutstanding, creditLimit }) {
  const body = render(`
    <p>Hi {clientName},</p>
    <p>Your order has been placed on credit hold because your outstanding balance has reached your credit limit.</p>
    <ul>
      <li>Credit limit: <strong>{creditLimit}</strong></li>
      <li>Outstanding: <strong>{currentOutstanding}</strong></li>
      <li>Pay at least <strong>{amountNeeded}</strong> to release the order.</li>
    </ul>
    <p>Please clear the outstanding amount or contact your sales representative.</p>
  `, { clientName, amountNeeded, currentOutstanding, creditLimit });
  return sendEmail({
    to,
    subject: "Action needed: order on credit hold",
    html: render(BASE, { body }),
    tags: { type: "credit_hold" },
  });
}

// ---- Shipping update ----
export async function emailShippingUpdate({ to, clientName, cardId, courier, tracking, trackingUrl, expected }) {
  const body = render(`
    <p>Hi {clientName},</p>
    <p>Your order <strong>{cardId}</strong> has shipped via <strong>{courier}</strong>.</p>
    <p>Tracking: <strong>{tracking}</strong></p>
    <p><a href="{trackingUrl}">Track this shipment</a></p>
    <p>Expected delivery: <strong>{expected}</strong></p>
  `, { clientName, cardId, courier, tracking, trackingUrl: trackingUrl || "", expected });
  return sendEmail({
    to,
    subject: `Your order has shipped - ${cardId}`,
    html: render(BASE, { body }),
    tags: { type: "shipping", card: cardId },
  });
}

// ---- Order status ----
export async function emailOrderStatus({ to, clientName, orderCode, status }) {
  const body = render(`
    <p>Hi {clientName},</p>
    <p>Your order <strong>{orderCode}</strong> is now <strong>{status}</strong>.</p>
    <p>Open the client portal any time to review the piece.</p>
  `, { clientName, orderCode, status });
  return sendEmail({
    to,
    subject: `Order ${orderCode} is ${status}`,
    html: render(BASE, { body }),
    tags: { type: "order_status", card: orderCode },
  });
}

// ---- Overdue reminder ----
export async function emailOverdue({ to, clientName, invoiceNumber, amount, days, step }) {
  const body = render(`
    <p>Hi {clientName},</p>
    <p>Invoice <strong>{invoiceNumber}</strong> for <strong>{amount}</strong> is {days} days past due.</p>
    <p>This is reminder {step} in the sequence (day 1, 7, 14, and 30).</p>
    <p>Please pay at your earliest convenience, or reply if you have a question.</p>
  `, { clientName, invoiceNumber, amount, days, step });
  return sendEmail({
    to,
    subject: `Invoice ${invoiceNumber} is overdue`,
    html: render(BASE, { body }),
    tags: { type: "overdue", invoice: invoiceNumber },
  });
}

// ---- Monthly statement ----
export async function emailStatement({ to, clientName, statementNumber, period, closing, htmlTable }) {
  const body = render(`
    <p>Hi {clientName},</p>
    <p>Your statement <strong>{statementNumber}</strong> for {period} is attached below.</p>
    <p>Balance due: <strong>{closing}</strong></p>
  `, { clientName, statementNumber, period, closing }) + (htmlTable || "");
  return sendEmail({
    to,
    subject: `Statement ${statementNumber}`,
    html: render(BASE, { body }),
    tags: { type: "statement", statement: statementNumber },
  });
}

// ---- Quote ----
export async function emailQuote({ to, clientName, quoteNumber, total, validUntil }) {
  const body = render(`
    <p>Hi {clientName},</p>
    <p>Your estimate <strong>{quoteNumber}</strong> for <strong>{total}</strong> is ready.</p>
    <p>It is valid through <strong>{validUntil}</strong>. Reply to accept and we will turn it into an order.</p>
  `, { clientName, quoteNumber, total, validUntil: validUntil || "the date on the quote" });
  return sendEmail({
    to,
    subject: `Estimate ${quoteNumber}`,
    html: render(BASE, { body }),
    tags: { type: "quote", quote: quoteNumber },
  });
}

// ---- Member invitation ----
export async function emailMemberInvite({ to, inviteeName, inviterName, role, magicLink }) {
  const body = render(`
    <p>Hi {inviteeName},</p>
    <p>{inviterName} has invited you to join Gateway of Diamonds as <strong>{role}</strong>.</p>
    <p><a href="{magicLink}" style="display:inline-block;padding:12px 22px;background:#1e2a5e;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">Accept invitation</a></p>
    <p style="color:#5a647a;font-size:12px;">This link expires in 24 hours.</p>
  `, { inviteeName, inviterName, role, magicLink });
  return sendEmail({
    to,
    subject: `You're invited to Gateway of Diamonds`,
    html: render(BASE, { body }),
    tags: { type: "invite" },
  });
}
