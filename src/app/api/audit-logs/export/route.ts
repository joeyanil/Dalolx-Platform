import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { toCsv, csvResponse } from "@/lib/csv";
import { writeAuditEvent } from "@/server/audit/log";

// Master Spec §8.3: Audit logs' "Export" action. audit_logs RLS (0013)
// already restricts SELECT to owner/founder — same reliance the page
// itself documents — so this route needs no separate permission check of
// its own beyond "is there a session at all."
export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Phase 10: an EXPLICIT founder/owner gate before anything is recorded. This route used to rely on RLS
  // alone — but it wrote its AUDIT_LOG_ACCESSED row first, so any logged-in client could call it in a loop
  // and insert unlimited rows into the audit table (RLS only later returned them an empty export).
  const { data: allowed } = await supabase.rpc("fn_is_founder_or_owner");
  if (!allowed) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  // Invariant 12 — exporting is also "reading" audit_logs, and the event is part of THIS request:
  // awaited, not `void`ed (a floating promise can be cancelled once a Worker has responded, which
  // would silently drop the very record the invariant demands).
  await writeAuditEvent({ actorId: user.id, action: "AUDIT_LOG_ACCESSED", entityType: "audit_logs", metadata: { via: "export" } });

  const entityType = request.nextUrl.searchParams.get("entity_type");
  let query = supabase
    .from("audit_logs")
    .select("id, actor_id, action, entity_type, entity_id, created_at")
    .order("created_at", { ascending: false })
    .limit(2000);
  if (entityType) query = query.eq("entity_type", entityType);

  const { data: logs, error } = await query;
  if (error) return NextResponse.json({ error: "could not export audit logs" }, { status: 500 });

  const csv = toCsv(logs ?? [], ["id", "created_at", "action", "entity_type", "entity_id", "actor_id"]);
  return csvResponse(`audit-logs-${new Date().toISOString().slice(0, 10)}.csv`, csv);
}
