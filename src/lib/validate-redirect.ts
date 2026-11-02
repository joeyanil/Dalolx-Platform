// Blocker 7: redirect-target validation. Per
// DALOLX_SECURITY_HTTP_HARDENING_ARCHITECTURE.md §5/§6 — an open-redirect is
// exactly the class of bug a "return to where you were" flow (e.g. after
// login) can introduce if the target is trusted from a query param without
// validation. No such flow exists yet (Phase 2 is not implemented in this
// remediation), but this primitive is prepared now so Phase 2 has a correct,
// tested building block to use rather than inventing ad hoc validation
// per-route later.

/**
 * Returns `path` if it is a safe, same-origin, relative redirect target;
 * otherwise returns `fallback`. Rejects absolute URLs (`https://evil.example`),
 * protocol-relative URLs (`//evil.example`), and anything not starting with
 * exactly one leading slash.
 */
export function validateRedirectTarget(path: string | null | undefined, fallback = "/"): string {
  if (!path) return fallback;
  if (!path.startsWith("/")) return fallback; // rejects absolute URLs and bare paths alike
  if (path.startsWith("//")) return fallback; // rejects protocol-relative URLs (//evil.example)
  if (path.includes("\\")) return fallback; // backslash tricks some URL parsers into treating it as //
  try {
    // A relative path shouldn't itself contain another origin once resolved;
    // this also naturally rejects control characters and malformed input.
    const resolved = new URL(path, "https://placeholder.invalid");
    if (resolved.origin !== "https://placeholder.invalid") return fallback;
    return path;
  } catch {
    return fallback;
  }
}
