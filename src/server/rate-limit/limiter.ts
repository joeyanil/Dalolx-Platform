import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// 04_AUTH_SECURITY_SPEC.md §7's abuse-control table names registration,
// login, and password-reset requests as rate-limited actions; §1 says login
// specifically is "rate-limited per IP and per account". system_settings
// already seeds real numeric thresholds for all of these (migration 0014) —
// what was missing, verified by grep against the actual source tree rather
// than trusted from any prior note, was any code that ever read them. This
// is that code.
//
// Deliberately DB-backed (system_settings for the threshold, security_events
// for the count) rather than an in-process counter: this app deploys to
// Cloudflare Workers via OpenNext (01_SYSTEM_ARCHITECTURE.md), where each
// request can be a fresh isolate with no shared memory to a prior one — an
// in-memory limiter would silently do nothing in production while still
// appearing to work in any single long-lived local process, which is a
// dangerous property for a security control to have. Counting security_events
// rows also gets deduplicated audit value for free: every attempt this
// limiter cares about was already being logged there for its own sake.

export interface RateLimitScope {
  /** system_settings.key holding the numeric threshold, as a bare JSON number. */
  settingKey: string;
  /** Used only if the system_settings row is somehow missing — never the primary source of truth. */
  fallbackLimit: number;
  windowMs: number;
  /** security_events.event_type values that count toward this limit. */
  countedEventTypes: string[];
  /** Exactly one of these must be set — the dimension this check is scoped to. */
  ip?: string | null;
  userId?: string | null;
  email?: string | null;
  /** event_type logged (once) when this check itself trips the limit. */
  exceededEventType: string;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  count: number;
}

/**
 * Checks (and, on breach, itself logs) a single rate-limit dimension.
 * Callers scope by exactly one of ip / userId / email per call — checking
 * multiple dimensions (e.g. login's "per IP AND per account") means calling
 * this twice, once per dimension, not one call trying to do both at once.
 * That keeps each call's SQL simple and keeps "which dimension tripped"
 * visible to the caller (and in the logged event) rather than collapsed.
 *
 * Fails OPEN (returns allowed: true) on any read/count error — a rate
 * limiter that itself becomes a way to lock every user out during a
 * transient DB hiccup is a worse outcome than temporarily under-enforcing
 * abuse control. The error is still logged server-side for investigation.
 */
export async function checkRateLimit(admin: SupabaseClient, scope: RateLimitScope): Promise<RateLimitResult> {
  const dimensions = [scope.ip, scope.userId, scope.email].filter((v) => v !== undefined && v !== null);
  if (dimensions.length !== 1) {
    throw new Error("checkRateLimit: exactly one of ip/userId/email must be provided per call");
  }

  const limit = await readLimit(admin, scope.settingKey, scope.fallbackLimit);
  const windowStart = new Date(Date.now() - scope.windowMs).toISOString();

  let query = admin
    .from("security_events")
    .select("id", { count: "exact", head: true })
    .in("event_type", scope.countedEventTypes)
    .gte("created_at", windowStart);

  if (scope.ip) query = query.eq("ip", scope.ip);
  else if (scope.userId) query = query.eq("user_id", scope.userId);
  else query = query.eq("metadata->>email", (scope.email as string).toLowerCase());

  const { count, error } = await query;
  if (error) {
    console.error("rate limit count query failed (failing open)", scope.settingKey, error);
    return { allowed: true, limit, count: 0 };
  }

  const actualCount = count ?? 0;
  const allowed = actualCount < limit;

  if (!allowed) {
    await admin.from("security_events").insert({
      user_id: scope.userId ?? null,
      event_type: scope.exceededEventType,
      ip: scope.ip ?? null,
      metadata: scope.email ? { email: scope.email.toLowerCase() } : null,
    });
  }

  return { allowed, limit, count: actualCount };
}

async function readLimit(admin: SupabaseClient, settingKey: string, fallback: number): Promise<number> {
  const { data, error } = await admin.from("system_settings").select("value").eq("key", settingKey).maybeSingle();
  if (error || !data) return fallback;
  const parsed = Number(data.value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
