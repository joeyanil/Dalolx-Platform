import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { toSafeApiError } from "@/lib/safe-api-error";
import { searchMessagesQuerySchema } from "@/validation/messaging";

// GET: full text search over `messages.body_tsv` (0026). Deliberately uses
// the plain user-scoped client, never the admin client — messages_read RLS
// (fn_is_conversation_member) is the entire authorization mechanism here,
// exactly like the GET .../messages route, so a search query can never
// surface a message from a conversation the caller isn't in. Hidden
// messages are excluded explicitly: their real body remains in Postgres for
// the business record (06_MESSAGING_NOTIFICATION_SPEC.md §6) but the
// product already replaces it with "Message deleted" everywhere else, so
// surfacing it in search results would be inconsistent, not a new
// authorization decision.
export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = searchMessagesQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams)
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid query" }, { status: 400 });
  }

  let dbQuery = supabase
    .from("messages")
    .select("id, conversation_id, sender_id, body, created_at")
    .is("hidden_at", null)
    .textSearch("body_tsv", parsed.data.q, { type: "websearch", config: "english" })
    .order("created_at", { ascending: false })
    .limit(parsed.data.limit);

  if (parsed.data.conversationId) {
    dbQuery = dbQuery.eq("conversation_id", parsed.data.conversationId);
  }

  const { data, error } = await dbQuery;
  if (error) {
    const safe = toSafeApiError(new Error(error.message));
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  return NextResponse.json({ results: data ?? [] });
}
