import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { requireFounderForPortfolio, refreshPublicPortfolio } from "@/server/portfolio/guard";
import { portfolioIdSchema, updatePortfolioSchema } from "@/validation/portfolio";

/**
 * Founder/owner edits a case study's text, slug, source project or visibility. There is no hard delete: "unpublish" is
 * visibility = private. Setting visibility to public needs `confirmedReal: true`, every time it is set to public.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const denied = await requireFounderForPortfolio(request, supabase, admin, user.id, "update");
  if (denied) return denied;

  if (!portfolioIdSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const parsed = updatePortfolioSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "please check the fields you changed" }, { status: 400 });
  const d = parsed.data;

  if (d.visibility === "public" && d.confirmedReal !== true) {
    return NextResponse.json({ error: "confirm that this is real delivered work the client agrees to show before publishing" }, { status: 422 });
  }
  if (d.sourceProjectId) {
    const { data: source } = await admin.from("projects").select("status").eq("id", d.sourceProjectId).maybeSingle();
    if (!source) return NextResponse.json({ error: "source project not found" }, { status: 404 });
    if (source.status !== "completed") return NextResponse.json({ error: "the source project must be completed" }, { status: 422 });
  }

  const { data: current } = await supabase.from("portfolio_projects").select("id, slug, visibility").eq("id", id).maybeSingle();
  if (!current) return NextResponse.json({ error: "case study not found" }, { status: 404 });

  const changes: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (d.title !== undefined) changes.title = d.title;
  if (d.slug !== undefined) changes.slug = d.slug;
  if (d.summary !== undefined) changes.summary = d.summary;
  if (d.description !== undefined) changes.description = d.description;
  if (d.sourceProjectId !== undefined) changes.source_project_id = d.sourceProjectId;
  if (d.visibility !== undefined) changes.visibility = d.visibility;

  const { data: updated, error } = await supabase.from("portfolio_projects").update(changes).eq("id", id).select("id, slug, visibility").maybeSingle();
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /duplicate key|portfolio_projects_slug/i, status: 409, message: "that address (slug) is already used by another case study" },
      { test: /row-level security|permission denied/i, status: 403, message: "forbidden" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }
  if (!updated) return NextResponse.json({ error: "case study not found" }, { status: 404 });

  await writeAuditEvent({ actorId: user.id, action: "PORTFOLIO_UPDATED", entityType: "portfolio_projects", entityId: id, metadata: { fields: Object.keys(changes).filter((k) => k !== "updated_at") } });
  if (d.visibility !== undefined && d.visibility !== current.visibility) {
    await writeAuditEvent({ actorId: user.id, action: "PORTFOLIO_VISIBILITY_CHANGED", entityType: "portfolio_projects", entityId: id, metadata: { from: current.visibility, to: d.visibility } });
  }
  await refreshPublicPortfolio();
  return NextResponse.json({ id: updated.id, slug: updated.slug, visibility: updated.visibility });
}
