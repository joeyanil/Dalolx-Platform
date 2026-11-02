import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { verifyObjectExists, readObjectHead } from "@/server/files/presign";
import { categoryRequiresMagicBytes, validateMagicBytes, MAGIC_BYTES_READ_LENGTH } from "@/domain/files/magic-bytes";
import { validateCompletedObject } from "@/domain/files/complete-validation";
import type { FileCategory } from "@/domain/files/categories";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

// 07_FILE_STORAGE_SPEC.md §1 step 4-6: independently verifies the object
// actually landed in R2 (HeadObject) and that its real size/content-type
// match what was declared before flipping lifecycle_state to 'active' —
// never trusts a client's "I uploaded it" claim alone. See
// src/domain/files/complete-validation.ts for why this now rejects (not
// just silently overwrites) an oversized or wrong-content-type object.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { data: file, error: fetchError } = await admin
    .from("files").select("storage_key, lifecycle_state, uploaded_by, category, mime_type").eq("id", id).maybeSingle();
  if (fetchError || !file) {
    return NextResponse.json({ error: "file not found" }, { status: 404 });
  }
  if (file.uploaded_by !== user.id) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (file.lifecycle_state !== "pending") {
    return NextResponse.json({ error: "file is not pending completion" }, { status: 409 });
  }

  const actual = await verifyObjectExists(file.storage_key);
  const validation = validateCompletedObject(file.category as FileCategory, file.mime_type ?? "", actual);
  if (!validation.ok) {
    // Deliberately does NOT flip lifecycle_state here — the row stays
    // 'pending' (same as the pre-existing !exists case always did), which
    // means it's never exposed via download-url (active-only) and gets
    // swept up by fn_reconcile_file_lifecycle's stale-pending cleanup after
    // 24h if the client never retries. No new 'rejected' state was added to
    // file_lifecycle_state for this — 'pending forever, then reaped' already
    // has the same externally-visible effect (never active, never granted).
    return NextResponse.json({ error: validation.error }, { status: validation.status });
  }

  // Signature check (portfolio_public only): the declared mime type is client
  // input, so the first bytes of the stored object must really be that image
  // type. On mismatch the row stays 'pending' (reaped after 24 h) like every
  // other failure here.
  if (categoryRequiresMagicBytes(file.category)) {
    const head = await readObjectHead(file.storage_key, MAGIC_BYTES_READ_LENGTH);
    const signature = validateMagicBytes(file.category, file.mime_type ?? "", head);
    if (!signature.ok) {
      return NextResponse.json({ error: signature.error }, { status: signature.status });
    }
  }

  const { error: updateError } = await admin
    .from("files")
    .update({
      lifecycle_state: "active",
      size_bytes: actual.sizeBytes,
      checksum: actual.checksum ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (updateError) {
    return NextResponse.json({ error: "could not finalize upload" }, { status: 500 });
  }

  await writeAuditEvent({ actorId: user.id, action: "FILE_UPLOAD_COMPLETED", entityType: "files", entityId: id });
  return NextResponse.json({ status: "active" });
}
