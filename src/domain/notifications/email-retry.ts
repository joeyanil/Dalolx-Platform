/**
 * Email retry policy (01_SYSTEM_ARCHITECTURE.md §7: "retry per job-type policy, and if retries exhaust, raise a Critical
 * internal notification — never fail silently"). Pure functions; no I/O.
 */

/** Total send attempts per email, the first immediate attempt included. */
export const MAX_EMAIL_ATTEMPTS = 5;

/** Minutes to wait after the Nth failed attempt (index 0 = after attempt 1). The job ticks every 15 min, so the
 *  effective spacing is rounded up to the next tick. About 8.6 hours from first try to last. */
export const RETRY_DELAY_MINUTES = [5, 30, 120, 360] as const;

export type EmailErrorClass = "transient" | "permanent" | "config";

export interface EmailErrorLike {
  statusCode?: number | null;
  name?: string | null;
  message?: string | null;
}

/**
 *  transient  network trouble, timeouts, 429 rate limit, 5xx: retry with backoff.
 *  config     401/403 or a missing-key / unverified-domain message: affects EVERY email, so retry (it self-heals once fixed)
 *             but also alert immediately instead of waiting hours for the retries to exhaust.
 *  permanent  other 4xx (the address or content is invalid): retrying cannot help, so fail now.
 * Unknown errors are treated as transient: losing an email is worse than one extra attempt.
 */
export function classifyEmailError(err: EmailErrorLike): EmailErrorClass {
  const status = err.statusCode ?? undefined;
  const text = `${err.name ?? ""} ${err.message ?? ""}`.toLowerCase();
  if (status === 401 || status === 403 || /missing_api_key|invalid_api_key|restricted_api_key|key not found|sender.*(invalid|not.*(valid|verified))|(domain|sender).*not.*verified|missing brevo_api_key|notification_email_from not configured/.test(text)) {
    return "config";
  }
  if (status === 408 || status === 429 || (status !== undefined && status >= 500)) return "transient";
  if (status !== undefined && status >= 400 && status < 500) return "permanent";
  if (/validation_error|invalid_from_address|invalid_to_address|invalid_parameter/.test(text)) return "permanent";
  return "transient";
}

export interface FailureOutcome {
  status: "pending" | "failed";
  permanent: boolean;
  /** Minutes until the next attempt; null when no further attempt will be made. */
  delayMinutes: number | null;
}

/** What to record after attempt number `attemptsMade` failed with `errorClass`. */
export function outcomeAfterFailure(attemptsMade: number, errorClass: EmailErrorClass): FailureOutcome {
  if (errorClass === "permanent") return { status: "failed", permanent: true, delayMinutes: null };
  if (attemptsMade >= MAX_EMAIL_ATTEMPTS) return { status: "failed", permanent: false, delayMinutes: null };
  const delay = RETRY_DELAY_MINUTES[Math.min(attemptsMade - 1, RETRY_DELAY_MINUTES.length - 1)]!;
  return { status: "pending", permanent: false, delayMinutes: delay };
}
