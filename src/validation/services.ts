import { z } from "zod";

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "use lower-case letters, numbers and dashes").min(2).max(80);
const text = (max: number) => z.string().trim().max(max);

export const serviceStatus = z.enum(["available", "company_capability", "coming_soon"]);

export const serviceSchema = z.object({
  categoryId: z.guid(),
  name: text(120).min(2),
  slug,
  description: text(600).optional().default(""),
  status: serviceStatus,
});
export const servicePatchSchema = serviceSchema.partial().refine((v) => Object.keys(v).length > 0, "nothing to change");

export const categorySchema = z.object({ name: text(120).min(2), slug, description: text(400).optional().default(""), sortOrder: z.number().int().min(0).max(999).optional() });
export const categoryPatchSchema = categorySchema.partial().refine((v) => Object.keys(v).length > 0, "nothing to change");
