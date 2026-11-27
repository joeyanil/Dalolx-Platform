import { z } from "zod";

// 08_PAYMENT_COMMERCIAL_SPEC.md §7 / Master Spec §11.2: a submitted payment
// is meaningless without its evidence (payment_proofs) — screenshot,
// transaction/reference id, claimed amount, method, and when it happened —
// since manual verification (fn_verify_payment) IS the trust-control
// mechanism. `method` here also mirrors payments.method's real enum
// ('cbe'|'telebirr'|'usdt_trc20'|'payoneer' per 02_DATABASE_SPEC.md §7,
// not the placeholder 'bank_transfer'/'mobile_money'/'other' this schema
// previously declared, which didn't match any real payment method §11.1
// actually defines). Migration 0033 brought the DB CHECK constraint itself
// in line with this schema (previously the two disagreed outright, so
// submission failed at the DB layer regardless of what was sent here).
export const submitPaymentSchema = z.object({
  organizationId: z.guid(),
  amount: z.coerce.number().positive(),
  currency: z.string().length(3),
  method: z.enum(["cbe", "telebirr", "usdt_trc20", "payoneer"]),
  screenshotFileId: z.guid(),
  // Bank (CBE) and Telebirr: the screenshot is the evidence, so the reference and time are optional.
  // USDT and Payoneer have no receipt a person can read at a glance, so those two still need both.
  transactionReference: z.string().max(200).optional(),
  transactionDatetime: z.string().datetime({ offset: true }).or(z.string().min(1)).optional(),
}).superRefine((d, ctx) => {
  if (d.method !== "usdt_trc20" && d.method !== "payoneer") return;
  if (!d.transactionReference?.trim()) ctx.addIssue({ code: "custom", path: ["transactionReference"], message: "Enter the transaction ID for this payment method" });
  if (!d.transactionDatetime) ctx.addIssue({ code: "custom", path: ["transactionDatetime"], message: "Enter when the transaction happened" });
});
export type SubmitPaymentInput = z.infer<typeof submitPaymentSchema>;

export const verifyPaymentSchema = z.object({
  paymentId: z.guid(),
});

export const rejectPaymentSchema = z.object({
  paymentId: z.guid(),
  reason: z.string().min(1, "A rejection reason is required, client sees this verbatim"),
});

export const issueRefundSchema = z.object({
  paymentId: z.guid(),
  amount: z.coerce.number().positive(),
  reason: z.string().min(1),
});

export const allocatePaymentSchema = z.object({
  paymentId: z.guid(),
  invoiceId: z.guid().optional(),
  milestoneId: z.guid().optional(),
  amount: z.coerce.number().positive(),
}).refine((d) => Boolean(d.invoiceId) || Boolean(d.milestoneId),
  { message: "provide at least one of invoiceId or milestoneId" });
