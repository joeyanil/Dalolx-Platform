// Pure policy: which MIME types and max sizes are allowed per file_category
// (07_FILE_STORAGE_SPEC.md). Checked server-side before a presigned upload
// URL is ever issued — the client's declared contentType is untrusted input
// (DALOLX_SECURITY_HTTP_HARDENING_ARCHITECTURE.md §5/§6), and this is only
// the first check: `complete` independently verifies the real object
// afterward (server/files/presign.ts).

export type FileCategory =
  | "contract_legal" | "payment_evidence" | "milestone_deliverable"
  | "final_deliverable" | "message_attachment" | "portfolio_public";

const ALLOWED_MIME_TYPES: Record<FileCategory, string[]> = {
  contract_legal: ["application/pdf"],
  payment_evidence: ["image/png", "image/jpeg", "image/webp", "application/pdf"],
  milestone_deliverable: ["application/pdf", "application/zip", "image/png", "image/jpeg"],
  final_deliverable: ["application/pdf", "application/zip"],
  message_attachment: ["image/png", "image/jpeg", "image/webp", "application/pdf"],
  portfolio_public: ["image/png", "image/jpeg", "image/webp"],
};

const MAX_SIZE_BYTES: Record<FileCategory, number> = {
  contract_legal: 10 * 1024 * 1024,
  payment_evidence: 10 * 1024 * 1024,
  milestone_deliverable: 200 * 1024 * 1024,
  final_deliverable: 500 * 1024 * 1024,
  message_attachment: 25 * 1024 * 1024,
  portfolio_public: 5 * 1024 * 1024,
};
// [NEEDS DECISION]: these ceilings are this codebase's own reasonable
// defaults, not values given anywhere in 07_FILE_STORAGE_SPEC.md — flagged,
// not silently presented as spec.

export function isMimeTypeAllowed(category: FileCategory, mimeType: string): boolean {
  return ALLOWED_MIME_TYPES[category]?.includes(mimeType) ?? false;
}

export function maxSizeForCategory(category: FileCategory): number {
  return MAX_SIZE_BYTES[category];
}
