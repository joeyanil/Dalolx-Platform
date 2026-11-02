import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ConversationSummary } from "@/components/messaging/ConversationList";

// Deliberately an MVP-simple N-per-conversation query shape (one lastMessage
// + one unread-count lookup per conversation via Promise.all) rather than a
// single clever aggregate query — fine at the conversation-per-user counts
// this product has at MVP scale; worth revisiting as a view/RPC if that
// stops being true.
export async function listConversationSummaries(
  supabase: SupabaseClient,
  userId: string,
  options: { includeLeft?: boolean; includeArchived?: boolean } = {}
): Promise<ConversationSummary[]> {
  let conversationsQuery = supabase
    .from("conversations")
    .select("id, type, project_id, created_at, archived_at")
    .order("created_at", { ascending: false });
  if (!options.includeArchived) conversationsQuery = conversationsQuery.is("archived_at", null);

  const { data: allConversations, error: conversationsError } = await conversationsQuery;
  // A failed fetch must surface as an error (route error.tsx retry), not be
  // mistaken for "no conversations yet".
  if (conversationsError) throw new Error("Could not load conversations.");
  if (!allConversations || allConversations.length === 0) return [];

  const ids = allConversations.map((c) => c.id);
  const projectIds = allConversations.filter((c) => c.type === "project").map((c) => c.project_id!);
  const directIds = allConversations.filter((c) => c.type === "direct").map((c) => c.id);

  const [projectsRes, membersRes, readStateRes] = await Promise.all([
    projectIds.length
      ? supabase.from("projects").select("id, title, organization_id").in("id", projectIds)
      : Promise.resolve({ data: [] as { id: string; title: string; organization_id: string }[] }),
    directIds.length
      ? supabase.from("conversation_members").select("conversation_id, user_id").in("conversation_id", directIds).neq("user_id", userId)
      : Promise.resolve({ data: [] as { conversation_id: string; user_id: string }[] }),
    supabase.from("conversation_members").select("conversation_id, last_read_at, left_at").in("conversation_id", ids).eq("user_id", userId),
  ]);

  const leftByConversation = new Map((readStateRes.data ?? []).map((r) => [r.conversation_id, r.left_at as string | null]));
  const conversations = options.includeLeft ? allConversations : allConversations.filter((c) => !leftByConversation.get(c.id));
  if (conversations.length === 0) return [];

  const projectsById = new Map((projectsRes.data ?? []).map((p) => [p.id, p]));
  const orgIds = [...new Set((projectsRes.data ?? []).map((p) => p.organization_id))];
  const { data: orgs } = orgIds.length
    ? await supabase.from("organizations").select("id, name").in("id", orgIds)
    : { data: [] as { id: string; name: string }[] };
  const orgsById = new Map((orgs ?? []).map((o) => [o.id, o]));

  const counterpartByConversation = new Map((membersRes.data ?? []).map((m) => [m.conversation_id, m.user_id]));
  const counterpartIds = [...new Set([...counterpartByConversation.values()])];
  const { data: counterpartProfiles } = counterpartIds.length
    ? await supabase.from("profiles").select("id, full_name, display_name, avatar_url").in("id", counterpartIds)
    : { data: [] as { id: string; full_name: string; display_name: string | null; avatar_url: string | null }[] };
  const profilesById = new Map((counterpartProfiles ?? []).map((p) => [p.id, p]));

  const lastReadByConversation = new Map((readStateRes.data ?? []).map((r) => [r.conversation_id, r.last_read_at as string | null]));

  return Promise.all(
    conversations.map(async (c) => {
      const { data: lastMessage } = await supabase
        .from("messages")
        .select("body, created_at, sender_id, hidden_at")
        .eq("conversation_id", c.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const lastReadAt = lastReadByConversation.get(c.id) ?? null;
      let unreadQuery = supabase.from("messages").select("id", { count: "exact", head: true }).eq("conversation_id", c.id).neq("sender_id", userId);
      if (lastReadAt) unreadQuery = unreadQuery.gt("created_at", lastReadAt);
      const { count: unreadCount } = await unreadQuery;

      const project = c.project_id ? projectsById.get(c.project_id) : null;
      const org = project ? orgsById.get(project.organization_id) : null;
      const counterpartId = counterpartByConversation.get(c.id);
      const counterpart = counterpartId ? profilesById.get(counterpartId) : null;

      return {
        id: c.id,
        type: c.type as "project" | "direct",
        title: c.type === "project" ? project?.title ?? "Project" : counterpart?.display_name || counterpart?.full_name || "Direct message",
        subtitle: c.type === "project" ? org?.name ?? null : null,
        lastMessage: lastMessage
          ? { body: lastMessage.hidden_at ? "Message deleted" : lastMessage.body, createdAt: lastMessage.created_at, senderId: lastMessage.sender_id }
          : null,
        unreadCount: unreadCount ?? 0,
        archivedAt: c.archived_at,
        leftAt: leftByConversation.get(c.id) ?? null,
      };
    })
  );
}
