import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { z } from "zod";

const setPreferenceSchema = z.object({
  channel: z.enum(["in_app", "email"]),
  eventType: z.string().min(1).max(64),
  enabled: z.boolean(),
});

// GET: every explicit preference row the caller has ever set. Absence of a
// row for a given (channel, event_type) means enabled — the app layer
// (src/server/notifications/events.ts) and the frontend should both treat
// "not in this list" as on, not as "unknown"/off, matching the DB's own
// default and fn_emit_notification_event's own `not found` handling.
export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("notification_preferences")
    .select("channel, event_type, enabled");
  if (error) return NextResponse.json({ error: "unable to load preferences" }, { status: 500 });

  return NextResponse.json({ preferences: data ?? [] });
}

// PUT: upsert one (channel, event_type) preference for the caller.
// notification_preferences_self (0013, `for all`) is the entire
// authorization mechanism — a plain user-scoped upsert, no SECURITY
// DEFINER function needed, same reasoning as notifications/[id]/read.
export async function PUT(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = setPreferenceSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid input" }, { status: 400 });

  const { error } = await supabase
    .from("notification_preferences")
    .upsert(
      { user_id: user.id, channel: parsed.data.channel, event_type: parsed.data.eventType, enabled: parsed.data.enabled },
      { onConflict: "user_id,channel,event_type" }
    );
  if (error) return NextResponse.json({ error: "unable to update preference" }, { status: 500 });

  return NextResponse.json({ status: "updated" });
}
