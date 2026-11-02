import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { editMessageSchema } from "@/validation/messaging";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = editMessageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_edit_message", {
    p_message_id: id,
    p_actor_id: user.id,
    p_new_body: parsed.data.body,
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /not found/i, status: 404, message: "message not found" },
      { test: /only the original sender/i, status: 403, message: "you can only edit your own messages" },
      { test: /hidden and can no longer be edited/i, status: 422, message: "this message has been removed and can no longer be edited" },
      { test: /cannot be empty/i, status: 400, message: "message body cannot be empty" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  return NextResponse.json({ status: "edited" });
}

// DELETE: sender hides their own message (fn_hide_own_message, unlogged —
// ordinary product usage) or a team member moderates someone else's
// (fn_moderate_hide_message, logged — 03_API_CONTRACTS.md's "audit event
// for admin deletion" row). Which path runs is decided by reading the
// message's sender_id first, through RLS (messages_read) — a 404 here means
// either the message doesn't exist or this user can't see it, indistinguishably.
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: existing } = await supabase
    .from("messages")
    .select("sender_id")
    .eq("id", id)
    .maybeSingle();
  if (!existing) {
    return NextResponse.json({ error: "message not found" }, { status: 404 });
  }

  const admin = createAdminClient();
  const isOwnMessage = existing.sender_id === user.id;
  const { error } = await admin.rpc(
    isOwnMessage ? "fn_hide_own_message" : "fn_moderate_hide_message",
    { p_message_id: id, p_actor_id: user.id }
  );

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /not found/i, status: 404, message: "message not found" },
      { test: /only a team participant.*or an authorized moderator/i, status: 403, message: "you don't have permission to remove this message" },
      { test: /only the original sender/i, status: 403, message: "you can only remove your own messages" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  if (!isOwnMessage) {
    await writeAuditEvent({
      actorId: user.id,
      action: "MESSAGE_MODERATED_HIDE",
      entityType: "messages",
      entityId: id,
    });
  }

  return NextResponse.json({ status: "hidden" });
}

// GET: fetch a single message by id — used to resolve a reply's quoted
// parent preview (messages.parent_message_id, migration 0026) when that
// parent isn't already present in the requesting client's currently-loaded
// window (e.g. paginated out of view, or a fresh page load that only
// fetched the most recent page). Thin route, same posture as the
// conversation-scoped GET in ../../conversations/[id]/messages/route.ts:
// messages_read RLS is the entire authorization mechanism, no admin
// client, no separate membership check.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("messages")
    .select("id, sender_id, body, hidden_at")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    const safe = toSafeApiError(new Error(error.message));
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }
  // RLS returns no row (not an error) for a message this user can't see —
  // a nonexistent id and a forbidden one look identical here, deliberately,
  // same posture as the conversation-scoped GET.
  if (!data) {
    return NextResponse.json({ error: "message not found" }, { status: 404 });
  }

  // Same "message deleted" placeholder swap as the list route — a hidden
  // message's real body is never sent down once hidden, regardless of
  // which endpoint is asking.
  const message = data.hidden_at ? { ...data, body: "Message deleted" } : data;
  return NextResponse.json({ message });
}
