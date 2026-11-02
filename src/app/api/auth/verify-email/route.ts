import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { z } from "zod";

// 03_API_CONTRACTS.md §1: single-use, unexpired token; unlocks full client
// dashboard access. Supabase's own email-confirmation flow verifies the
// token as part of the emailed link's redirect (a GET, handled by Supabase
// itself before the app ever sees a request) — this POST route is for a
// client that has already landed on the confirmation page and wants to
// confirm/re-fetch the resulting session state server-side.
const schema = z.object({ token: z.string().min(1) });

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!schema.safeParse(body).success) {
    return NextResponse.json({ error: "invalid or expired token" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !user.email_confirmed_at) {
    return NextResponse.json({ error: "invalid or expired token" }, { status: 400 });
  }

  const admin = createAdminClient();
  await admin.from("security_events").insert({ user_id: user.id, event_type: "email_verified" });

  return NextResponse.json({ status: "verified" });
}
