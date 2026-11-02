import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

// 03_API_CONTRACTS.md §8: DELETE /api/files/:id — auth "owner, founder, or
// admin" only. Deliberately narrower than files_update RLS's
// `fn_is_team() or uploaded_by = auth.uid()` (migration 0013), which also
// has to cover the uploader completing their own upload and any team
// member editing metadata — deletion specifically is gated by the new
// manage_files permission (migration 0035) plus fn_is_owner(), the same
// "narrower than RLS, enforced at the route layer" pattern every other
// privileged mutation in this app uses (fn_has_permission, not a raw
// fn_is_team() check).
//
// This route only flips lifecycle_state to 'scheduled_for_deletion' — it
// does not itself touch R2. Actual object removal is asynchronous (the R2
// lifecycle rule, backstopped by the reconciliation job's re-trigger; see
// src/server/jobs/orphan-reconciliation.ts) per 07_FILE_STORAGE_SPEC.md §6:
// "not instantaneous... the application must never assume the object is
// already gone the moment the API responds."
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const [{ data: isOwner }, { data: canManageFiles }] = await Promise.all([
    supabase.rpc("fn_is_owner"),
    supabase.rpc("fn_has_permission", { p_key: "manage_files" }),
  ]);
  if (!isOwner && !canManageFiles) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data: file, error: fetchError } = await admin
    .from("files").select("id, lifecycle_state").eq("id", id).maybeSingle();
  if (fetchError || !file) {
    return NextResponse.json({ error: "file not found" }, { status: 404 });
  }

  // Idempotent: a repeat delete of an already-deleted (or already-scheduled)
  // file is a safe no-op, matching this codebase's established idempotency
  // posture elsewhere (quote accept, payment verify) rather than a 409.
  if (file.lifecycle_state === "deleted" || file.lifecycle_state === "scheduled_for_deletion") {
    return NextResponse.json({ status: file.lifecycle_state });
  }

  const { error: updateError } = await admin
    .from("files")
    .update({ lifecycle_state: "scheduled_for_deletion", updated_at: new Date().toISOString() })
    .eq("id", id);
  if (updateError) {
    return NextResponse.json({ error: "could not delete file" }, { status: 500 });
  }

  await writeAuditEvent({ actorId: user.id, action: "FILE_DELETE_REQUESTED", entityType: "files", entityId: id });
  return NextResponse.json({ status: "scheduled_for_deletion" });
}
