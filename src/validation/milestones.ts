import { z } from "zod";

export const respondToMilestoneSchema = z.object({
  decision: z.enum(["approve", "request_revision", "dispute"]),
  comment: z.string().max(2000).optional(),
});
