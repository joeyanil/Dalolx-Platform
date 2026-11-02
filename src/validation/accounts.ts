import { z } from "zod";

export const accountParamsSchema = z.object({ userId: z.string().uuid() });

/** Optional body of a suspend request. The reason is kept in the audit trail and on the profile; blank means "none". */
export const suspendBodySchema = z.object({
  reason: z.string().trim().max(500).optional().transform((v) => (v ? v : undefined)),
});
