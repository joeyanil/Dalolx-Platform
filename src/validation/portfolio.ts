import { z } from "zod";

/** kebab-case, 3–80 characters, no leading/trailing/double hyphen. */
export const portfolioSlug = z.string().trim().min(3).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "use lowercase letters, numbers and single hyphens");

/** Suggests a slug from a title (the form shows it live; the founder may edit it). Always satisfies `portfolioSlug`'s shape or is "". */
export function suggestSlug(title: string): string {
  return title
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

export const portfolioTitle = z.string().trim().min(3).max(120);
/** Plain text. Never rendered as HTML (blank line = new paragraph). */
export const portfolioSummary = z.string().trim().max(300);
export const portfolioDescription = z.string().trim().max(6000);
export const mediaAltText = z.string().trim().min(1).max(160);
const nullableUuid = z.string().uuid().nullable();

/** POST /api/portfolio-projects. `confirmedReal` is checked by the route (422), not here, so the message can be specific. */
export const createPortfolioSchema = z.object({
  title: portfolioTitle,
  slug: portfolioSlug,
  summary: portfolioSummary.optional().transform((v) => (v ? v : null)),
  description: portfolioDescription.optional().transform((v) => (v ? v : null)),
  sourceProjectId: nullableUuid.optional().transform((v) => v ?? null),
  visibility: z.enum(["public", "private"]).default("private"),
  confirmedReal: z.boolean().optional(),
});

/** PATCH /api/portfolio-projects/:id — any subset, at least one field. */
export const updatePortfolioSchema = z
  .object({
    title: portfolioTitle,
    slug: portfolioSlug,
    summary: portfolioSummary.transform((v) => (v ? v : null)),
    description: portfolioDescription.transform((v) => (v ? v : null)),
    sourceProjectId: nullableUuid,
    visibility: z.enum(["public", "private"]),
    confirmedReal: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).some((k) => k !== "confirmedReal" && v[k as keyof typeof v] !== undefined), { message: "nothing to update" });

/** POST /api/portfolio-projects/:id/media */
export const addMediaSchema = z.object({ fileId: z.string().uuid(), altText: mediaAltText });

/** PATCH /api/portfolio-projects/:id/media/:mediaId — either reorder or change the alt text, never both. */
export const updateMediaSchema = z.union([
  z.object({ direction: z.enum(["up", "down"]) }).strict(),
  z.object({ altText: mediaAltText }).strict(),
]);

export const portfolioIdSchema = z.object({ id: z.string().uuid() });
export const portfolioMediaIdsSchema = z.object({ id: z.string().uuid(), mediaId: z.string().uuid() });

export const MAX_PORTFOLIO_IMAGES = 8;
