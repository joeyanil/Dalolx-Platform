import type { FileCategory } from "./categories";

// 07_FILE_STORAGE_SPEC.md §1 step 2 names "category allowed for this actor"
// as one of the checks the Worker must run before ever issuing a presigned
// URL. Before this Phase 5 session, POST /api/files/upload-url ran none of
// it — any authenticated, email-verified user could request an upload URL
// for any category, including ones with no legitimate client-initiated path
// at all. This is the policy table that check is built from; kept pure and
// separate from src/app/api/files/upload-url/route.ts's Supabase/RPC calls
// so the actual decision table can be unit-tested without a database.
//
// - "blocked": never issuable through this endpoint, for anyone, regardless
//   of role. contract_legal documents are exclusively server-generated
//   (src/app/api/contracts/[id]/generate/route.ts, which writes to R2
//   directly via putObjectDirect — it never calls this endpoint at all).
// - "team": requires fn_is_team() (any team role). milestone_deliverable/
//   final_deliverable: a client must not be able to fabricate a deliverable
//   for their own project. This is deliberately the broad team check, not
//   a narrower permission — the actual authority to *link* an uploaded file
//   to a real milestone is enforced again, more narrowly (manage_milestones),
//   by the consuming route (src/app/api/milestones/[id]/deliver/route.ts);
//   this is only the first-layer "is this actor even allowed to hold a file
//   in this category" gate.
// - "permission": requires fn_has_permission(key). portfolio_public: Invariant
//   8 (00_SYSTEM_INVARIANTS.md) names this specific transition as requiring
//   "founder permission", not just any team member — manage_content is the
//   seeded permission whose own description is "Edit portfolio, testimonials,
//   services, site content" (migration 0014), which is exactly this.
// - "founder": requires fn_is_founder_or_owner(). portfolio_public moved here
//   from "permission"/manage_content (Phase 13, owner decision): the admin role
//   also holds manage_content, but only founders/owner may publish case-study
//   media, matching the founder-only RLS on portfolio_projects.
// - "open": any authenticated, email-verified user (the route's existing
//   auth gate, unchanged) — payment_evidence and message_attachment, both of
//   which are legitimately client-initiated and re-validated again by their
//   own consuming route (fn_send_message; the payments insert's own RLS)
//   before the file is ever actually used for anything.
export type CategoryUploadRule =
  | { kind: "blocked" }
  | { kind: "team" }
  | { kind: "permission"; key: string }
  | { kind: "founder" }
  | { kind: "open" };

export function categoryUploadRule(category: FileCategory): CategoryUploadRule {
  switch (category) {
    case "contract_legal":
      return { kind: "blocked" };
    case "portfolio_public":
      return { kind: "founder" };
    case "milestone_deliverable":
    case "final_deliverable":
      return { kind: "team" };
    case "payment_evidence":
    case "message_attachment":
      return { kind: "open" };
  }
}
