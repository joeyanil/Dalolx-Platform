import type { NextRequest } from "next/server";
import { handleOwnershipTransferRequest } from "@/server/auth/owner";

// 04_AUTH_SECURITY_SPEC.md §6 names ownership transfer explicitly as a
// step-up-gated action, same tier as refund issuance. This path pre-dates
// the canonical POST /api/system-owners/transfer (03_API_CONTRACTS.md §12)
// being cross-checked against this route — rather than break whatever
// already calls this URL, it now delegates to the same shared handler the
// canonical route uses, so the two cannot drift. A future session can point
// callers at the canonical path and retire this alias.
export async function POST(request: NextRequest) {
  return handleOwnershipTransferRequest(request);
}
