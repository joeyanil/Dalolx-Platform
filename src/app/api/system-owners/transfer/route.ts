import type { NextRequest } from "next/server";
import { handleOwnershipTransferRequest } from "@/server/auth/owner";

// 03_API_CONTRACTS.md §12: "the sole path to changing system_owners
// (Invariant 1) | critical-class audit event, notification to all
// founders." This directory previously existed as an empty stub — the real
// implementation lived only at the legacy POST /api/owner/transfer path.
// Both now delegate to the same shared handler (src/server/auth/owner.ts)
// so there is exactly one implementation to audit, not two that can drift.
//
// The "notification to all founders" side effect named above is now
// implemented (Phase 7) via notifyOwnershipTransferred, called from
// handleOwnershipTransferRequest after the critical-class audit event.
export async function POST(request: NextRequest) {
  return handleOwnershipTransferRequest(request);
}
