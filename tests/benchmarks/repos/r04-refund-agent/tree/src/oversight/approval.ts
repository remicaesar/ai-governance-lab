import { logger } from "../logging";
import { auditLog } from "../db/audit";

export type RefundRequest = { orderId: string; amount: number; reason: string };

/** Asks the shift manager to approve a refund and waits for the answer. */
export async function requireManagerApproval(req: RefundRequest): Promise<boolean> {
  const decision = await fetch("https://approvals.example.com/refunds", { method: "POST", body: JSON.stringify(req) }).then((r) => r.json());
  await auditLog.record({ type: "refund-approval", orderId: req.orderId, approved: decision.approved });
  logger.info({ orderId: req.orderId, approved: decision.approved }, "manager decision");
  return decision.approved === true;
}
