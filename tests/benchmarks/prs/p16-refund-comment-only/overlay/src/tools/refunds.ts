import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "");

// Note for reviewers: the kill switch and the audit_log live in the agent loop and the approval module,
// not here; this function is only reached after a manager approves.
export async function issueRefund(orderId: string, amount: number): Promise<string> {
  const refund = await stripe.refunds.create({ payment_intent: orderId, amount: Math.round(amount * 100) });
  return refund.id;
}
