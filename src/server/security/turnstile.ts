import "server-only";

/**
 * Cloudflare Turnstile server-side verification for the public /contact intake.
 *
 *  - TURNSTILE_SECRET_KEY unset  -> verification is SKIPPED (`skipped: true`). The form keeps the
 *    per-IP rate limit and the honeypot. This is deliberate so the site is usable before the keys
 *    exist; the launch checklist (docs/runbooks/launch-checklist.md) lists the keys as required for launch.
 *  - Key set                     -> a token is REQUIRED and must verify. Fails CLOSED: if Cloudflare
 *    can't be reached, the submission is refused (a lead form can afford to retry; it can't afford
 *    to be an open door).
 * Tokens are single-use and expire in ~5 minutes; Cloudflare enforces both.
 */
const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileResult = { ok: true; skipped: boolean } | { ok: false; reason: "missing_token" | "rejected" | "unreachable" };

export async function verifyTurnstile(token: unknown, ip: string | null): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return { ok: true, skipped: true };
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return { ok: false, reason: "missing_token" };

  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set("remoteip", ip);
    const res = await fetch(SITEVERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { ok: false, reason: "unreachable" };
    const data = (await res.json()) as { success?: boolean };
    return data.success === true ? { ok: true, skipped: false } : { ok: false, reason: "rejected" };
  } catch (error) {
    console.error("[turnstile] verification request failed", error);
    return { ok: false, reason: "unreachable" };
  }
}
