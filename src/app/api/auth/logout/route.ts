import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";

// 03_API_CONTRACTS.md §1: server-side session invalidation, not just a
// client token drop — signOut() called against the server client revokes
// the refresh token server-side, per Supabase's documented behavior.
export async function POST() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "no session" }, { status: 401 });

  const { error } = await supabase.auth.signOut();
  if (error) return NextResponse.json({ error: "logout failed" }, { status: 500 });

  const admin = createAdminClient();
  await admin.from("security_events").insert({ user_id: user.id, event_type: "logout" });

  return NextResponse.json({ status: "ok" });
}
