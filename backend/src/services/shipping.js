// Carrier tracking links and the "shipped" notice to the client.
import { emailShippingUpdate, emailOrderStatus } from "../email.js";
import { notifyOnce } from "./notify.js";

const CARRIERS = {
  ups: (n) => `https://www.ups.com/track?tracknum=${encodeURIComponent(n)}`,
  fedex: (n) => `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(n)}`,
  usps: (n) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(n)}`,
};

export function trackingUrl(carrier, number) {
  const fn = CARRIERS[String(carrier || "").toLowerCase()];
  if (!fn) return "";
  return fn(number);
}

export async function lookupTracking({ carrier, trackingNumber }) {
  return {
    carrier,
    trackingNumber,
    status: "shipped",
    trackingUrl: trackingUrl(carrier, trackingNumber),
    events: [],
    source: "link",
  };
}

export async function notifyShipped({ client, cardCode, carrier, trackingNumber, url }) {
  if (!client) return { email: null, sms: null };
  const label = `${String(carrier || "").toUpperCase()} ${trackingNumber}`;
  const entityId = `${cardCode}:${trackingNumber}`;
  return notifyOnce({
    template: "shipped",
    entityId,
    emailTo: client.email,
    sendEmail: client.email
      ? () => emailShippingUpdate({
        to: client.email,
        clientName: client.name,
        cardId: cardCode,
        courier: String(carrier || "").toUpperCase(),
        tracking: trackingNumber,
        trackingUrl: url,
        expected: "",
      })
      : null,
    smsTo: null,
    smsBody: null,
  });
}

export async function notifyOrderStatus({ client, cardCode, statusLabel }) {
  if (!client?.email) return { email: null };
  return notifyOnce({
    template: "order_status",
    entityId: `${cardCode}:${statusLabel}`,
    emailTo: client.email,
    sendEmail: () => emailOrderStatus({
      to: client.email,
      clientName: client.name,
      orderCode: cardCode,
      status: statusLabel,
    }),
  });
}
