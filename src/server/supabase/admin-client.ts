import "server-only";
import { createClient } from "@supabase/supabase-js";
// NOTE: no `<Database>` generic here. supabase-js's RPC/table type inference
// does exact structural matching against literal generated types (confirmed
// by reading postgrest-js's actual type source during Blocker 4 remediation)
// — a structurally-plausible-but-fake placeholder Database type produces
// confusing, incorrect typecheck failures rather than the permissive `any`
// behavior a truly-untyped client gets. Once `npm run generate:types`
// produces the real generated file from a live schema, re-add `<Database>`
// here and it will typecheck correctly against the real, literal types.

/**
 * Service-role Supabase client — BYPASSES RLS ENTIRELY.
 *
 * THIS IS THE ONLY FILE IN THE REPOSITORY ALLOWED TO IMPORT
 * `SUPABASE_SERVICE_ROLE_KEY`. Every other server-side call that can go
 * through the per-request client in `./server-client.ts` (which respects
 * RLS as the calling user) MUST do so — reaching for this file is a decision
 * that removes a whole layer of Invariant 0's defense-in-depth, and should be
 * limited to the narrow set of places that genuinely need it:
 *   - src/server/audit/log.ts        (audit_logs has no INSERT policy for anyone)
 *   - src/server/auth/owner.ts       (system_owners has no write policy for anyone)
 *   - src/server/rate-limit/**       (security_events has no INSERT policy, and
 *                                     its one SELECT policy is own-row-or-founder —
 *                                     a rate limiter must count by IP/email across
 *                                     users who aren't the caller and aren't founders)
 *   - src/server/jobs/**             (scheduled jobs run with no user session)
 *   - fn_verify_payment / fn_transition_project_status callers, which are
 *     already SECURITY DEFINER at the DB layer — using the admin client here
 *     is redundant defense, not the only thing standing between a bug and a
 *     bypassed check, but it IS still deliberate, not a default.
 *
 * The `server-only` import above makes any accidental Client Component
 * import of this file a BUILD FAILURE, not a runtime leak.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error("Supabase admin client misconfigured — missing URL or service-role key");
  }
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
