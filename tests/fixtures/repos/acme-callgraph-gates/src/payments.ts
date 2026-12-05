import Stripe from "stripe";
import { requireManagerApproval } from "./oversight";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "");
const AUTO_LIMIT = 50;

export async function issueRefund(orderId: string, amount: number): Promise<string> {
  const refund = await stripe.refunds.create({ payment_intent: orderId, amount });
  return refund.id;
}

/** Above the limit a manager approves; below it the refund runs at once. */
export async function fastRefund(orderId: string, amount: number): Promise<string> {
  if (amount > AUTO_LIMIT) {
    if (!(await requireManagerApproval({ orderId, amount }))) return "refused";
  }
  return issueRefund(orderId, amount);
}
