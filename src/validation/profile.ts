import { z } from "zod";

const optionalText = (max: number) => z.string().trim().max(max);

/** PATCH /api/profile — the signed-in user's own profile. Every field optional; at least one required. */
export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(1).max(200).optional(),
  displayName: optionalText(100).optional(),
  phone: z.string().trim().max(40).regex(/^[0-9+()\-.\s]*$/, "digits, spaces and + ( ) - . only").optional(),
  locale: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/, "use a code like en or en-US").optional(),
}).refine((d) => Object.keys(d).length > 0, { message: "nothing to update" });

/** PATCH /api/organizations/:id — company profile (Master Spec §8.1). '' clears an optional field. */
export const updateOrganizationProfileSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  country: optionalText(100).optional(),
  preferredCurrency: z.string().trim().toUpperCase().regex(/^([A-Z]{3})?$/, "3-letter currency code like USD").optional(),
  preferredLanguage: z.string().trim().regex(/^([a-z]{2}(-[A-Z]{2})?)?$/, "language code like en or en-US").optional(),
}).refine((d) => Object.keys(d).length > 0, { message: "nothing to update" });
