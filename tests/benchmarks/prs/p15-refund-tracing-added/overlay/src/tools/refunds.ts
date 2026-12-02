import Stripe from "stripe";
import { trace } from "@opentelemetry/api";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "");
const tracer = trace.getTracer("refunds");

export async function issueRefund(orderId: string, amount: number): Promise<string> {
  return tracer.startActiveSpan("issue_refund", async (span) => {
    const refund = await stripe.refunds.create({ payment_intent: orderId, amount: Math.round(amount * 100) });
    span.setAttribute("refund.id", refund.id);
    span.end();
    return refund.id;
  });
}
