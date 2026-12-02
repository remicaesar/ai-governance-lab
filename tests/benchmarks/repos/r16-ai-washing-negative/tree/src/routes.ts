import express from "express";
import { approveInvoice } from "./approvals";

export const router = express.Router();

router.post("/invoices/:id/approve", async (req, res) => {
  await approveInvoice(req.params.id, String(req.headers["x-manager"]));
  res.sendStatus(204);
});
