import { createAdminClient } from "@/server/supabase/admin-client";
import { getPendingLegalAcceptances } from "@/server/legal/legal-acceptance";
import { LegalAcceptanceModal } from "@/components/legal/LegalAcceptanceModal";

/**
 * Rendered by the client, team and owner layouts. Shows the blocking acceptance prompt when the signed-in user has a
 * published legal document they have not accepted at a version that still applies (Master Spec §15.2). Renders nothing
 * in the normal case, and nothing while the documents are unpublished placeholders. This is the clickwrap UX layer and the
 * safety net for accounts created by invitation or before a document was published; the record itself is written
 * server-side by /api/legal/accept.
 */
export async function LegalGate({ userId }: { userId: string }) {
  const pending = await getPendingLegalAcceptances(createAdminClient(), userId);
  if (pending.length === 0) return null;
  return <LegalAcceptanceModal docs={pending} />;
}
