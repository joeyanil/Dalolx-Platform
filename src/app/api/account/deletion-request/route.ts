import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { requireStepUp } from "@/server/auth/require-step-up";
import { writeAuditEvent } from "@/server/audit/log";
import { recordSecurityEvent } from "@/server/audit/security-event";
import { getClientIp } from "@/server/rate-limit/client-ip";

// Account deletion request — 12_TESTING_ACCEPTANCE_SPEC.md §2.10, 04_AUTH_SECURITY_SPEC.md §1.
//
// "Deletion" here is anonymization + loss of access, NEVER removal of business records:
//   personal profile data → anonymized (fn_anonymize_client_account, migration 0040)
//   financial / contract / dispute / audit records → retained, still attributed to the anonymous id
//   the account can never log in again → sessions revoked, identity scrambled, login banned
//
// CLIENT accounts only. Team/founder/owner removal is owner/founder-authorized (Master Spec §4.5), not
// self-service; a team member calling this is refused and the attempt is recorded.
//
// Order is deliberate, for failure-safety:
//   1. audit the REQUEST first — no deletion can ever happen unrecorded (if this throws, nothing ran);
//   2. anonymize (idempotent), 3. revoke sessions, 4. scramble the Auth identity (removes the real
//      email/name from auth.users), 5. ban LAST. Steps 2–4 are retry-safe: until the ban lands the user
//      can still sign in and call this again. The irreversible "cannot log in" step only happens once
//      everything before it has succeeded.
const bodySchema = z.object({ confirm: z.literal(true) });

const FOREVER = "876000h"; // ~100 years; GoTrue has no "permanent" ban value

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "explicit confirmation required" }, { status: 400 });
  }

  const admin = createAdminClient();

  const { data: isTeam } = await supabase.rpc("fn_is_team");
  if (isTeam) {
    await recordSecurityEvent(admin, {
      userId: user.id,
      eventType: "forbidden_account_deletion_attempt",
      ip: getClientIp(request),
      metadata: { reason: "team_account_not_self_service" },
    });
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // Irreversible → recent password re-entry required (04 §6), same gate as refunds/ownership transfer.
  const stepUpOk = await requireStepUp(user.id, request);
  if (!stepUpOk) return NextResponse.json({ error: "reauthentication required" }, { status: 401 });

  // 1. The request itself is part of the permanent audit trail — written BEFORE anything changes.
  await writeAuditEvent({
    actorId: user.id,
    action: "ACCOUNT_DELETION_REQUESTED",
    entityType: "profiles",
    entityId: user.id,
    retentionClass: "security",
  });

  const fail = (stage: string, message: string) => {
    console.error(`account deletion incomplete at ${stage}`, message);
    return NextResponse.json({ error: "deletion incomplete — please retry" }, { status: 500 });
  };

  // 2. personal data
  const anon = await admin.rpc("fn_anonymize_client_account", { p_user_id: user.id, p_actor_id: user.id });
  if (anon.error) return fail("anonymize", anon.error.message);

  // 3. every active session and refresh token
  const revoked = await admin.rpc("fn_revoke_user_sessions", { p_user_id: user.id });
  if (revoked.error) return fail("revoke_sessions", revoked.error.message);

  // 4. the identity GoTrue itself holds (real email address, name in user_metadata)
  const scrub = await admin.auth.admin.updateUserById(user.id, {
    email: `deleted-${user.id}@deleted.invalid`,
    email_confirm: true,
    user_metadata: { full_name: null, phone: null, avatar_url: null },
  });
  if (scrub.error) return fail("scrub_identity", scrub.error.message);

  // 5. last: nobody can sign in as this account again
  const ban = await admin.auth.admin.updateUserById(user.id, { ban_duration: FOREVER });
  if (ban.error) return fail("ban", ban.error.message);

  return NextResponse.json({ status: "deleted" });
}
