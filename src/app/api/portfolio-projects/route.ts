import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { requireFounderForPortfolio, refreshPublicPortfolio } from "@/server/portfolio/guard";
import { createPortfolioSchema } from "@/validation/portfolio";

/**
 * Founder/owner creates a case study (default private). The write goes through the caller's own RLS-scoped client, so the
 * database's founder-only policy is the authority and this check is the first layer. Publishing needs `confirmedReal: true`
 * ("real delivered work, client agrees") — the "no fabricated data" rule. A source project must be completed.
 */
export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const denied = await requireFounderForPortfolio(request, supabase, admin, user.id, "create");
  if (denied) return denied;

  const parsed = createPortfolioSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "please check the title, address (slug), summary and description" }, { status: 400 });
  const d = parsed.data;

  if (d.visibility === "public" && d.confirmedReal !== true) {
    return NextResponse.json({ error: "confirm that this is real delivered work the client agrees to show before publishing" }, { status: 422 });
  }
  if (d.sourceProjectId) {
    const { data: source } = await admin.from("projects").select("status").eq("id", d.sourceProjectId).maybeSingle();
    if (!source) return NextResponse.json({ error: "source project not found" }, { status: 404 });
    if (source.status !== "completed") return NextResponse.json({ error: "the source project must be completed" }, { status: 422 });
  }

  const { data: row, error } = await supabase
    .from("portfolio_projects")
    .insert({ title: d.title, slug: d.slug, summary: d.summary, description: d.description, source_project_id: d.sourceProjectId, visibility: d.visibility })
    .select("id, slug")
    .single();
  if (error || !row) {
    const safe = toSafeApiError(new Error(error?.message ?? "insert failed"), [
      { test: /duplicate key|portfolio_projects_slug/i, status: 409, message: "that address (slug) is already used by another case study" },
      { test: /row-level security|permission denied/i, status: 403, message: "forbidden" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "PORTFOLIO_CREATED", entityType: "portfolio_projects", entityId: row.id, metadata: { slug: row.slug, visibility: d.visibility } });
  if (d.visibility === "public") await refreshPublicPortfolio();
  return NextResponse.json({ id: row.id, slug: row.slug, visibility: d.visibility }, { status: 201 });
}
