import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { toSafeApiError } from "@/lib/safe-api-error";
import { toggleReactionSchema } from "@/validation/messaging";
import { z } from "zod";
import { FEATURES } from "@/lib/features";

const paramsSchema = z.object({ id: z.string().uuid() });

// POST toggles: reacting again with the same emoji removes it. Thin route —
// membership/participant check and the add-or-remove logic both live in
// fn_toggle_reaction (0026), same "stays thin" pattern as every other
// messaging mutation route. Realtime broadcast happens automatically via
// trg_broadcast_reaction_change on the existing conversation:<id> channel.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // Launch switch (src/lib/features.ts): reactions are off for launch. Checked FIRST — before auth, parsing or any database
  // work — so a disabled feature has no behaviour at all, and the answer cannot be used to probe who is logged in.
  if (!FEATURES.messageReactions) return NextResponse.json({ error: "not found" }, { status: 404 });

  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!user.email_confirmed_at) {
    return NextResponse.json({ error: "email verification required" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = toggleReactionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: added, error } = await admin.rpc("fn_toggle_reaction", {
    p_message_id: id,
    p_actor_id: user.id,
    p_emoji: parsed.data.emoji,
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /message.*not found/i, status: 404, message: "message not found" },
      { test: /is not a member/i, status: 403, message: "you do not have access to this conversation" },
      { test: /invalid emoji/i, status: 400, message: "invalid emoji" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  return NextResponse.json({ added }, { status: 200 });
}
