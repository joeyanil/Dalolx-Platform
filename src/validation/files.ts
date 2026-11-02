import { z } from "zod";

const categoryEnum = z.enum([
  "contract_legal", "payment_evidence", "milestone_deliverable",
  "final_deliverable", "message_attachment", "portfolio_public",
]);

export const requestUploadUrlSchema = z.object({
  category: categoryEnum,
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
  organizationId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
});

export const completeUploadSchema = z.object({
  fileId: z.string().uuid(),
});
