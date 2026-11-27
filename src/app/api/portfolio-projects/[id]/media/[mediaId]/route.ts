import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { requireFounderForPortfolio, refreshPublicPortfolio } from "@/server/portfolio/guard";
import { portfolioMediaIdsSchema, updateMediaSchema } from "@/validation/portfolio";
import type { SupabaseClient } from "@supabase/supabase-js";

const RPC_ERRORS = [
  { test: /only a founder/i, status: 403, message: "forbidden" },
  { test: /image not found/i, status: 404, message: "image not found" },
  { test: /alt text|direction must/i, status: 400, message: "invalid input" },
];

/** The image must belong to the case study in the URL — another case study's image id is a plain 404. */
async function mediaBelongsTo(admin: SupabaseClient, portfolioId: string, mediaId: string): Promise<boolean> {
  const { data } = await admin.from("portfolio_media").select("portfolio_project_id").eq("id", mediaId).maybeSingle();
  return !!data && data.portfolio_project_id === portfolioId;
}

type Ctx = { params: Promise<{ id: string; mediaId: string }> };

/** Founder/owner moves an image up/down (first = cover) or changes its alt text. */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const ids = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const denied = await requireFounderForPortfolio(request, supabase, admin, user.id, "update_media");
  if (denied) return denied;

  if (!portfolioMediaIdsSchema.safeParse(ids).success) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const parsed = updateMediaSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "send either a direction (up/down) or alt text (1-160 characters)" }, { status: 400 });
  if (!(await mediaBelongsTo(admin, ids.id, ids.mediaId))) return NextResponse.json({ error: "image not found" }, { status: 404 });

  if ("direction" in parsed.data) {
    const { data: moved, error } = await admin.rpc("fn_move_portfolio_media", { p_actor: user.id, p_media_id: ids.mediaId, p_direction: parsed.data.direction });
    if (error) {
      const safe = toSafeApiError(new Error(error.message), RPC_ERRORS);
      return NextResponse.json({ error: safe.error }, { status: safe.status });
    }
    if (moved) {
      await writeAuditEvent({ actorId: user.id, action: "PORTFOLIO_MEDIA_MOVED", entityType: "portfolio_projects", entityId: ids.id, metadata: { media_id: ids.mediaId, direction: parsed.data.direction } });
      await refreshPublicPortfolio();
    }
    return NextResponse.json({ moved: moved === true });
  }

  const { error } = await admin.rpc("fn_set_portfolio_media_alt", { p_actor: user.id, p_media_id: ids.mediaId, p_alt: parsed.data.altText });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), RPC_ERRORS);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }
  await writeAuditEvent({ actorId: user.id, action: "PORTFOLIO_MEDIA_ALT_CHANGED", entityType: "portfolio_projects", entityId: ids.id, metadata: { media_id: ids.mediaId } });
  await refreshPublicPortfolio();
  return NextResponse.json({ status: "updated" });
}

/** Founder/owner removes an image: the row is deleted AND its file is scheduled for deletion in one transaction. */
export async function DELETE(request: NextRequest, { params }: Ctx) {
  const ids = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const denied = await requireFounderForPortfolio(request, supabase, admin, user.id, "remove_media");
  if (denied) return denied;

  if (!portfolioMediaIdsSchema.safeParse(ids).success) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  if (!(await mediaBelongsTo(admin, ids.id, ids.mediaId))) return NextResponse.json({ error: "image not found" }, { status: 404 });

  const { error } = await admin.rpc("fn_remove_portfolio_media", { p_actor: user.id, p_media_id: ids.mediaId });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), RPC_ERRORS);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }
  await writeAuditEvent({ actorId: user.id, action: "PORTFOLIO_MEDIA_REMOVED", entityType: "portfolio_projects", entityId: ids.id, metadata: { media_id: ids.mediaId } });
  await refreshPublicPortfolio();
  return NextResponse.json({ status: "removed" });
}
