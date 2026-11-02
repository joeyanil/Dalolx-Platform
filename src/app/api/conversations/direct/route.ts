import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { toSafeApiError } from "@/lib/safe-api-error";
import { startDirectConversationSchema } from "@/validation/messaging";

// Eligibility (blueprint §13 finding #8 — see 06_MESSAGING_NOTIFICATION_SPEC.md
// §11 for the implemented-default writeup) and reuse-vs-duplicate dedupe both
// live inside fn_start_direct_conversation; this route stays thin.
export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!user.email_confirmed_at) {
    return NextResponse.json({ error: "email verification required" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = startDirectConversationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: conversationId, error } = await admin.rpc("fn_start_direct_conversation", {
    p_other_user_id: parsed.data.otherUserId,
    p_actor_id: user.id,
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /cannot start a direct conversation with yourself/i, status: 400, message: "cannot start a conversation with yourself" },
      { test: /one of you has blocked the other/i, status: 403, message: "unable to start this conversation" },
      { test: /DM eligibility requires/i, status: 403, message: "you don't have a project or team relationship with this person yet" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  return NextResponse.json({ conversationId }, { status: 201 });
}
