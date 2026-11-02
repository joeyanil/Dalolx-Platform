import { z } from "zod";
import { emailField } from "@/validation/auth";

// Matches organization_members.org_role's CHECK constraint
// (00000000000002_organizations.sql) exactly.
export const ORG_ROLES = ["org_admin", "project_contact", "billing_contact", "technical_contact"] as const;

export const inviteOrganizationMemberSchema = z.object({
  email: emailField,
  orgRole: z.enum(ORG_ROLES),
});

export const changeOrganizationMemberRoleSchema = z.object({
  orgRole: z.enum(ORG_ROLES),
});

export const acceptOrganizationInvitationSchema = z.object({
  token: z.string().uuid(),
});
