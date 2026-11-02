import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyQuoteSent } from "@/server/notifications/domain-events";
import { toSafeApiError } from "@/lib/safe-api-error";
import { z } from "zod";

// NOTE: [id] here is the quote_version id, not the quote container id —
// sending is a per-version action (matches fn_send_quote's own signature).
const paramsSchema = z.object({ id: z.string().uuid() });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: canManage } = await supabase.rpc("fn_has_permission", { p_key: "manage_quotes_contracts" });
  if (!canManage) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_send_quote", { p_quote_version_id: id, p_actor_id: user.id });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /not found/i, status: 404, message: "quote version not found" },
      { test: /cannot send/i, status: 422, message: "project is not in a state where a quote can be sent" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "QUOTE_SENT", entityType: "quote_versions", entityId: id });
  await notifyQuoteSent(admin, id);
  return NextResponse.json({ status: "sent" });
}
