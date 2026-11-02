import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { toSafeApiError } from "@/lib/safe-api-error";
import { notifyNewMessage } from "@/server/notifications/domain-events";
import { grantMessageAttachmentAccess } from "@/server/messaging/grant-attachment-access";
import { sendMessageSchema, listMessagesQuerySchema } from "@/validation/messaging";
import type { MessageRecord } from "@/hooks/useConversation";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

// POST: send. Thin route — all the real logic (membership check, Invariant 15
// idempotent-retry, attachment ownership) lives in fn_send_message (migration
// 0023), same "stays thin" pattern as quotes/[id]/respond. Realtime broadcast
// happens automatically via the trg_broadcast_message_change DB trigger, not
// from here. Notification-event emission (Phase 7, 06 §9) is wired below via
// notifyNewMessage — kept as a single call here rather than duplicated at
// every message-sending surface, matching how every other Phase 7 retrofit
// in this codebase is one call at the end of the mutation route.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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
  const parsed = sendMessageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  // Rate limiting: enforced in the DATABASE, not here. fn_send_message calls fn_check_message_rate_limit
  // (migration 0024), which reads system_settings `rate_limit.messages_per_minute`; an over-limit send
  // raises 'rate limit exceeded', mapped to a 429 below. (This comment used to say no limiter existed —
  // stale since the messaging phase; corrected in Phase 10. Covered by supabase/tests/12.)

  const admin = createAdminClient();
  // src/types/database.ts is a placeholder (no live Supabase project linked
  // yet to `supabase gen types` against — see that file's own header), so
  // every .rpc() call's Returns type is `unknown` until that's regenerated.
  // fn_send_message returns a single messages row; casting to the same
  // MessageRecord shape the client-side hook already uses keeps exactly one
  // definition of "what a message looks like" rather than a second,
  // possibly-drifting one.
  const { data: rpcData, error } = await admin
    .rpc("fn_send_message", {
      p_conversation_id: id,
      p_actor_id: user.id,
      p_client_message_id: parsed.data.clientMessageId,
      p_body: parsed.data.body,
      p_attachment_file_ids: parsed.data.attachmentFileIds,
      p_parent_message_id: parsed.data.parentMessageId ?? null,
    })
    .single();
  const message = rpcData as MessageRecord | null;

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /is not a member/i, status: 403, message: "you do not have access to this conversation" },
      { test: /needs a body or at least one attachment/i, status: 400, message: "a message needs a body or at least one attachment" },
      { test: /not an active message_attachment/i, status: 400, message: "one or more attachments are invalid" },
      { test: /one of you has blocked the other/i, status: 403, message: "unable to send this message" },
      { test: /rate limit exceeded/i, status: 429, message: "you're sending messages too quickly — please slow down" },
      { test: /exceeds the maximum length/i, status: 400, message: "message is too long" },
      { test: /has been archived and no longer accepts/i, status: 400, message: "this conversation has been archived" },
      { test: /parent message.*does not exist/i, status: 400, message: "the message you're replying to no longer exists" },
      { test: /must stay within its parent message/i, status: 400, message: "you can only reply to a message in the same conversation" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }
  if (!message) {
    // Shouldn't happen — fn_send_message always returns exactly one row
    // when `error` is null — but .single()'s type is `T | null`, and a
    // silent null here would otherwise surface as a confusing crash below.
    return NextResponse.json({ error: "message could not be sent" }, { status: 500 });
  }

  // 03_API_CONTRACTS.md: "409 treated as success (idempotent)... not an
  // error to the caller" — fn_send_message already resolves a retried
  // client_message_id to the original row, so every successful call here is
  // 200/201 uniformly; the caller can't distinguish a fresh send from a
  // resolved retry, by design.
  // Known limitation, not fixed here: fn_send_message resolves a retried
  // client_message_id to the original row and returns success uniformly, so
  // this route can't currently distinguish "fresh send" from "resolved
  // retry" — a genuine retry would double-notify. Left as-is because
  // useConversation.ts's sendMessage generates a fresh clientMessageId on
  // every call today, so no current caller actually retries with a reused
  // id; worth a real fix (e.g. fn_send_message returning an inserted/
  // resolved flag) if retry-with-same-id logic is ever added.
  // Same "team-uploads-something-for-a-client" gap grant-access.ts warns
  // about — files_read RLS has no rule keyed off conversation membership,
  // so a client can never open an attachment a team member just sent
  // without this. Best-effort: a missing grant means the attachment is
  // temporarily unopenable, not that the message itself failed to send.
  if (parsed.data.attachmentFileIds.length > 0) {
    await grantMessageAttachmentAccess(admin, id, parsed.data.attachmentFileIds, user.id);
  }

  await notifyNewMessage(admin, id, user.id, message.body);
  return NextResponse.json({ message }, { status: 201 });
}

// GET: cursor-paginated history, oldest-to-newest for display. RLS
// (messages_read, via fn_is_conversation_member) is the entire authorization
// mechanism here — no separate route-level membership check needed, and no
// admin client: this is a plain authenticated read.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const query = listMessagesQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams)
  );
  if (!query.success) {
    return NextResponse.json({ error: "invalid query" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // message_attachments -> files nested embed (PostgREST follows the FK
  // added in migration 0008): still RLS-filtered per-row through the plain
  // user-scoped client, same as everything else here — a recipient who
  // genuinely can't read a given `files` row (grant missing/not-yet-run)
  // just gets that nested object back as null, never an error or a leak.
  let dbQuery = supabase
    .from("messages")
    .select(
      "id, conversation_id, sender_id, body, created_at, edited_at, hidden_at, parent_message_id, message_attachments(id, file_id, files(mime_type, size_bytes)), message_reactions(user_id, emoji)"
    )
    .eq("conversation_id", id)
    // Invariant 16 (Phase 10, F-16): the server-assigned created_at is authoritative, with `id` as a
    // total-order tiebreaker so two messages sharing a timestamp always come back in the same order.
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(query.data.limit);

  if (query.data.before) {
    // INCLUSIVE (<=), not strict (<): with a strict cursor, a page boundary that falls between two messages
    // sharing a timestamp permanently skips the older one. The boundary row is simply fetched again and the
    // client de-duplicates by id (mergeById), so nothing is lost and nothing shows twice.
    dbQuery = dbQuery.lte("created_at", query.data.before);
  }

  const { data, error } = await dbQuery;
  if (error) {
    const safe = toSafeApiError(new Error(error.message));
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  // "Message deleted" placeholder (founder decision, 2026-09-10) applied
  // server-side, not left to the client — a hidden message's real body is
  // never sent down at all once hidden, for anyone but the moderation
  // tooling that reads message_reports/security_events directly.
  const withPlaceholders = data.map((m) => (m.hidden_at ? { ...m, body: "Message deleted" } : m));

  // RLS returns an empty array (not an error) for a conversation the user
  // can't access — a truly nonexistent id and a forbidden one look the same
  // to the client here, deliberately (no user enumeration of conversation
  // ids they don't belong to).
  const messages = [...withPlaceholders].reverse();
  const oldestFetched = data.length > 0 ? data[data.length - 1] : undefined;
  const nextCursor = data.length === query.data.limit ? (oldestFetched?.created_at ?? null) : null;

  return NextResponse.json({ messages, nextCursor });
}
