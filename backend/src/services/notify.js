// Send a client email or SMS once per template + entity.
import { serviceClient } from "../supabase.js";
import { isMissingSchema } from "./db.js";
import { sendSms } from "./sms.js";

async function alreadySent(channel, template, entityId) {
  const { data, error } = await serviceClient.from("message_log")
    .select("id")
    .eq("channel", channel)
    .eq("template", template)
    .eq("entity_id", entityId)
    .eq("status", "sent")
    .limit(1);
  if (error) return isMissingSchema(error) ? false : false;
  return (data || []).length > 0;
}

async function logMessage(row) {
  const { error } = await serviceClient.from("message_log").insert(row);
  if (error && error.code !== "23505" && !isMissingSchema(error)) {
    console.warn("[notify] log failed:", error.message);
  }
}

export async function notifyOnce({ template, entityId, emailTo, sendEmail, smsTo, smsBody }) {
  const result = { email: null, sms: null };
  if (emailTo && sendEmail) {
    if (await alreadySent("email", template, entityId)) {
      result.email = { sent: false, reason: "already sent" };
    } else {
      try {
        const res = await sendEmail();
        await logMessage({ channel: "email", template, entity_id: entityId, to_address: emailTo, status: "sent", provider_id: res?.id || null });
        result.email = { sent: true, id: res?.id };
      } catch (err) {
        await logMessage({ channel: "email", template, entity_id: entityId, to_address: emailTo, status: "failed", error: err.message });
        result.email = { sent: false, reason: err.message };
      }
    }
  }
  if (smsTo && smsBody) {
    if (await alreadySent("sms", template, entityId)) {
      result.sms = { sent: false, reason: "already sent" };
    } else {
      try {
        const res = await sendSms({ to: smsTo, body: smsBody });
        await logMessage({
          channel: "sms", template, entity_id: entityId, to_address: smsTo, body: smsBody,
          status: res.sent ? "sent" : "skipped", provider_id: res.id || null, error: res.reason || null,
        });
        result.sms = res;
      } catch (err) {
        await logMessage({ channel: "sms", template, entity_id: entityId, to_address: smsTo, body: smsBody, status: "failed", error: err.message });
        result.sms = { sent: false, reason: err.message };
      }
    }
  }
  return result;
}
