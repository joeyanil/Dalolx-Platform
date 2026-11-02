import { z } from "zod";

export const createProjectRequestSchema = z.object({
  organizationName: z.string().min(1).max(200),
  contactName: z.string().min(1).max(200),
  contactEmail: z.string().email(),
  title: z.string().min(1).max(300),
  description: z.string().max(5000).optional(),
  commercialModel: z.enum(["fixed_project", "custom_quote", "hourly_consulting", "retainer"]),
  deliveryModel: z.enum(["build_and_handoff", "build_and_manage", "hybrid"]),
  businessGoal: z.string().max(2000).optional(),
  requiredFeatures: z.string().max(2000).optional(),
  estimatedBudget: z.coerce.number().positive().optional(),
  estimatedBudgetCurrency: z.string().length(3).optional(),
  expectedTimeline: z.string().max(500).optional(),
});

export const assignMemberSchema = z.object({
  userId: z.string().uuid(),
  roleOnProject: z.enum(["lead", "contributor"]),
});

// An already-onboarded client requesting a SECOND (or Nth) project under
// their EXISTING organization — deliberately a different shape from
// createProjectRequestSchema above, which always creates a brand-new
// organization + contact and is meant only for the public, unauthenticated
// /contact intake flow. Reusing that schema/route for a logged-in client
// would silently fork them into a second, duplicate organization instead of
// adding to the one they already belong to.
export const createAdditionalProjectSchema = z.object({
  title: z.string().min(1).max(300),
  description: z.string().max(5000).optional(),
  commercialModel: z.enum(["fixed_project", "custom_quote", "hourly_consulting", "retainer"]),
  deliveryModel: z.enum(["build_and_handoff", "build_and_manage", "hybrid"]),
  businessGoal: z.string().max(2000).optional(),
  requiredFeatures: z.string().max(2000).optional(),
  estimatedBudget: z.coerce.number().positive().optional(),
  estimatedBudgetCurrency: z.string().length(3).optional(),
  expectedTimeline: z.string().max(500).optional(),
});
