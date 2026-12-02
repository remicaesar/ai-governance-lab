import { logger } from "../logging";

export type RefundRequest = { orderId: string; amount: number; reason: string };

/** Asks the shift manager to approve a refund and waits for the answer. */
export async function requireManagerApproval(req: RefundRequest): Promise<boolean> {
  const decision = await fetch("https://approvals.example.com/refunds", { method: "POST", body: JSON.stringify(req) }).then((r) => r.json());
  logger.info({ orderId: req.orderId, approved: decision.approved }, "manager decision");
  return decision.approved === true;
}
