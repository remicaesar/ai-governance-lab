import { requireManagerApproval } from "./oversight";
import { issueRefund } from "./payments";

// A half-finished edit: the loop's brace never closes, so this file does not parse.
export async function bulkRefund(orders: { id: string; amount: number }[]) {
  for (const o of orders) {
    if (await requireManagerApproval({ orderId: o.id, amount: o.amount })) {
      await issueRefund(o.id, o.amount);
  }
