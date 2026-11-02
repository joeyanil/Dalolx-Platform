import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { toCsv, csvResponse } from "@/lib/csv";

// Master Spec §8.2: Reports' "Export CSV" action. team_reports_read-scope
// tables (projects, payments) already carry their own RLS (fn_is_team()),
// so this route needs no separate permission check beyond "is there a
// session at all" — matching every other team-dashboard page's reliance on
// the (team)/team layout gate + table-level RLS.
export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Team only. RLS would let a client organization read its own rows, but this download is a team tool (Phase 13 owner decision).
  const { data: isTeam } = await supabase.rpc("fn_is_team");
  if (isTeam !== true) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { data: projects, error } = await supabase
    .from("projects")
    .select("id, title, status, commercial_model, created_at, updated_at, organizations(name)");
  if (error) return NextResponse.json({ error: "could not export report" }, { status: 500 });

  const rows = (projects ?? []).map((p) => ({
    id: p.id,
    title: p.title,
    client: (p.organizations as unknown as { name: string } | null)?.name ?? "",
    status: p.status,
    commercial_model: p.commercial_model,
    created_at: p.created_at,
    updated_at: p.updated_at,
  }));

  const csv = toCsv(rows, ["id", "title", "client", "status", "commercial_model", "created_at", "updated_at"]);
  return csvResponse(`projects-report-${new Date().toISOString().slice(0, 10)}.csv`, csv);
}
