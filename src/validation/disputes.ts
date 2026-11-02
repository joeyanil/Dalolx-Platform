import { z } from "zod";

/** POST /api/disputes — open a dispute on a project (Master Spec §13). */
export const openDisputeSchema = z.object({
  projectId: z.string().uuid(),
  milestoneId: z.string().uuid().optional(),
  reason: z.string().trim().min(1).max(500),
  description: z.string().trim().max(2000).optional(),
});

/** POST /api/disputes/:id/resolve — founder/owner only. `outcome` matters only for a dispute raised on a milestone. */
export const resolveDisputeSchema = z.object({
  resolution: z.string().trim().min(1).max(2000),
  outcome: z.enum(["back_to_review", "rework"]).default("back_to_review"),
});
