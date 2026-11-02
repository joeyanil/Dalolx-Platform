import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Read a numeric system_settings value, falling back when the row is missing, unreadable, not a JSON number,
 * or outside [min, max]. A mistyped setting must never take a feature down (same stance as the rate limiter's
 * readLimit and fn_deliver_milestone's fallback).
 */
export async function readNumericSetting(
  admin: SupabaseClient,
  key: string,
  fallback: number,
  bounds: { min: number; max: number },
): Promise<number> {
  const { data, error } = await admin.from("system_settings").select("value").eq("key", key).maybeSingle();
  if (error || !data) return fallback;
  const v = data.value;
  if (typeof v !== "number" || !Number.isFinite(v) || v < bounds.min || v > bounds.max) return fallback;
  return v;
}
