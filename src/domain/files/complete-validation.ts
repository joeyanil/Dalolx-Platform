import type { FileCategory } from "./categories";
import { maxSizeForCategory } from "./categories";

// 07_FILE_STORAGE_SPEC.md §1 step 6: "the Worker verifies the object
// actually exists in R2 and its size/content-type match what was declared —
// never trusts the client's claim alone." Before this Phase 5 session, the
// /complete route only checked existence; the actual size R2 reported was
// used to blindly overwrite files.size_bytes with no re-check against the
// category's policy limit, and content-type was never compared at all. This
// mattered concretely: createUploadUrl's presigned PUT does not sign a
// Content-Length, so nothing prevented a client from declaring a small size
// at upload-url time (passing that check) and then PUTting an arbitrarily
// larger object directly to R2.
export interface CompletedObjectCheck {
  exists: boolean;
  sizeBytes?: number;
  contentType?: string;
}

export type CompleteValidationResult =
  | { ok: true }
  | { ok: false; status: number; error: string };

export function validateCompletedObject(
  category: FileCategory,
  declaredMimeType: string,
  actual: CompletedObjectCheck,
): CompleteValidationResult {
  if (!actual.exists) {
    // 03_API_CONTRACTS.md §8 names this specific case's status explicitly:
    // "409 object not found in R2 (upload failed)". The pre-existing code
    // (before this Phase 5 session) used 422 here instead — not flagged
    // anywhere as a deliberate deviation, just unaligned with the contract,
    // so corrected to match rather than left as a silent drift. The size/
    // content-type mismatch cases below aren't given an explicit status by
    // that same table row, so those keep the more specific 413/422.
    return { ok: false, status: 409, error: "upload not found in storage — try again" };
  }
  if (actual.sizeBytes === undefined || actual.sizeBytes > maxSizeForCategory(category)) {
    return { ok: false, status: 413, error: "uploaded object exceeds the maximum size for this category" };
  }
  // Lenient only when R2 doesn't report a content-type at all (defense in
  // depth on top of the presigned PUT's own SigV4 ContentType binding, not
  // the primary control) — but a REPORTED mismatch is always rejected.
  if (actual.contentType !== undefined && actual.contentType !== declaredMimeType) {
    return { ok: false, status: 422, error: "uploaded object's content-type does not match what was declared" };
  }
  return { ok: true };
}
