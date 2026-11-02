import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { toSafeApiError } from "@/lib/safe-api-error";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_leave_conversation", {
    p_conversation_id: id,
    p_actor_id: user.id,
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only direct conversations can be left/i, status: 400, message: "only direct conversations can be left" },
      { test: /not a member/i, status: 403, message: "you're not a member of this conversation" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  return NextResponse.json({ status: "left" });
}
