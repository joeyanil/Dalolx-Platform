// Blocker 7: reusable same-origin validation for state-changing requests —
// the CSRF defense-in-depth layer recommended in
// DALOLX_SECURITY_HTTP_HARDENING_ARCHITECTURE.md §4/§6, on top of (not
// instead of) SameSite=Lax cookies.

/**
 * Confirms the request's Origin (or, failing that, Referer) header matches
 * the given expected origin. Route handlers for state-changing requests
 * (`POST`/`PATCH`/`DELETE`) should call this before touching the database.
 * A missing Origin/Referer header (some legitimate same-origin requests omit
 * it) is treated as a FAILURE here deliberately — callers that need a softer
 * policy for a specific route should say so explicitly, not get it silently
 * from this shared default.
 */
export function isSameOrigin(request: Request, expectedOrigin: string): boolean {
  const origin = request.headers.get("origin");
  if (origin) return origin === expectedOrigin;

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).origin === expectedOrigin;
    } catch {
      return false;
    }
  }
  return false;
}
