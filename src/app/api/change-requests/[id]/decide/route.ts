import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyChangeRequestDecided } from "@/server/notifications/domain-events";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });
const bodySchema = z.object({ decision: z.enum(["approved", "rejected"]) });

// Invariant 13: approving a change request records the decision here; it
// does NOT itself touch quotes/milestones amounts — any resulting quote
// revision goes through the normal POST /api/quotes flow (a new version),
// never a direct field edit. This route deliberately stops at "decided,"
// not "and also silently changed the price."
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }
  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid input" }, { status: 400 });

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: canManage } = await supabase.rpc("fn_has_permission", { p_key: "manage_projects" });
  if (!canManage) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const admin = createAdminClient();
  const { data: existing } = await admin.from("change_requests").select("status").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "change request not found" }, { status: 404 });
  if (existing.status !== "pending") {
    return NextResponse.json({ error: "change request already decided" }, { status: 409 });
  }

  const { error } = await admin
    .from("change_requests")
    .update({ status: parsed.data.decision, decided_by: user.id, decided_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return NextResponse.json({ error: "decision failed" }, { status: 500 });

  await writeAuditEvent({
    actorId: user.id, action: "CHANGE_REQUEST_DECIDED", entityType: "change_requests", entityId: id,
    metadata: { decision: parsed.data.decision },
  });
  await notifyChangeRequestDecided(admin, id, parsed.data.decision);
  return NextResponse.json({ status: parsed.data.decision });
}
