import { query } from "./db";

/** A store manager approves a supplier invoice before it is paid by bank transfer. */
export async function approveInvoice(invoiceId: string, managerId: string): Promise<void> {
  await query("UPDATE invoices SET approved_by = $1 WHERE id = $2", [managerId, invoiceId]);
}
