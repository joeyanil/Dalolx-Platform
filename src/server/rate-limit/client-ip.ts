import "server-only";

/**
 * Best-effort client IP extraction from a Next.js Route Handler request.
 *
 * This app deploys to Cloudflare via OpenNext (01_SYSTEM_ARCHITECTURE.md) —
 * Cloudflare sets `CF-Connecting-IP` on every request it proxies, and that
 * header cannot be spoofed by the client (Cloudflare overwrites it at the
 * edge regardless of what the origin request claimed). `X-Forwarded-For` is
 * kept only as a fallback for local dev / any non-Cloudflare environment,
 * where it's the standard the request already carries but IS in principle
 * spoofable by a direct caller — acceptable here because it's a fallback,
 * not the production path, and this value only ever feeds abuse-rate
 * counting, never an authorization decision.
 *
 * Returns null (never throws) when no IP-bearing header is present at all —
 * every call site must treat "unknown IP" as "skip the IP-scoped check,
 * keep the per-account/per-email one", not as a bypass of rate limiting
 * altogether.
 */
export function getClientIp(request: Request): string | null {
  const cf = request.headers.get("cf-connecting-ip")?.trim();
  if (cf && isValidIp(cf)) return cf;

  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    // X-Forwarded-For can be a comma-separated chain (proxy1, proxy2, ...);
    // the first entry is the original client.
    const first = xff.split(",")[0]?.trim();
    if (first && isValidIp(first)) return first;
  }

  return null;
}

/**
 * Phase 10 (finding F-7): the value lands in `security_events.ip`, a Postgres `inet` column.
 * An unvalidated header value like `X-Forwarded-For: x` makes that INSERT fail — and the login
 * route ignores insert errors, so a failed login would then be recorded in NEITHER the per-IP
 * NOR the per-email counter (both read security_events), i.e. a free rate-limit bypass for anyone
 * who can send the header (any non-Cloudflare path; Cloudflare itself always sets the real one).
 * Anything that is not a literal IPv4/IPv6 address is treated as "unknown IP" (null), which every
 * caller already handles. Pure JS (no node:net) so it behaves identically on Workers and Node.
 */
export function isValidIp(value: string): boolean {
  if (value.length > 45) return false;
  const v4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
  if (v4.test(value)) return true;
  if (!value.includes(":") || !/^[0-9a-fA-F:.]+$/.test(value)) return false;
  try {
    // The WHATWG URL parser validates IPv6 literals strictly (incl. :: compression, v4-mapped).
    new URL(`http://[${value}]/`);
    return true;
  } catch {
    return false;
  }
}
