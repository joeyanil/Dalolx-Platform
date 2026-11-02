import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface ConversationHeader {
  id: string;
  type: "project" | "direct";
  title: string;
  archivedAt: string | null;
  senders: { id: string; name: string }[];
  // Read receipts (founder decision, 2026-09-12): every member's read
  // cursor, not just the caller's. conversation_members_read (0013) already
  // permits this — any member of a shared conversation can see every row,
  // not just their own — so this is an app-layer addition, not a new grant.
  readStates: { userId: string; lastReadAt: string | null }[];
  // 'direct' only — whether the viewer's own conversation_members row has
  // left_at set (fn_leave_conversation). Doesn't gate read access (see
  // fn_is_conversation_member's own comment: "leave" is a personal
  // inbox-hide, not a membership drop), only which of Leave/Rejoin the
  // actions menu offers.
  viewerHasLeft: boolean;
  // 'direct' only. blocked_users_owner_read RLS (0024) deliberately only
  // ever lets a user see rows where THEY are the blocker — "who has blocked
  // whom" is sensitive even to the other party — so this can answer "have I
  // blocked them" but can never answer "have they blocked me": that stays
  // discoverable only the way a real block works, as a failed send.
  counterpartId: string | null;
  viewerHasBlockedCounterpart: boolean;
}

export async function getConversationHeader(supabase: SupabaseClient, conversationId: string, currentUserId: string): Promise<ConversationHeader | null> {
  const { data: conversation } = await supabase
    .from("conversations")
    .select("id, type, project_id, archived_at")
    .eq("id", conversationId)
    .maybeSingle();
  if (!conversation) return null;

  const { data: readRows } = await supabase
    .from("conversation_members")
    .select("user_id, last_read_at, left_at")
    .eq("conversation_id", conversationId);
  const readStates = (readRows ?? []).map((r) => ({ userId: r.user_id as string, lastReadAt: r.last_read_at as string | null }));
  const viewerHasLeft = Boolean((readRows ?? []).find((r) => r.user_id === currentUserId)?.left_at);

  if (conversation.type === "project") {
    const { data: project } = await supabase.from("projects").select("title, organization_id").eq("id", conversation.project_id).maybeSingle();
    const [{ data: teamMembers }, { data: orgMembers }] = await Promise.all([
      supabase.from("project_members").select("user_id").eq("project_id", conversation.project_id),
      supabase.from("organization_members").select("user_id").eq("organization_id", project?.organization_id ?? ""),
    ]);
    const userIds = [...new Set([...(teamMembers ?? []).map((m) => m.user_id), ...(orgMembers ?? []).map((m) => m.user_id)])];
    const { data: profiles } = userIds.length
      ? await supabase.from("profiles").select("id, full_name, display_name").in("id", userIds)
      : { data: [] as { id: string; full_name: string; display_name: string | null }[] };

    return {
      id: conversation.id,
      type: "project",
      title: project?.title ?? "Project",
      archivedAt: conversation.archived_at,
      senders: (profiles ?? []).map((p) => ({ id: p.id, name: p.display_name || p.full_name })),
      readStates,
      viewerHasLeft: false,
      counterpartId: null,
      viewerHasBlockedCounterpart: false,
    };
  }

  const memberIds = (readRows ?? []).map((m) => m.user_id as string);
  const { data: profiles } = memberIds.length
    ? await supabase.from("profiles").select("id, full_name, display_name").in("id", memberIds)
    : { data: [] as { id: string; full_name: string; display_name: string | null }[] };
  const counterpart = profiles?.find((p) => p.id !== currentUserId);

  const { data: blockRow } = counterpart
    ? await supabase.from("blocked_users").select("blocked_id").eq("blocker_id", currentUserId).eq("blocked_id", counterpart.id).maybeSingle()
    : { data: null };

  return {
    id: conversation.id,
    type: "direct",
    title: counterpart?.display_name || counterpart?.full_name || "Direct message",
    archivedAt: conversation.archived_at,
    senders: (profiles ?? []).map((p) => ({ id: p.id, name: p.display_name || p.full_name })),
    readStates,
    viewerHasLeft,
    counterpartId: counterpart?.id ?? null,
    viewerHasBlockedCounterpart: Boolean(blockRow),
  };
}
