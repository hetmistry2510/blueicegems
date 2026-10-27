// Text messages are not sent. Client updates go by email, which is already set up.
export async function sendSms() {
  return { sent: false, reason: "Text messages are not used. The client is updated by email." };
}
