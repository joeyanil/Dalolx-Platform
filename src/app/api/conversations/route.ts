import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { listConversationSummaries } from "@/server/messaging/list-conversations";

// Plain authenticated read — RLS (conversations_read, via
// fn_is_conversation_member) is the entire filter. Aggregation logic lives
// in listConversationSummaries so the messages index *pages* (server
// components) can call the same function directly without an internal
// HTTP round-trip; this route exists for any non-page consumer.
export async function GET(request: Request) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const conversations = await listConversationSummaries(supabase, user.id, {
    includeLeft: url.searchParams.get("includeLeft") === "true",
    includeArchived: url.searchParams.get("includeArchived") === "true",
  });

  return NextResponse.json({ conversations });
}
