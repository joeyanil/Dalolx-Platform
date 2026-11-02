import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createDownloadUrl } from "@/server/files/presign";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

// Invariant 8: authorization is entirely RLS-carried — the per-request
// (not admin) client is used deliberately here, so `files_read`'s policy
// (uploader, explicit file_access grant, or team) is what decides whether
// this SELECT returns a row at all. A presigned URL is only ever generated
// for a row this specific user was already allowed to see.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: file, error } = await supabase
    .from("files").select("storage_key, lifecycle_state").eq("id", id).maybeSingle();
  if (error || !file) {
    // RLS made the row invisible or it doesn't exist — identical response
    // either way, so existence of a private file is never leaked.
    return NextResponse.json({ error: "file not found" }, { status: 404 });
  }
  if (file.lifecycle_state !== "active") {
    return NextResponse.json({ error: "file not available" }, { status: 409 });
  }

  const downloadUrl = await createDownloadUrl(file.storage_key);
  return NextResponse.json({ downloadUrl });
}
