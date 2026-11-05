// Map stored automation rules onto real events.
// The seed rules are plain sentences ("Client confirms order", "Invoice overdue").

export function eventsForColumn(columnName) {
  const n = String(columnName || "").toLowerCase();
  const events = [];
  if (/design done|\bdone\b/.test(n)) events.push("card_done");
  // "Awaiting Confirmation" contains the word confirmed, but it is the step
  // before the client accepts. Only the real confirm column starts this event.
  if (/order confirmed|confirmed order/.test(n)) events.push("order_confirmed");
  if (/shipping/.test(n)) events.push("card_shipping");
  return events;
}

const EVENT_PHRASES = {
  card_approved: ["approves design", "sales approves"],
  card_done: ["marks done", "design done"],
  order_confirmed: ["confirms order", "confirmed order"],
  payment_received: ["payment received"],
  invoice_overdue: ["invoice overdue"],
  shipment_added: ["shipping tracking", "has shipped"],
  credit_exceeded: ["exceeds credit"],
  credit_warning: ["80% credit", "reaches 80"],
  approval_stale_1: ["pending > 1"],
  approval_stale_2: ["pending > 2"],
};

export function ruleMatches(trigger, event) {
  const t = String(trigger || "").toLowerCase();
  const phrases = EVENT_PHRASES[event] || [];
  if (event === "approval_stale_1" && t.includes("pending > 2")) return false;
  return phrases.some(p => t.includes(p));
}

export function actionKinds(action) {
  const a = String(action || "").toLowerCase();
  const kinds = [];
  if (/notify|reminder|escalate/.test(a)) kinds.push("notify");
  if (/invoice/.test(a)) kinds.push("invoice");
  if (/sms/.test(a)) kinds.push("sms");
  if (/email/.test(a)) kinds.push("email");
  if (/credit hold|block order/.test(a)) kinds.push("hold");
  if (/release/.test(a)) kinds.push("release");
  if (/in progress/.test(a)) kinds.push("move_progress");
  if (/design done/.test(a)) kinds.push("move_done");
  if (/confirmed/.test(a)) kinds.push("move_confirmed");
  return kinds;
}
