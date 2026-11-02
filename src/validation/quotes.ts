import { z } from "zod";

export const createQuoteVersionSchema = z.object({
  projectId: z.string().uuid(),
  // Optional: when the team doesn't type one, the route applies system_settings `default_deposit_percent`.
  depositPercent: z.coerce.number().min(0).max(100).optional(),
  currency: z.string().length(3),
  items: z.array(z.object({
    description: z.string().min(1).max(500),
    amount: z.coerce.number().positive(),
  })).min(1),
  // 08_PAYMENT_COMMERCIAL_SPEC.md §3 / 02_DATABASE_SPEC.md §7: the payment
  // schedule for whatever isn't covered by the deposit. Optional at the
  // Zod layer (a 100%-deposit quote legitimately has none), but
  // fn_respond_to_quote (migration 0033) refuses acceptance unless
  // sum(milestones.amount) + deposit_amount reconciles against the total —
  // so in the normal case this is supplied. Milestones are project-scoped,
  // not quote_version-scoped (migration 0006 schema), so re-sending a
  // draft with a new milestones array replaces the project's current set
  // (see the route) rather than appending to it.
  milestones: z.array(z.object({
    title: z.string().min(1).max(200),
    amount: z.coerce.number().positive(),
  })).optional(),
});

export const respondToQuoteSchema = z.object({
  decision: z.enum(["accept", "request_changes", "decline"]),
});

export const acceptContractSchema = z.object({
  versionNumber: z.number().int().positive(),
  documentHash: z.string().min(1),
});
