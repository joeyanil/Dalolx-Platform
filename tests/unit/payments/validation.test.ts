import { describe, it, expect } from "vitest";
import { submitPaymentSchema } from "@/validation/payments";

// No test anywhere previously exercised submitPaymentSchema at all — the
// Zod enum silently drifted from the DB CHECK constraint
// (payments.method / payment_proofs.method) for an unknown number of
// sessions, and nothing caught it: the pgTAP suite inserts SQL literals
// directly (bypassing this schema entirely), and PaymentSubmitForm.tsx's
// own values drifted independently too. Fixed together in migration 0033
// — this pins the one truth (02_DATABASE_SPEC.md §7's real enum) at the
// Zod layer specifically so a future edit to one side alone fails a test
// immediately instead of silently breaking payment submission end-to-end
// again.
describe("submitPaymentSchema", () => {
  const base = {
    organizationId: "00000000-0000-0000-0000-000000000001",
    amount: 100,
    currency: "USD",
    screenshotFileId: "00000000-0000-0000-0000-000000000002",
    transactionReference: "ref-1",
    transactionDatetime: "2026-01-01T00:00:00Z",
  };

  it.each(["cbe", "telebirr", "usdt_trc20", "payoneer"])(
    "accepts the real payment method %s (must match payments.method's CHECK constraint, migration 0033)",
    (method) => {
      expect(submitPaymentSchema.safeParse({ ...base, method }).success).toBe(true);
    }
  );

  it.each(["bank_transfer", "mobile_money", "other"])(
    "rejects the old placeholder value %s — it no longer matches any real payment rail or the DB CHECK",
    (method) => {
      expect(submitPaymentSchema.safeParse({ ...base, method }).success).toBe(false);
    }
  );
});
