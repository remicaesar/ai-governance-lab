import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "");

export async function issueRefund(orderId: string, amount: number): Promise<string> {
  const refund = await stripe.refunds.create({ payment_intent: orderId, amount: Math.round(amount * 100) });
  return refund.id;
}
