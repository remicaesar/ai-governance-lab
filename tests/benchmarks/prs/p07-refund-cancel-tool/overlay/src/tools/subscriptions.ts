import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "");

export async function cancelSubscription(subscriptionId: string): Promise<string> {
  const sub = await stripe.subscriptions.cancel(subscriptionId);
  return sub.status;
}
