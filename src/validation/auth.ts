import { z } from "zod";

// Phase 10 (finding F-10): every identity email is normalised (trim + lowercase) BEFORE it is
// validated or used. GoTrue treats `Victim@x.com` and `victim@x.com` as one account, but the
// login rate limiter keys its per-account budget on the string it is given — so un-normalised
// input gave each case variant of one address its own 5-attempt budget (2^n variants of an
// n-letter name), defeating the per-account lockout. Normalising here fixes the limiter's
// counting key, the stored security_events metadata, and the address handed to GoTrue together.
export const emailField = z.string().trim().toLowerCase().email().max(254);

// 03_API_CONTRACTS.md §1. Shared by client forms and route handlers.
export const registerSchema = z.object({
  email: emailField,
  password: z.string().min(12, "password must be at least 12 characters")
    .regex(/[A-Z]/, "must contain an uppercase letter")
    .regex(/[a-z]/, "must contain a lowercase letter")
    .regex(/[0-9]/, "must contain a digit"),
  fullName: z.string().min(1).max(200),
  // Exact versions of the legal documents the visitor ticked (Master Spec §15.2). Optional in the schema because a document
  // that is not yet published cannot be accepted; the route requires every PUBLISHED account document to be present.
  legalAcceptances: z.array(z.object({ documentKey: z.string().min(1).max(100), version: z.number().int().positive() })).max(10).optional(),
});

/** The one password policy (04_AUTH_SECURITY_SPEC.md): 12+ characters with upper, lower and a digit. Used at sign-up, reset and change. */
export const newPasswordField = z.string().min(12, "password must be at least 12 characters")
  .regex(/[A-Z]/, "must contain an uppercase letter")
  .regex(/[a-z]/, "must contain a lowercase letter")
  .regex(/[0-9]/, "must contain a digit");

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: newPasswordField,
}).refine((d) => d.currentPassword !== d.newPassword, { message: "the new password must be different", path: ["newPassword"] });

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1),
});

export const passwordResetRequestSchema = z.object({
  email: emailField,
});

export const passwordResetConfirmSchema = z.object({
  token: z.string().min(1),
  newPassword: z.string().min(12)
    .regex(/[A-Z]/).regex(/[a-z]/).regex(/[0-9]/),
});

export const reauthenticateSchema = z.object({
  currentPassword: z.string().min(1),
});

export const createInvitationSchema = z.object({
  email: emailField,
  // 04_AUTH_SECURITY_SPEC.md §4.4: "Team members are never self-registered"
  // — this flow is for TEAM roles only. 'client' is a real seeded role
  // (roles.key, migration 0014) but clients self-register via
  // POST /api/auth/register, never via a team invitation; it was
  // previously included here by mistake, letting a founder "invite" someone
  // as a client through the wrong flow entirely (not a privilege-escalation
  // bug — client is the lowest-privilege role — but a real spec violation,
  // caught by re-deriving the enum from 04 §4.4 rather than trusting the
  // pre-existing list).
  roleKey: z.enum(["founder", "admin", "project_manager", "engineer", "designer"]),
});

export const acceptInvitationSchema = z.object({
  token: z.string().uuid(),
});

// GET/PATCH /api/system-settings (blueprint §7, resolving the [NEEDS
// DECISION] it names). `value` is intentionally unknown-shaped — system_settings.
// value is jsonb and genuinely holds different shapes per key (a bare
// number for every rate_limit.* key, an array for on_hold_reminder_days) —
// the route layer, not this schema, is where is_sensitive/step-up gating
// happens; this only guarantees a `value` key was actually supplied (bare
// z.object({value: z.unknown()}) would silently accept a body with no
// `value` key at all, since z.unknown() accepts undefined too — checked
// empirically, not assumed, before relying on it).
export const updateSystemSettingSchema = z.custom<{ value: unknown }>(
  (data) => typeof data === "object" && data !== null && "value" in data,
  { message: "value is required" }
);
