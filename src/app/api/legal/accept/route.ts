import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { recordAccountAcceptances } from "@/server/legal/legal-acceptance";

const bodySchema = z.object({
  acceptances: z.array(z.object({ documentKey: z.string().min(1).max(100), version: z.number().int().positive() })).min(1).max(10),
});

/**
 * A signed-in user accepts the account-level legal documents they were shown (the dashboard gate: a newly published document,
 * or a material change). The client sends the EXACT versions it displayed; the database refuses any version that is not
 * published, so a user can never "accept" a draft, and an owner publishing a newer version mid-click cannot silently change
 * what was accepted. Only the caller's own acceptance can be recorded — the user id comes from the session, never the body.
 */
export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid input" }, { status: 400 });

  const admin = createAdminClient();
  const { recorded, rejected } = await recordAccountAcceptances(admin, user.id, parsed.data.acceptances, false);
  if (rejected.length > 0) {
    return NextResponse.json({ error: "one or more documents could not be accepted — please refresh and try again" }, { status: 422 });
  }
  if (recorded > 0) {
    await writeAuditEvent({
      actorId: user.id, action: "LEGAL_DOCUMENTS_ACCEPTED", entityType: "legal_acceptances",
      metadata: { documents: parsed.data.acceptances.map((a) => `${a.documentKey}@${a.version}`) },
    });
  }
  return NextResponse.json({ status: "accepted", recorded });
}
