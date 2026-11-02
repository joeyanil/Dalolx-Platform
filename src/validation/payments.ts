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
  organizationId: z.string().uuid(),
  amount: z.coerce.number().positive(),
  currency: z.string().length(3),
  method: z.enum(["cbe", "telebirr", "usdt_trc20", "payoneer"]),
  screenshotFileId: z.string().uuid(),
  transactionReference: z.string().min(1).max(200),
  transactionDatetime: z.string().datetime({ offset: true }).or(z.string().min(1)),
});
export type SubmitPaymentInput = z.infer<typeof submitPaymentSchema>;

export const verifyPaymentSchema = z.object({
  paymentId: z.string().uuid(),
});

export const rejectPaymentSchema = z.object({
  paymentId: z.string().uuid(),
  reason: z.string().min(1, "A rejection reason is required — client sees this verbatim"),
});

export const issueRefundSchema = z.object({
  paymentId: z.string().uuid(),
  amount: z.coerce.number().positive(),
  reason: z.string().min(1),
});

export const allocatePaymentSchema = z.object({
  paymentId: z.string().uuid(),
  invoiceId: z.string().uuid().optional(),
  milestoneId: z.string().uuid().optional(),
  amount: z.coerce.number().positive(),
}).refine((d) => Boolean(d.invoiceId) || Boolean(d.milestoneId),
  { message: "provide at least one of invoiceId or milestoneId" });
