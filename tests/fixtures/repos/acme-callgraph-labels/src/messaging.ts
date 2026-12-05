import twilio from "twilio";

const sms = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

export async function sendText(to: string, body: string): Promise<void> {
  await sms.messages.create({ to, from: "+15550100", body });
}
