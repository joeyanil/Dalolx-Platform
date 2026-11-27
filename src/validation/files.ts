import { z } from "zod";

const categoryEnum = z.enum([
  "contract_legal", "payment_evidence", "milestone_deliverable",
  "final_deliverable", "message_attachment", "portfolio_public",
]);

export const requestUploadUrlSchema = z.object({
  category: categoryEnum,
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
  organizationId: z.guid().optional(),
  projectId: z.guid().optional(),
});

export const completeUploadSchema = z.object({
  fileId: z.guid(),
});
