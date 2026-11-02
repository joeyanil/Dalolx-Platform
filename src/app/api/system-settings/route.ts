import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";

// DALOLX_IMPLEMENTATION_BLUEPRINT.md §7's own "NEEDS DECISION -> resolved as
// an addition": "GET /api/system-settings (owner/founder read) ... PATCH
// /api/system-settings/:key (owner-only for security-sensitive keys,
// founder-permitted for operational ones)". Neither endpoint existed before
// this phase — the directory was present but empty. This also gives
// 04_AUTH_SECURITY_SPEC.md §6's "changing owner/security settings" and
// "changing payment-method configuration" step-up requirements somewhere to
// actually apply (see the [key] route) — those two items had no endpoint
// at all to gate before this.
//
// Gated at the route layer, not just RLS: system_settings_read's own policy
// (migration 0013) already lets ANY authenticated caller read non-sensitive
// rows, which is correct for RLS's job (protecting sensitive rows from
// non-founders) but wider than this specific endpoint's documented contract
// ("owner/founder read"). fn_is_founder_or_owner() is called explicitly
// here so a plain client account gets 403 from the endpoint itself, not a
// filtered-but-200 response.
export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: allowed } = await supabase.rpc("fn_is_founder_or_owner");
  if (!allowed) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { data, error } = await supabase
    .from("system_settings")
    .select("key, value, is_sensitive, updated_at, updated_by")
    .order("key");
  if (error) return NextResponse.json({ error: "failed to load settings" }, { status: 500 });

  return NextResponse.json({ settings: data });
}
