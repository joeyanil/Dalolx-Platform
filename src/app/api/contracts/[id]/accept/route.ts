import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyContractAccepted } from "@/server/notifications/domain-events";
import { toSafeApiError } from "@/lib/safe-api-error";
import { acceptContractSchema } from "@/validation/quotes";
import { z } from "zod";

// [id] is the contract_version id. Client must supply the exact
// version+hash it is looking at (fn_accept_contract_with_legal wraps fn_accept_contract and records, in the SAME
// transaction, which published payment/refund/scope/IP terms applied to this project — migration 0048) — Invariant 10's stale-view protection,
// enforced inside fn_accept_contract (migration 0020), not trusted from a
// client-side "yes I accept" click alone.
const paramsSchema = z.object({ id: z.string().uuid() });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }
  const body = await request.json().catch(() => null);
  const parsed = acceptContractSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Same gap as quotes/respond (see its comment): fn_accept_contract trusts
  // p_actor_id with no internal ownership check, and EXECUTE is revoked from
  // anon/authenticated, so this route is the only remaining gate. Forcing
  // contract_versions_read's fn_is_project_accessible check to actually run
  // before calling the admin RPC closes the IDOR.
  const { data: visible } = await supabase.from("contract_versions").select("id").eq("id", id).maybeSingle();
  if (!visible) return NextResponse.json({ error: "contract version not found" }, { status: 404 });

  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_accept_contract_with_legal", {
    p_contract_version_id: id,
    p_actor_id: user.id,
    p_expected_version_number: parsed.data.versionNumber,
    p_expected_document_hash: parsed.data.documentHash,
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      // Phase 10 (F-11/migration 0039): not a member of the project's client organization.
      { test: /client organization/i, status: 403, message: "forbidden" },
      { test: /not found/i, status: 404, message: "contract version not found" },
      { test: /already accepted/i, status: 409, message: "this contract has already been accepted" },
      { test: /stale contract view/i, status: 409, message: "the contract has changed since you last viewed it — please review the latest version" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "CONTRACT_ACCEPTED", entityType: "contract_versions", entityId: id });
  await notifyContractAccepted(admin, id);
  return NextResponse.json({ status: "accepted" });
}
