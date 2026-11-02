import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { isOwner } from "@/server/auth/owner";
import { requireStepUp } from "@/server/auth/require-step-up";
import { hasPermission } from "@/server/authz/permissions";
import { writeAuditEvent } from "@/server/audit/log";
import { updateSystemSettingSchema } from "@/validation/auth";

// See app/api/system-settings/route.ts for the contract this resolves.
//
// The is_sensitive branch below requires BOTH being the owner AND a fresh
// step-up token — 04_AUTH_SECURITY_SPEC.md §6 names "changing owner/
// security settings" and "changing payment-method configuration" as
// step-up-gated regardless of who's calling; system_settings_write's RLS
// policy (migration 0013) only checks fn_is_owner(), which has no concept
// of step-up freshness at all (a merely-still-logged-in owner session would
// pass RLS alone) — so the step-up check here is the layer that actually
// enforces §6, not a redundant restatement of what RLS already does.
//
// The non-sensitive branch mirrors RLS's own fn_is_founder_or_owner() OR
// logic (owner OR founder) exactly, rather than being either stricter (which
// would incorrectly 403 a genuine owner who happens to hold no founder-tier
// role) or looser (which would rely on RLS alone with no app-layer check at
// all) than what RLS already allows. manage_system_settings is a real,
// seeded permission (migration 0014) granted to the founder role — checking
// it here is what gives it functioning meaning for the first time; before
// this route existed nothing ever called fn_has_permission('manage_system_settings').
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;

  const body = await request.json().catch(() => null);
  const parsed = updateSystemSettingSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid input" }, { status: 400 });

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Read through the SAME user-scoped client that will perform the write —
  // if RLS's read policy already hides this row from this caller (a
  // sensitive key, non-founder/owner caller), the 404 here is honest: from
  // this caller's perspective the row does not exist, matching what GET
  // would also show them.
  const { data: existing, error: readError } = await supabase
    .from("system_settings")
    .select("key, is_sensitive")
    .eq("key", key)
    .maybeSingle();
  if (readError || !existing) {
    return NextResponse.json({ error: "setting not found" }, { status: 404 });
  }

  if (existing.is_sensitive) {
    if (!(await isOwner(user.id))) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const stepUpOk = await requireStepUp(user.id, request);
    if (!stepUpOk) {
      return NextResponse.json({ error: "reauthentication required" }, { status: 401 });
    }
  } else {
    const allowed = (await isOwner(user.id)) || (await hasPermission(supabase, "manage_system_settings"));
    if (!allowed) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  }

  const { data: updated, error: updateError } = await supabase
    .from("system_settings")
    .update({ value: parsed.data.value, updated_at: new Date().toISOString(), updated_by: user.id })
    .eq("key", key)
    .select("key, value, is_sensitive, updated_at, updated_by")
    .maybeSingle();

  // RLS's own with-check is the final, authoritative backstop — if the two
  // app-layer branches above ever disagreed with it (a bug), the write
  // itself would fail here rather than silently succeeding.
  if (updateError || !updated) {
    return NextResponse.json({ error: "update failed" }, { status: 500 });
  }

  await writeAuditEvent({
    actorId: user.id,
    action: "SYSTEM_SETTING_UPDATED",
    entityType: "system_settings",
    metadata: { key },
    retentionClass: existing.is_sensitive ? "security" : "operational",
  });

  return NextResponse.json({ setting: updated });
}
