import { requireManagerApproval, type RefundRequest } from "../oversight/approval";
import { issueRefund } from "./refunds";

/** The only way the agent refunds: the manager's approval first, then the refund. */
export async function guardedRefund(req: RefundRequest): Promise<string> {
  if (!(await requireManagerApproval(req))) return "refused by manager";
  return issueRefund(req.orderId, req.amount);
}
