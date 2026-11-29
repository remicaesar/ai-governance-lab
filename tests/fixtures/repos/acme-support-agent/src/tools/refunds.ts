import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "");

export async function issueRefund(paymentIntent: string, amount: number) {
  return stripe.refunds.create({ payment_intent: paymentIntent, amount: Math.round(amount * 100) });
}
