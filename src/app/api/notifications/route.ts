import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { z } from "zod";

const querySchema = z.object({
  unreadOnly: z.coerce.boolean().default(false),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

// GET only — notification_events/notifications are system-write-only
// (0009's own comment, enforced by fn_emit_notification_event being the
// sole insert path and its EXECUTE grant being revoked from anon/
// authenticated, 0027). Reads are scoped entirely by notifications_self RLS
// (0013) — this route never needs to check ownership itself.
export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ error: "invalid query" }, { status: 400 });

  let query = supabase
    .from("notifications")
    .select("id, title, body, link, read_at, created_at, notification_event_id")
    .order("created_at", { ascending: false })
    .limit(parsed.data.limit);
  if (parsed.data.unreadOnly) query = query.is("read_at", null);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "unable to load notifications" }, { status: 500 });

  const { count: unreadCount } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);

  return NextResponse.json({ notifications: data ?? [], unreadCount: unreadCount ?? 0 });
}
