import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { toSafeApiError } from "@/lib/safe-api-error";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

// "Only the assigned Project Team Member may archive a conversation" —
// re-derived per-conversation inside fn_archive_conversation via
// fn_is_project_team_counterpart (0025; replaces 0024's fn_is_team()-based
// "Developer" mapping — see 0025's own header comment). The function itself
// enforces this; the route doesn't duplicate the check.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_archive_conversation", {
    p_conversation_id: id,
    p_actor_id: user.id,
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only the Project Team Member/i, status: 403, message: "only a team member can archive a conversation" },
      { test: /only direct conversations can be archived/i, status: 400, message: "only direct conversations can be archived" },
      { test: /not found or already archived/i, status: 404, message: "conversation not found or already archived" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  return NextResponse.json({ status: "archived" });
}
