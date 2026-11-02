import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Checks whether the CALLING USER (as established by the given per-request,
 * cookie-bound client — never the admin client, since fn_has_permission
 * reads auth.uid() internally) holds a given RBAC permission key.
 *
 * This wraps the same `fn_has_permission(p_key)` RPC that 13 existing route
 * handlers across other phases already call directly and consistently
 * (team suspend, refunds, quotes, contracts, milestones, payments,
 * projects, disputes) — those are left as-is rather than churned onto this
 * wrapper for a non-functional refactor, out of scope for this phase. New
 * Phase-2-owned call sites (system-settings) use this helper going forward;
 * it is the "Enforced in" location the architecture map (blueprint §4, RBAC
 * row) already names for exactly this purpose.
 */
export async function hasPermission(supabase: SupabaseClient, key: string): Promise<boolean> {
  const { data } = await supabase.rpc("fn_has_permission", { p_key: key });
  return data === true;
}
