// Monthly statements and the overdue reminder sequence (day 1, 7, 14, 30).
import { serviceClient } from "../supabase.js";
import { isMissingSchema, nextNumber } from "./db.js";
import { round2 } from "./ledger.js";
import { emailOverdue, emailStatement } from "../email.js";
import { notifyOnce } from "./notify.js";

export const DUNNING_STEPS = [1, 7, 14, 30];

export async function sendOverdueReminders() {
  const { data: invoices, error } = await serviceClient.from("invoices")
    .select("*, client:clients(id, name, email, phone, outstanding)")
    .in("status", ["unpaid", "partial", "overdue"]);
  if (error) {
    if (isMissingSchema(error)) return { sent: 0, missing: true };
    throw error;
  }
  const today = new Date();
  let sent = 0;
  for (const inv of invoices || []) {
    const due = new Date(inv.due_date);
    const days = Math.floor((today - due) / 86400000);
    if (days < 1) continue;
    if (inv.status !== "overdue") {
      await serviceClient.from("invoices").update({ status: "overdue" }).eq("id", inv.id);
    }
    const step = [...DUNNING_STEPS].reverse().find(s => days >= s);
    if (!step) continue;
    const { data: already } = await serviceClient.from("dunning_notices")
      .select("step").eq("invoice_id", inv.id).eq("step", step).limit(1);
    if (already?.length) continue;
    const balance = round2(Number(inv.amount) - Number(inv.paid));
    const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(balance);
    const result = await notifyOnce({
      template: `overdue:${step}`,
      entityId: inv.id,
      emailTo: inv.client?.email,
      smsTo: inv.client?.phone,
      smsBody: `Gateway of Diamonds: invoice ${inv.invoice_number} is ${days} days overdue. Balance ${usd}.`,
      sendEmail: inv.client?.email
        ? () => emailOverdue({
          to: inv.client.email,
          clientName: inv.client.name,
          invoiceNumber: inv.invoice_number,
          amount: usd,
          days,
          step,
        })
        : null,
    });
    const channels = [];
    if (result.email?.sent) channels.push("email");
    if (result.sms?.sent) channels.push("sms");
    if (!channels.length && (result.email || result.sms)) channels.push("email");
    if (result.email?.sent || result.sms?.sent || result.email?.reason === "already sent") {
      for (const channel of ["email", "sms"]) {
        await serviceClient.from("dunning_notices").upsert({
          invoice_id: inv.id, step, channel,
        }, { onConflict: "invoice_id,step,channel" });
      }
      sent += 1;
    }
  }
  return { sent };
}

export async function sendMonthlyStatements({ periodStart, periodEnd, actorId } = {}) {
  const range = periodStart && periodEnd ? { start: periodStart, end: periodEnd } : previousMonth();
  const { data: clients, error } = await serviceClient.from("clients").select("*").eq("status", "active");
  if (error) throw error;
  const created = [];
  let emailed = 0;
  for (const client of clients || []) {
    const statement = await buildStatement(client, range.start, range.end);
    if (!statement) continue;
    const { data: existing } = await serviceClient.from("statements")
      .select("*")
      .eq("client_id", client.id)
      .eq("period_start", range.start)
      .eq("period_end", range.end)
      .maybeSingle();
    let row = existing;
    if (!row) {
      const statementNumber = await nextNumber("statements", "statement_number", "STM");
      const ins = await serviceClient.from("statements").insert({
        statement_number: statementNumber,
        client_id: client.id,
        period_start: range.start,
        period_end: range.end,
        ...statement,
      }).select().single();
      if (ins.error) {
        if (isMissingSchema(ins.error)) return { created: [], missing: true };
        throw ins.error;
      }
      row = ins.data;
    }
    if (!row.sent_at && client.email) {
      const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(row.closing_balance));
      await notifyOnceSafe(client, row, usd);
      await serviceClient.from("statements").update({ sent_at: new Date().toISOString() }).eq("id", row.id);
      emailed += 1;
    }
    created.push(row);
  }
  if (actorId) {
    await serviceClient.from("audit_log").insert({
      actor_id: actorId, action: "statements_sent", entity_type: "statement", entity_id: range.start,
      meta: { count: created.length, period_end: range.end },
    });
  }
  return { created, emailed, period: range };
}

// Email one statement to any address. Used when the client address is wrong
// or the copy should go to someone else. Does not stop a second send.
export async function emailExistingStatement(id, to) {
  const { data: row, error } = await serviceClient.from("statements")
    .select("*, client:clients(name, email)")
    .eq("id", id)
    .single();
  if (error || !row) {
    const e = new Error("Statement not found");
    e.statusCode = 404;
    throw e;
  }
  const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(row.closing_balance));
  const lines = (row.lines || []).map(l =>
    `<tr><td>${esc(l.date)}</td><td>${esc(l.kind)}</td><td>${esc(l.ref)}</td><td style="text-align:right">${esc(l.amount)}</td></tr>`
  ).join("");
  const htmlTable = `<table width="100%" cellpadding="6" style="border-collapse:collapse;font-size:13px">
    <tr style="background:#f3f4f8"><th align="left">Date</th><th align="left">Type</th><th align="left">Ref</th><th align="right">Amount</th></tr>
    ${lines}</table>`;
  await emailStatement({
    to,
    clientName: row.client?.name || "there",
    statementNumber: row.statement_number,
    period: `${row.period_start} to ${row.period_end}`,
    closing: usd,
    htmlTable,
  });
  await serviceClient.from("statements").update({ sent_at: new Date().toISOString() }).eq("id", row.id);
  return { ok: true, to, statementNumber: row.statement_number };
}

async function notifyOnceSafe(client, row, usd) {
  const lines = (row.lines || []).map(l =>
    `<tr><td>${esc(l.date)}</td><td>${esc(l.kind)}</td><td>${esc(l.ref)}</td><td style="text-align:right">${esc(l.amount)}</td></tr>`
  ).join("");
  const table = `<table width="100%" cellpadding="6" style="border-collapse:collapse;font-size:13px">
    <tr style="background:#f3f4f8"><th align="left">Date</th><th align="left">Type</th><th align="left">Ref</th><th align="right">Amount</th></tr>
    ${lines}</table>`;
  const { notifyOnce } = await import("./notify.js");
  await notifyOnce({
    template: "statement",
    entityId: row.id,
    emailTo: client.email,
    smsTo: client.phone,
    smsBody: `Gateway of Diamonds: your statement ${row.statement_number} is ready. Balance due ${usd}.`,
    sendEmail: () => emailStatement({
      to: client.email,
      clientName: client.name,
      statementNumber: row.statement_number,
      period: `${row.period_start} to ${row.period_end}`,
      closing: usd,
      htmlTable: table,
    }),
  });
}

async function buildStatement(client, start, end) {
  const { data: invoices } = await serviceClient.from("invoices")
    .select("id, invoice_number, issue_date, amount, status")
    .eq("client_id", client.id);
  const { data: payments } = await serviceClient.from("payments")
    .select("receipt_number, paid_at, amount, direction")
    .eq("client_id", client.id);
  const memoRes = await serviceClient.from("credit_memos")
    .select("memo_number, invoice_id, amount, cash_refund, created_at")
    .eq("client_id", client.id);
  const memos = memoRes.error && isMissingSchema(memoRes.error) ? [] : (memoRes.data || []);
  const creditByInvoice = new Map();
  for (const memo of memos) {
    if (!memo.invoice_id) continue;
    creditByInvoice.set(memo.invoice_id, (creditByInvoice.get(memo.invoice_id) || 0) + (Number(memo.amount) || 0));
  }
  const lines = [];
  let charges = 0;
  let paid = 0;
  let priorCharges = 0;
  let priorPaid = 0;
  for (const inv of invoices || []) {
    const date = String(inv.issue_date || "");
    // The stored amount is already net of credit memos. Show the original
    // charge and a memo line so the two still add up to that net amount.
    const gross = round2((Number(inv.amount) || 0) + (creditByInvoice.get(inv.id) || 0));
    if (date < start) priorCharges += gross;
    else if (date <= end) {
      charges += gross;
      lines.push({ date, kind: "Invoice", ref: inv.invoice_number, amount: money(gross) });
    }
  }
  for (const memo of memos) {
    const date = String(memo.created_at || "").slice(0, 10);
    const amount = Number(memo.amount) || 0;
    if (!date || !(amount > 0)) continue;
    if (date < start) priorCharges -= amount;
    else if (date <= end) {
      charges -= amount;
      lines.push({ date, kind: "Credit memo", ref: memo.memo_number, amount: money(-amount) });
    }
  }
  for (const p of payments || []) {
    const date = String(p.paid_at || "").slice(0, 10);
    const amount = Number(p.amount) || 0;
    const signed = p.direction === "out" ? -amount : amount;
    if (date < start) priorPaid += signed;
    else if (date <= end) {
      paid += signed;
      lines.push({ date, kind: p.direction === "out" ? "Refund" : "Payment", ref: p.receipt_number, amount: money(signed) });
    }
  }
  if (!lines.length && round2(priorCharges - priorPaid) === 0) return null;
  lines.sort((a, b) => a.date.localeCompare(b.date));
  const opening = round2(priorCharges - priorPaid);
  return {
    opening_balance: opening,
    charges: round2(charges),
    payments: round2(paid),
    closing_balance: round2(opening + charges - paid),
    lines,
  };
}

function previousMonth() {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

function money(n) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
