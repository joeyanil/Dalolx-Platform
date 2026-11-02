import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { requireFounderForPortfolio, refreshPublicPortfolio } from "@/server/portfolio/guard";
import { addMediaSchema, portfolioIdSchema } from "@/validation/portfolio";

/**
 * Founder/owner attaches an uploaded image to a case study. The file must already be uploaded and finalized through the
 * normal pipeline (upload-url → PUT → complete, which also checks the magic bytes). fn_add_portfolio_media enforces: category
 * portfolio_public, active, uploaded by a founder/owner, not already used, at most 8 per case study, alt text 1–160.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const denied = await requireFounderForPortfolio(request, supabase, admin, user.id, "add_media");
  if (denied) return denied;

  if (!portfolioIdSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const parsed = addMediaSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "choose an image and describe it (alt text, 1–160 characters)" }, { status: 400 });

  const { data: mediaId, error } = await admin.rpc("fn_add_portfolio_media", {
    p_actor: user.id, p_portfolio_id: id, p_file_id: parsed.data.fileId, p_alt: parsed.data.altText,
  });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only a founder|not uploaded by a founder/i, status: 403, message: "forbidden" },
      { test: /case study not found|file not found/i, status: 404, message: "not found" },
      { test: /not a portfolio image/i, status: 422, message: "that file is not a case-study image" },
      { test: /upload is not finished/i, status: 409, message: "the upload is not finished yet" },
      { test: /already used/i, status: 409, message: "that image is already used by a case study" },
      { test: /at most 8/i, status: 409, message: "a case study can have at most 8 images" },
      { test: /alt text/i, status: 400, message: "alt text must be 1–160 characters" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "PORTFOLIO_MEDIA_ADDED", entityType: "portfolio_projects", entityId: id, metadata: { media_id: mediaId, file_id: parsed.data.fileId } });
  await refreshPublicPortfolio();
  return NextResponse.json({ id: mediaId }, { status: 201 });
}
