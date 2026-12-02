// Execute stored automation rules when cards move, payments land, or a job runs.
import { serviceClient } from "../supabase.js";
import { isMissingSchema } from "./db.js";
import { actionKinds, eventsForColumn, ruleMatches } from "./automation-match.js";
import { createInvoiceForCard } from "./invoicing.js";
import { notifyOrderStatus } from "./shipping.js";
import { sendOverdueReminders } from "./dunning.js";
import { notifyRoles } from "./notifications.js";

export { eventsForColumn, ruleMatches, actionKinds };

const memoryRuns = new Set();

export async function runAutomations({ event, entityId, context = {} }) {
  try {
    const { data: rules, error } = await serviceClient.from("automation_rules").select("*").eq("is_active", true);
    if (error) return;
    const seen = new Set();
    for (const rule of rules || []) {
      if (!ruleMatches(rule.trigger, event)) continue;
      const key = `${rule.trigger}|${rule.action}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const fresh = await claimRun(rule.id, event, entityId || event);
      if (!fresh) continue;
      await execute(rule, event, context);
    }
  } catch (err) {
    console.warn("[automations]", err.message);
  }
}

export async function onCardMoved({ card, columnName, actorId }) {
  const events = eventsForColumn(columnName);
  if (/done|confirmed|shipping|approval/i.test(columnName || "")) {
    const client = card.client_id ? await loadClient(card.client_id) : null;
    await notifyOrderStatus({
      client,
      cardCode: card.code || card.id,
      statusLabel: columnName,
    }).catch(err => console.warn("[order status]", err.message));
  }
  for (const event of events) {
    await runAutomations({
      event,
      entityId: `${card.id}:${columnName}`,
      context: { card, columnName, actorId },
    });
  }
}

export async function onCardApproved({ card, actorId }) {
  await runAutomations({
    event: "card_approved",
    entityId: card.id,
    context: { card, actorId },
  });
}

export async function runScheduledAutomations() {
  const { data: cols, error } = await serviceClient.from("board_columns").select("id, name");
  if (error) return;
  const approvalCols = (cols || []).filter(c => /approval/i.test(c.name)).map(c => c.id);
  if (!approvalCols.length) {
    await sendOverdueReminders().catch(err => console.warn("[dunning]", err.message));
    return;
  }
  const { data: cards } = await serviceClient.from("cards")
    .select("id, title, code, column_id, client_id, updated_at, board_id, budget, final_price")
    .in("column_id", approvalCols)
    .eq("archived", false);
  const now = Date.now();
  for (const card of cards || []) {
    const ageDays = (now - new Date(card.updated_at).getTime()) / 86400000;
    if (ageDays >= 1) {
      await runAutomations({ event: "approval_stale_1", entityId: `${card.id}:1`, context: { card } });
    }
    if (ageDays >= 2) {
      await runAutomations({ event: "approval_stale_2", entityId: `${card.id}:2`, context: { card } });
    }
  }
  await sendOverdueReminders().catch(err => console.warn("[dunning]", err.message));
}

async function execute(rule, event, context) {
  const kinds = actionKinds(rule.action);
  const card = context.card;
  // Approving a request places it on the Designer Board intake column.
  // Same-board "New Design Request" moves are not enough — designers only
  // see work that actually lives on the Designer Board in the database.
  if (event === "card_approved" && card) {
    try {
      const { placeApprovedCardOnDesignerBoard } = await import("./system-boards.js");
      await placeApprovedCardOnDesignerBoard(card);
    } catch (err) {
      console.warn("[automations] designer board place failed", err.message);
      await moveCard(card, /designer request|in designer|new design request|^new design$|^new$/i);
    }
  }
  else if (kinds.includes("move_progress") && card) await moveCard(card, /in progress/i);
  if (kinds.includes("move_done") && card) await moveCard(card, /design done|^done$/i);
  // Match the confirm column itself. /confirmed/ also hits "Awaiting Confirmation",
  // which sits earlier on the board, so a drop on Order Confirmed was immediately
  // pulled back to Awaiting Confirmation.
  if (kinds.includes("move_confirmed") && card) await moveCard(card, /order confirmed|confirmed order/i);
  if (kinds.includes("invoice") && card) {
    try { await createInvoiceForCard(card, context.actorId); }
    catch (err) { console.warn("[auto invoice]", err.message); }
  }
  if (kinds.includes("hold") && context.client?.id) {
    await serviceClient.from("clients").update({ status: "credit-hold" }).eq("id", context.client.id);
  }
  if (kinds.includes("release") && context.client?.id && context.client.status === "credit-hold") {
    const limit = Number(context.client.credit_limit) || 0;
    const out = Number(context.client.outstanding) || 0;
    if (out <= limit) await serviceClient.from("clients").update({ status: "active" }).eq("id", context.client.id);
  }
  if (kinds.includes("notify") || event === "approval_stale_1" || event === "approval_stale_2") {
    await notifyStaff(rule, context);
  }
  if (event === "invoice_overdue") {
    await sendOverdueReminders().catch(() => {});
  }
}

async function moveCard(card, pattern) {
  const { data: cols } = await serviceClient.from("board_columns").select("id, name").eq("board_id", card.board_id);
  const col = (cols || []).find(c => pattern.test(c.name));
  if (!col || col.id === card.column_id) return;
  const { data, error } = await serviceClient.from("cards")
    .update({ column_id: col.id })
    .eq("id", card.id)
    .select("*")
    .maybeSingle();
  if (error || !data) return;
  const { finishCardMove } = await import("../routes/cards.js");
  await finishCardMove({ card: data, columnName: col.name, actorId: null, log: console });
}

async function notifyStaff(rule, context) {
  const roles = /owner/i.test(rule.action) ? ["owner"] : ["owner", "sales"];
  const body = `${rule.trigger}: ${rule.action}` + (context.card?.code ? ` (${context.card.code})` : "");
  await notifyRoles(roles, {
    title: "Automation",
    level: /escalat|hold/i.test(rule.action) ? "warning" : "info",
    body,
    link: context.card ? `card:${context.card.id}` : null,
  });
}

async function loadClient(id) {
  const { data } = await serviceClient.from("clients").select("id, name, email, phone").eq("id", id).maybeSingle();
  return data;
}

async function claimRun(ruleId, event, entityId) {
  const key = `${ruleId}:${event}:${entityId}`;
  if (memoryRuns.has(key)) return false;
  const { error } = await serviceClient.from("automation_runs").insert({
    rule_id: ruleId, event_key: event, entity_id: String(entityId),
  });
  if (error?.code === "23505") {
    memoryRuns.add(key);
    return false;
  }
  if (error && isMissingSchema(error)) {
    memoryRuns.add(key);
    return true;
  }
  if (error) {
    console.warn("[automations] run log:", error.message);
    return true;
  }
  memoryRuns.add(key);
  return true;
}
