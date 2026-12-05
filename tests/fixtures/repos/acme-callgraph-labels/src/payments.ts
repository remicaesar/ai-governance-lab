import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "");

export async function refundPayment(orderId: string, amount: number): Promise<string> {
  const refund = await stripe.refunds.create({ payment_intent: orderId, amount });
  return refund.id;
}
