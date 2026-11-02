import { z } from "zod";

export const SUPPORT_CATEGORIES = ["project", "payment", "account", "technical", "other"] as const;
export const SUPPORT_STATUSES = ["open", "in_progress", "resolved", "closed"] as const;

/** POST /api/support-requests. `organization_id` is never accepted: it comes from the project, or from the user's own membership. */
export const submitSupportSchema = z.object({
  category: z.enum(SUPPORT_CATEGORIES),
  subject: z.string().trim().min(3).max(120),
  body: z.string().trim().min(10).max(2000),
  projectId: z.string().uuid().optional(),
  followsRequestId: z.string().uuid().optional(),
});

/** PATCH /api/support-requests/:id (team). `assignee`: "me", a team user's id, or null to unassign. At least one field is required. */
export const updateSupportSchema = z
  .object({
    status: z.enum(SUPPORT_STATUSES).optional(),
    response: z.string().trim().min(1).max(2000).optional(),
    assignee: z.union([z.literal("me"), z.string().uuid(), z.null()]).optional(),
  })
  .refine((v) => v.status !== undefined || v.response !== undefined || v.assignee !== undefined, { message: "nothing to update" });

export const supportIdSchema = z.object({ id: z.string().uuid() });
