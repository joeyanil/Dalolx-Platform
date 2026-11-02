import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyQuoteResponded } from "@/server/notifications/domain-events";
import { toSafeApiError } from "@/lib/safe-api-error";
import { respondToQuoteSchema } from "@/validation/quotes";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

// The client-facing counterpart to /send — accept/request_changes/decline.
// All the actual cascading logic (Invariant 9 freeze, APPROVED ->
// DEPOSIT_PENDING auto-transition, deposit invoice creation) lives in
// fn_respond_to_quote (migration 0020), verified via pgTAP (08); this route
// stays thin, per the API pipeline in the security architecture §7.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }
  const body = await request.json().catch(() => null);
  const parsed = respondToQuoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Authorization is RLS-carried, but it must actually be EXERCISED, not just
  // referenced in a comment: fn_respond_to_quote is SECURITY DEFINER and
  // trusts p_actor_id completely (it has no internal ownership check — see
  // its own definition, migration 0020), and its EXECUTE grant is revoked
  // from anon/authenticated (0028), so this route calling it via the admin
  // client is the ONLY remaining gate. Fetching the row through the
  // user-scoped client first forces quote_versions_read's own
  // fn_is_project_accessible check to actually run — a quote belonging to a
  // different organization simply doesn't come back, closing what was
  // otherwise a same-shape IDOR to the fn_grant_owner one 0028 fixed.
  const { data: visible } = await supabase.from("quote_versions").select("id").eq("id", id).maybeSingle();
  if (!visible) return NextResponse.json({ error: "quote version not found" }, { status: 404 });

  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_respond_to_quote", {
    p_quote_version_id: id,
    p_actor_id: user.id,
    p_decision: parsed.data.decision,
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      // Phase 10 (F-11/migration 0039): not a member of the project's client organization.
      { test: /client organization/i, status: 403, message: "forbidden" },
      // Checked before /not found/i deliberately: an "already accepted"
      // message could otherwise be misread by a substring match on "not
      // found" (that exact collision is what migration 0032 fixed at the
      // source — this ordering is kept as defense-in-depth, not because
      // fn_respond_to_quote still produces that text for a repeat accept;
      // it now no-ops instead, per 12_TESTING_ACCEPTANCE_SPEC.md §2.2).
      { test: /already accepted/i, status: 409, message: "this quote has already been responded to" },
      { test: /not found/i, status: 404, message: "quote version not found" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({
    actorId: user.id,
    action: "QUOTE_RESPONDED",
    entityType: "quote_versions",
    entityId: id,
    metadata: { decision: parsed.data.decision },
  });

  await notifyQuoteResponded(admin, id, parsed.data.decision);

  return NextResponse.json({ status: parsed.data.decision });
}
