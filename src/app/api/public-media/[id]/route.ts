import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/server/supabase/admin-client";
import { getObjectStream } from "@/server/files/presign";
import { isMimeTypeAllowed } from "@/domain/files/categories";

const idSchema = z.string().uuid();

// One 404 for everything that is not a servable public image — malformed id, unknown id, private case study, file not active,
// unreadable object — so the response can never be used to probe which images or case studies exist.
function notFound() {
  return NextResponse.json({ error: "not found" }, { status: 404 });
}

type Joined<T> = T | T[] | null;
const one = <T,>(v: Joined<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

/**
 * Same-origin, read-only image route for case studies (D-2.1). The R2 bucket stays private: this looks the media row up with the
 * service role, serves it ONLY when its case study is public, and streams the bytes. Content-Type comes from the stored `files`
 * row, never from the request or R2; the storage key is never exposed. The CSP's `img-src 'self'` already covers this origin.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) return notFound();

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("portfolio_media")
    .select("id, project:portfolio_projects(visibility), file:files(storage_key, mime_type, lifecycle_state, category)")
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return notFound();

  const project = one(data.project as Joined<{ visibility: string }>);
  const file = one(data.file as Joined<{ storage_key: string; mime_type: string | null; lifecycle_state: string; category: string }>);
  if (!project || project.visibility !== "public") return notFound();
  if (!file || file.lifecycle_state !== "active" || file.category !== "portfolio_public") return notFound();
  if (!file.mime_type || !isMimeTypeAllowed("portfolio_public", file.mime_type)) return notFound();

  const object = await getObjectStream(file.storage_key);
  if (!object) return notFound();

  const headers: Record<string, string> = {
    "Content-Type": file.mime_type,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
  };
  if (object.contentLength !== undefined) headers["Content-Length"] = String(object.contentLength);
  return new Response(object.body, { status: 200, headers });
}
