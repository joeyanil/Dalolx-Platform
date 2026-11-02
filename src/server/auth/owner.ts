import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/server/supabase/admin-client";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { requireStepUp } from "@/server/auth/require-step-up";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyOwnershipTransferred } from "@/server/notifications/domain-events";
import { recordSecurityEvent } from "@/server/audit/security-event";
import { getClientIp } from "@/server/rate-limit/client-ip";

const transferBodySchema = z.object({ newOwnerUserId: z.string().uuid() });

/**
 * THE SOLE SITE IN THE CODEBASE THAT QUERIES `system_owners` (Invariant 1).
 * If you find yourself about to write `.from("system_owners")` anywhere else,
 * stop and call this function instead, or extend it — do not duplicate the
 * query, or a fix to who-counts-as-owner-logic here silently doesn't apply
 * to the copy elsewhere.
 */
export async function getCurrentOwnerUserId(): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("system_owners")
    .select("user_id")
    .order("granted_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data?.user_id ?? null;
}

export async function isOwner(userId: string): Promise<boolean> {
  const ownerId = await getCurrentOwnerUserId();
  return ownerId !== null && ownerId === userId;
}

/**
 * Transfers ownership via fn_grant_owner (migration 0012) — the only write
 * path to system_owners. Reauthentication step-up (04_AUTH_SECURITY_SPEC.md §6)
 * MUST have already been verified by the caller (the route handler) before
 * this is invoked — this function does not itself check for a step-up token.
 */
export async function transferOwnership(newOwnerUserId: string, currentOwnerUserId: string): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_grant_owner", {
    p_new_owner_user_id: newOwnerUserId,
    p_granted_by: currentOwnerUserId,
  });
  if (error) throw error;
}

/**
 * Full request handling for "transfer ownership" — auth, the current-owner
 * check, step-up, the transfer itself, and the critical-class audit event.
 * 03_API_CONTRACTS.md §12 names the canonical path as
 * POST /api/system-owners/transfer; an existing route at POST /api/owner/
 * transfer (built before that contract was cross-checked) already had this
 * exact logic. Rather than leave two copies to drift, or risk the existing
 * route's caller (the owner-settings UI) by moving/deleting it, both route
 * files now call this one function — the canonical path is real rather than
 * an empty stub, and the pre-existing path keeps working unchanged. A
 * future session (out of this phase's scope) can point the UI at the
 * canonical path and retire the alias.
 */
export async function handleOwnershipTransferRequest(request: NextRequest): Promise<NextResponse> {
  const body = await request.json().catch(() => null);
  const parsed = transferBodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid input" }, { status: 400 });

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const currentOwnerId = await getCurrentOwnerUserId();
  if (currentOwnerId !== user.id) {
    // 12_TESTING_ACCEPTANCE_SPEC.md §2.4: "the attempt itself is captured in security_events".
    // (Phase 10, F-6: this branch previously returned 403 and recorded nothing.) The attempted
    // target is deliberately NOT stored — only who tried, from where.
    await recordSecurityEvent(createAdminClient(), {
      userId: user.id,
      eventType: "forbidden_ownership_transfer_attempt",
      ip: getClientIp(request),
    });
    // Identical to a generic forbidden response — this route existing at
    // all doesn't need to confirm to a non-owner caller who the owner is.
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  if (parsed.data.newOwnerUserId === user.id) {
    return NextResponse.json({ error: "already the current owner" }, { status: 400 });
  }

  const stepUpOk = await requireStepUp(user.id, request);
  if (!stepUpOk) {
    return NextResponse.json({ error: "reauthentication required" }, { status: 401 });
  }

  try {
    await transferOwnership(parsed.data.newOwnerUserId, user.id);
  } catch {
    return NextResponse.json({ error: "transfer failed" }, { status: 500 });
  }

  await writeAuditEvent({
    actorId: user.id,
    action: "OWNERSHIP_TRANSFERRED",
    entityType: "system_owners",
    entityId: parsed.data.newOwnerUserId,
    // Invariant 1 / Master Spec §6.10: the single most sensitive mutation in
    // the platform — the only audit event this phase marks 'critical' by
    // name rather than leaving at the 'operational' default.
    retentionClass: "critical",
  });

  await notifyOwnershipTransferred(createAdminClient(), parsed.data.newOwnerUserId);

  return NextResponse.json({ status: "transferred" });
}
