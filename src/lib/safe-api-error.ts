// Blocker 7 (input security baseline): shared, safe API error conversion.
// Per DALOLX_SECURITY_HTTP_HARDENING_ARCHITECTURE.md §8 — production
// responses must never carry stack traces, SQL error text, schema details,
// or internal paths, regardless of environment. There is no "dev mode is
// more permissive" exception once real client data can reach the system,
// and this project has no separate staging tier to have practiced looser
// rules in anyway (01_SYSTEM_ARCHITECTURE.md §11).

export interface SafeApiError {
  error: string;
  status: number;
}

/**
 * Maps an unknown thrown value to a PUBLIC ERROR (safe to return to the
 * client) — never the raw error itself. Route handlers should log the raw
 * `cause` server-side (SAFE LOG territory) separately from what this
 * function returns.
 *
 * `patterns` lets a call site map specific known error substrings (e.g. ones
 * raised by a SECURITY DEFINER function with a deliberate message, like
 * fn_verify_payment's "not found" vs "already verified") to the right HTTP
 * status — anything unmatched falls through to a generic 500, never the
 * original message.
 */
export function toSafeApiError(
  cause: unknown,
  patterns: Array<{ test: RegExp; status: number; message: string }> = []
): SafeApiError {
  const rawMessage = cause instanceof Error ? cause.message : String(cause);

  for (const p of patterns) {
    if (p.test.test(rawMessage)) {
      return { error: p.message, status: p.status };
    }
  }

  // Deliberately generic — no part of `rawMessage` is echoed back. A
  // developer investigating a report should use the correlation ID / server
  // logs (SAFE LOG), not what the client received.
  return { error: "internal server error", status: 500 };
}
