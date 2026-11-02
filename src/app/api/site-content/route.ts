import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { toSafeApiError } from "@/lib/safe-api-error";
import { LEGAL_DOCS } from "@/lib/public-content";

const bodySchema = z.object({
  key: z.string().min(1).max(100).regex(/^[a-z0-9_]+$/, "lowercase letters, numbers, and underscores only"),
  content: z.string().min(1).max(200_000),
  publish: z.boolean().default(false),
  // Legal documents only (Master Spec §15.2): a MATERIAL change asks everyone who already accepted to accept again.
  material: z.boolean().default(false),
});

// Master Spec §8.3: Content management's "Edit" action on `site_content`.
// site_content_write RLS (0013, fn_is_founder_or_owner()) is the real
// authorization boundary — this route's own check is UX only (a clearer
// 403 message than a silently-empty insert would give), per Invariant 0.
export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid content" }, { status: 400 });
  const { key, content, publish, material } = parsed.data;

  const { data: existing } = await supabase.from("site_content").select("version").eq("key", key).order("version", { ascending: false }).limit(1).maybeSingle();
  const nextVersion = (existing?.version ?? 0) + 1;

  const { data: inserted, error } = await supabase
    .from("site_content")
    .insert({ key, version: nextVersion, content, published_at: publish ? new Date().toISOString() : null, material_change: material && LEGAL_DOCS.some((d) => d.key === key) })
    .select("key, version, published_at")
    .single();

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [{ test: /row-level security|permission denied/i, status: 403, message: "you don't have permission to edit site content" }]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  return NextResponse.json({ content: inserted });
}
