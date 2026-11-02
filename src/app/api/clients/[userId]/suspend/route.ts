import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { recordSecurityEvent } from "@/server/audit/security-event";
import { getClientIp } from "@/server/rate-limit/client-ip";
import { readSuspendReason, suspendAccount } from "@/server/accounts/suspension";
import { accountParamsSchema } from "@/validation/accounts";

/**
 * Suspend a CLIENT account: ban logins, revoke sessions, flag the profile. No effect on projects, payments or files (owner decision).
 * Founder or owner only — the `admin` role alone is refused (Invariant 2). There is no client-management permission, so no
 * permission key is involved. The target must be a client (not team, not the owner, not yourself); the database enforces it again.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ userId: string }> }) {
  const parsed = accountParamsSchema.safeParse(await params);
  if (!parsed.success) return NextResponse.json({ error: "invalid user id" }, { status: 400 });

  const supabase = await createServerSupabaseClient();
  const { data: { user: actor } } = await supabase.auth.getUser();
  if (!actor) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { data: founderTier } = await supabase.rpc("fn_is_founder_or_owner");
  if (founderTier !== true) {
    await recordSecurityEvent(admin, { userId: actor.id, eventType: "forbidden_suspend_attempt", ip: getClientIp(request), metadata: { reason: "caller_not_founder_tier", kind: "client" } });
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const ctx = { request, admin, actorId: actor.id, targetId: parsed.data.userId, kind: "client" as const };
  const body = await readSuspendReason(request);
  if (body instanceof NextResponse) return body;
  return suspendAccount(ctx, body.reason);
}
