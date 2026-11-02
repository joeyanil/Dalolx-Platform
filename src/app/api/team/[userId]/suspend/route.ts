import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { recordSecurityEvent } from "@/server/audit/security-event";
import { getClientIp } from "@/server/rate-limit/client-ip";
import { z } from "zod";
import { readSuspendReason, suspendAccount } from "@/server/accounts/suspension";

// 04_AUTH_SECURITY_SPEC.md §7: "session revocation... available to admins
// (force logout on suspension)." Suspension = ban future logins AND kill
// any currently-active session, not just one or the other.
const paramsSchema = z.object({ userId: z.string().uuid() });

export async function POST(request: NextRequest, { params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const parsedParams = paramsSchema.safeParse({ userId });
  if (!parsedParams.success) {
    return NextResponse.json({ error: "invalid user id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user: actor } } = await supabase.auth.getUser();
  if (!actor) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Phase 10 (F-5): 03_API_CONTRACTS.md §12 says founder/owner; Master Spec §4.5 says "team/founder
  // account suspension... owner/founder-authorized only" and §8 "founder-level changes require
  // [the owner]". The previous gate was `manage_team` alone, which the `admin` role also holds —
  // so an admin could lock a founder out (Invariant 2: founder equality). Now: caller must be a
  // founder or the owner; and suspending a founder-tier target is owner-only.
  const admin = createAdminClient();
  const ip = getClientIp(request);
  const deny = async (reason: string) => {
    await recordSecurityEvent(admin, { userId: actor.id, eventType: "forbidden_suspend_attempt", ip, metadata: { reason } });
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  };

  // Phase 13: founder/owner is the whole gate. `manage_team` is no longer also required: an owner may have no role row
  // (so no permission), and every founder holds it anyway. The `admin` role alone is still refused.
  const { data: callerIsFounderTier } = await supabase.rpc("fn_is_founder_or_owner");
  if (callerIsFounderTier !== true) return deny("caller_not_founder_tier");

  // Suspending yourself is never a legitimate admin action and is the easiest way to lock the
  // only remaining operator out of the platform.
  if (parsedParams.data.userId === actor.id) {
    return NextResponse.json({ error: "you cannot suspend your own account" }, { status: 400 });
  }

  // Invariant-1-adjacent: the owner can never be suspended by anyone,
  // including via this route — fn_is_owner already backs the target-side
  // check server-side, not just a UI omission.
  const { data: targetIsOwner } = await admin.rpc("fn_is_owner", { p_user_id: parsedParams.data.userId });
  if (targetIsOwner) {
    return deny("target_is_owner");
  }

  // Founder-tier target ⇒ only the owner may do it (Invariant 2 — no founder acts on a peer).
  const { data: targetIsFounderTier } = await admin.rpc("fn_is_founder_or_owner", { p_user_id: parsedParams.data.userId });
  if (targetIsFounderTier) {
    const { data: callerIsOwner } = await admin.rpc("fn_is_owner", { p_user_id: actor.id });
    if (!callerIsOwner) return deny("founder_target_requires_owner");
  }

  // The body is optional ({ reason }); the ban, session revocation, profile flag, security event and audit live in the shared helper
  // (also used by the client route) so both screens behave identically. fn_check_account_action repeats these rules in the database.
  const body = await readSuspendReason(request);
  if (body instanceof NextResponse) return body;
  return suspendAccount({ request, admin, actorId: actor.id, targetId: parsedParams.data.userId, kind: "team" }, body.reason);
}
