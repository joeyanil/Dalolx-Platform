import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAuditEvent } from "@/server/audit/log";
import { recordSecurityEvent } from "@/server/audit/security-event";
import { getClientIp } from "@/server/rate-limit/client-ip";
import { toSafeApiError } from "@/lib/safe-api-error";
import { suspendBodySchema } from "@/validation/accounts";

export type AccountKind = "client" | "team";

/**
 * Suspension = ban future logins (Auth) + kill live sessions + a flag on the profile. It never touches projects, payments or files
 * (owner decision). The order below is deliberate so a refusal can never leave a half-banned account, and a failure half-way can
 * always be retried:
 *   suspend:   check (read-only, every rule) → ban → revoke sessions → flag (set last, under a row lock)
 *   reinstate: check                         → unban                  → flag (cleared last)
 */
const BAN = "87600h"; // ~10 years: GoTrue has no open-ended ban. (Deleted accounts use 876000h and are never reinstated.)

const PATTERNS = [
  { test: /only a founder|only the owner|owner account/i, status: 403, message: "forbidden" },
  { test: /own account/i, status: 400, message: "you cannot suspend or reinstate your own account" },
  { test: /account not found/i, status: 404, message: "account not found" },
  { test: /this is a (team|client) account/i, status: 403, message: "forbidden" },
  { test: /already suspended/i, status: 409, message: "this account is already suspended" },
  { test: /not suspended/i, status: 409, message: "this account is not suspended" },
  { test: /was deleted/i, status: 409, message: "this account was deleted and cannot be changed" },
  { test: /reason must/i, status: 400, message: "the reason must be at most 500 characters" },
];

/** A refusal that looks like probing (wrong role, wrong kind of target, protected target) is also a security event. */
const SUSPICIOUS = /only a founder|only the owner|owner account|this is a (team|client) account/i;

const AUDIT = {
  client: { suspend: "CLIENT_ACCOUNT_SUSPENDED", reinstate: "CLIENT_ACCOUNT_REINSTATED" },
  team: { suspend: "TEAM_MEMBER_SUSPENDED", reinstate: "TEAM_MEMBER_REINSTATED" },
} as const;

interface Ctx { request: NextRequest; admin: SupabaseClient; actorId: string; targetId: string; kind: AccountKind }

async function refuse(ctx: Ctx, action: "suspend" | "reinstate", message: string) {
  const safe = toSafeApiError(new Error(message), PATTERNS);
  if (SUSPICIOUS.test(message)) {
    await recordSecurityEvent(ctx.admin, { userId: ctx.actorId, eventType: `forbidden_${action}_attempt`, ip: getClientIp(ctx.request), metadata: { reason: "refused_by_database", kind: ctx.kind } });
  }
  return NextResponse.json({ error: safe.error }, { status: safe.status });
}

/** Reads the optional `{ reason }` body. Returns the reason, or a 400 response when the body is present but invalid. */
export async function readSuspendReason(request: NextRequest): Promise<{ reason?: string } | NextResponse> {
  const raw = await request.text();
  if (!raw.trim()) return {};
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return NextResponse.json({ error: "invalid request" }, { status: 400 }); }
  const parsed = suspendBodySchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "the reason must be at most 500 characters" }, { status: 400 });
  return { reason: parsed.data.reason };
}

export async function suspendAccount(ctx: Ctx, reason: string | undefined): Promise<NextResponse> {
  const { admin, actorId, targetId, kind } = ctx;
  const check = await admin.rpc("fn_check_account_action", { p_actor: actorId, p_target: targetId, p_kind: kind, p_action: "suspend" });
  if (check.error) return refuse(ctx, "suspend", check.error.message);

  const { error: banError } = await admin.auth.admin.updateUserById(targetId, { ban_duration: BAN });
  if (banError) return NextResponse.json({ error: "suspension failed" }, { status: 500 });

  // Banning alone does not invalidate an already-issued token; fn_revoke_user_sessions (0041) deletes the sessions and refresh tokens.
  const { error: revokeError } = await admin.rpc("fn_revoke_user_sessions", { p_user_id: targetId });
  if (revokeError) {
    console.error("suspend: ban applied but session revocation failed", revokeError.message);
    return NextResponse.json({ error: "suspension incomplete — retry" }, { status: 500 });
  }

  const flag = await admin.rpc("fn_suspend_account", { p_actor: actorId, p_target: targetId, p_kind: kind, p_reason: reason ?? null });
  if (flag.error) {
    if (/already suspended/i.test(flag.error.message)) return refuse(ctx, "suspend", flag.error.message); // two people at once: the other one won
    console.error("suspend: ban applied but the profile flag failed", flag.error.message);
    return NextResponse.json({ error: "suspension incomplete — retry" }, { status: 500 });
  }

  await admin.from("security_events").insert({ user_id: targetId, event_type: "account_suspended", metadata: { suspended_by: actorId, kind } });
  await writeAuditEvent({ actorId, action: AUDIT[kind].suspend, entityType: "auth.users", entityId: targetId, metadata: reason ? { reason } : {} });
  return NextResponse.json({ status: "suspended" });
}

export async function reinstateAccount(ctx: Ctx): Promise<NextResponse> {
  const { admin, actorId, targetId, kind } = ctx;
  const check = await admin.rpc("fn_check_account_action", { p_actor: actorId, p_target: targetId, p_kind: kind, p_action: "reinstate" });
  if (check.error) return refuse(ctx, "reinstate", check.error.message);

  const { error: unbanError } = await admin.auth.admin.updateUserById(targetId, { ban_duration: "none" });
  if (unbanError) return NextResponse.json({ error: "reinstatement failed" }, { status: 500 });

  const flag = await admin.rpc("fn_reinstate_account", { p_actor: actorId, p_target: targetId, p_kind: kind });
  if (flag.error) {
    if (/not suspended/i.test(flag.error.message)) return refuse(ctx, "reinstate", flag.error.message);
    console.error("reinstate: unbanned but the profile flag failed", flag.error.message);
    return NextResponse.json({ error: "reinstatement incomplete — retry" }, { status: 500 });
  }

  await admin.from("security_events").insert({ user_id: targetId, event_type: "account_reinstated", metadata: { reinstated_by: actorId, kind } });
  await writeAuditEvent({ actorId, action: AUDIT[kind].reinstate, entityType: "auth.users", entityId: targetId });
  return NextResponse.json({ status: "reinstated" });
}
