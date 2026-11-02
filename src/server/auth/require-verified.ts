import "server-only";

/**
 * 04_AUTH_SECURITY_SPEC.md §1: an unverified account may authenticate but
 * must not be able to submit a project request, send a message, upload a
 * file, or submit payment proof — 12_TESTING_ACCEPTANCE_SPEC.md §2.9 tests
 * exactly this. Three existing messaging routes
 * (conversations/[id]/messages, conversations/direct, messages/[id]/reactions)
 * already implement this same one-line check inline and correctly; this
 * gives the routes that were missing it (organizations/[id]/projects,
 * files/upload-url, payments) the identical check under a shared name,
 * without touching the three that already had it right.
 */
export function isEmailVerified(user: { email_confirmed_at?: string | null }): boolean {
  return Boolean(user.email_confirmed_at);
}
