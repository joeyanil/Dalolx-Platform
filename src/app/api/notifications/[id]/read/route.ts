import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // notifications_self_update (0013) already restricts this to the caller's
  // own row via `user_id = auth.uid()` — a raw update through the
  // user-scoped client is the correct, minimal mechanism here, not a
  // SECURITY DEFINER function (there's no cross-user logic to centralize).
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .is("read_at", null);

  if (error) return NextResponse.json({ error: "unable to mark notification read" }, { status: 500 });
  return NextResponse.json({ status: "read" });
}
