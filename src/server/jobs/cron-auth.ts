import { timingSafeEqual } from "@/lib/timing-safe";

/**
 * Shared bearer check for every /api/cron/** route. These routes run with the service role and can
 * change platform-wide state, so they must never be publicly triggerable.
 *
 * Fails CLOSED: an unset or empty CRON_SECRET means nobody is authorized — never "open". Constant-time
 * compare (Phase 10 F-3): `===` would leak the matching prefix length through response timing.
 */
export function isCronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization");
  if (!header) return false;
  return timingSafeEqual(header, `Bearer ${secret}`);
}
