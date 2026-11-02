"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser-client";

export interface MessageRecord {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  hidden_at: string | null;
  parent_message_id?: string | null;
  message_attachments?: { id: string; file_id: string; files?: { mime_type: string | null; size_bytes: number | null } | null }[];
  message_reactions?: { user_id: string; emoji: string }[];
  pending?: boolean;
}

export interface ReadState {
  userId: string;
  lastReadAt: string | null;
}

// Lightweight shape returned by GET /api/messages/[id] — a subset of
// MessageRecord, used only to render a reply's quoted parent preview.
// Deliberately not the full MessageRecord (no attachments/reactions join —
// see that route's comment for why a generic fallback label is enough for
// a quote preview).
export interface ParentMessagePreview {
  id: string;
  sender_id: string;
  body: string;
  hidden_at: string | null;
}

// Invariant 16: display order is the SERVER's created_at, never the order realtime events happened to
// arrive in. `id` is the tiebreaker for equal timestamps (otherwise the stable sort would fall back to
// arrival order — exactly the thing the invariant forbids).
export function compareMessages(a: { created_at: string; id: string }, b: { created_at: string; id: string }): number {
  const byTime = a.created_at.localeCompare(b.created_at);
  return byTime !== 0 ? byTime : a.id.localeCompare(b.id);
}

export function mergeById(prev: MessageRecord[], incoming: MessageRecord[]): MessageRecord[] {
  // Pending (optimistic, not-yet-confirmed) entries are carried through
  // untouched — incoming server data can never contain them (their real row
  // doesn't have the "pending-<uuid>" id yet from this client's point of
  // view), so unconditionally dropping them here caused a real bug: a
  // concurrent gap-fill (the 20s interval, or a broadcast event for a
  // different message) firing while a send was still in flight made the
  // just-sent bubble visibly vanish until sendMessage()'s own promise
  // resolved. Only sendMessage() itself ever removes a pending entry.
  const pending = prev.filter((m) => m.pending);
  const byId = new Map(prev.filter((m) => !m.pending).map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values(), ...pending].sort(compareMessages);
}

/**
 * 06_MESSAGING_NOTIFICATION_SPEC.md §1-3: Postgres is the source of truth,
 * Realtime is a convenience notification to refetch sooner — never trusted
 * as the only delivery path. Gap-fill runs on every (re)subscribe AND on a
 * slow interval regardless of socket state, so a missed/misparsed broadcast
 * event can never silently leave a conversation stale.
 */
export function useConversation(conversationId: string, currentUserId: string) {
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [readStates, setReadStates] = useState<ReadState[]>([]);
  const [parentCache, setParentCache] = useState<Record<string, ParentMessagePreview | null>>({});
  const supabaseRef = useRef(createSupabaseBrowserClient());
  const lastKnownRef = useRef<string | null>(null);
  const fetchingParentsRef = useRef<Set<string>>(new Set());

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/conversations/${conversationId}/messages?limit=50`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "couldn't load this conversation");
      setMessages(data.messages);
      setHasMore(Boolean(data.nextCursor));
      lastKnownRef.current = data.messages.at(-1)?.created_at ?? null;
    } catch (e) {
      setError(e instanceof Error ? e.message : "couldn't load this conversation");
    } finally {
      setLoading(false);
    }
  }, [conversationId]);

  // Read receipts (founder decision, 2026-09-12). conversation_members_read
  // RLS (0013) already lets any member of a shared conversation see every
  // member's row, not just their own — get-conversation-header.ts's server
  // component fetch is a one-time snapshot at page load, so this queries the
  // browser client directly (same table, same RLS predicate) to keep it
  // fresh without inventing a new API route just to re-poll one column.
  // Piggybacks on gapFill's cadence below rather than its own timer.
  const loadReadStates = useCallback(async () => {
    try {
      const { data } = await supabaseRef.current
        .from("conversation_members")
        .select("user_id, last_read_at")
        .eq("conversation_id", conversationId);
      if (data) {
        setReadStates(data.map((r) => ({ userId: r.user_id as string, lastReadAt: r.last_read_at as string | null })));
      }
    } catch {
      // best-effort, same posture as gapFill — a stale read tick is never
      // treated as an error state
    }
  }, [conversationId]);

  const loadOlder = useCallback(async () => {
    setMessages((current) => {
      const oldest = current[0]?.created_at;
      if (!oldest) return current;
      fetch(`/api/conversations/${conversationId}/messages?before=${encodeURIComponent(oldest)}&limit=50`)
        .then((res) => res.json())
        .then((data) => {
          setMessages((prev) => mergeById(prev, data.messages));
          setHasMore(Boolean(data.nextCursor));
        })
        .catch(() => {});
      return current;
    });
  }, [conversationId]);

  const gapFill = useCallback(async () => {
    try {
      const res = await fetch(`/api/conversations/${conversationId}/messages?limit=50`);
      if (!res.ok) return;
      const data = await res.json();
      setMessages((prev) => mergeById(prev, data.messages));
      lastKnownRef.current = data.messages.at(-1)?.created_at ?? lastKnownRef.current;
    } catch {
      // silent — the next interval/reconnect will retry, and the on-screen
      // state is only ever "possibly a little behind," never wrong
    }
    loadReadStates();
  }, [conversationId, loadReadStates]);

  useEffect(() => {
    loadInitial();
    loadReadStates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadInitial]);

  useEffect(() => {
    const supabase = supabaseRef.current;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    async function subscribe() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || cancelled) return;
      supabase.realtime.setAuth(session.access_token);

      channel = supabase.channel(`conversation:${conversationId}`, { config: { private: true } });
      channel
        .on("broadcast", { event: "INSERT" }, ({ payload }) => {
          const row = (payload as { record?: MessageRecord })?.record;
          if (!row) return void gapFill();
          setMessages((prev) => mergeById(prev, [row]));
          lastKnownRef.current = row.created_at;
        })
        .on("broadcast", { event: "UPDATE" }, ({ payload }) => {
          const row = (payload as { record?: MessageRecord })?.record;
          if (!row) return void gapFill();
          setMessages((prev) => prev.map((m) => (m.id === row.id ? { ...m, ...row } : m)));
        })
        // Reactions (founder decision, 2026-09-12) broadcast on this same
        // topic under a distinct event name (see 0026's trigger comment for
        // why it can't reuse "INSERT"/"UPDATE") — a payload shape here is a
        // message_reactions row, not a MessageRecord, so it's applied by
        // patching the parent message's reactions array, never merged into
        // `messages` via mergeById.
        .on("broadcast", { event: "reaction_INSERT" }, ({ payload }) => {
          const row = (payload as { record?: { id: string; message_id: string; user_id: string; emoji: string } })?.record;
          if (!row) return void gapFill();
          setMessages((prev) => prev.map((m) => {
            if (m.id !== row.message_id) return m;
            const existing = m.message_reactions ?? [];
            if (existing.some((r) => r.user_id === row.user_id && r.emoji === row.emoji)) return m;
            return { ...m, message_reactions: [...existing, { user_id: row.user_id, emoji: row.emoji }] };
          }));
        })
        .on("broadcast", { event: "reaction_DELETE" }, ({ payload }) => {
          const row = (payload as { old_record?: { id: string; message_id: string; user_id: string; emoji: string } })?.old_record;
          if (!row) return void gapFill();
          setMessages((prev) => prev.map((m) => {
            if (m.id !== row.message_id) return m;
            return { ...m, message_reactions: (m.message_reactions ?? []).filter((r) => !(r.user_id === row.user_id && r.emoji === row.emoji)) };
          }));
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") gapFill();
        });
    }
    subscribe();

    // Periodic safety net — independent of whether the socket thinks it's
    // connected. Cheap (one indexed query) and makes broadcast-payload-shape
    // drift or a silently dropped socket a non-issue rather than a bug report.
    const interval = setInterval(gapFill, 20_000);
    const onVisible = () => { if (document.visibilityState === "visible") gapFill(); };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) supabase.removeChannel(channel);
    };
  }, [conversationId, gapFill]);

  const sendMessage = useCallback(async (body: string, attachmentFileIds: string[] = [], parentMessageId?: string) => {
    const clientMessageId = crypto.randomUUID();
    const optimisticId = `pending-${clientMessageId}`;
    // fn_send_message RETURNS the bare `messages` row — it has no
    // message_attachments join, since that's a separate table. Without
    // synthesizing it here from what the caller already knows it sent, a
    // message with attachments would briefly show "0 attachments" until the
    // next gap-fill refetches it with the real join.
    const optimisticAttachments = attachmentFileIds.map((fileId) => ({ id: fileId, file_id: fileId }));
    const optimistic: MessageRecord = {
      id: optimisticId,
      conversation_id: conversationId,
      sender_id: currentUserId,
      body,
      created_at: new Date().toISOString(),
      edited_at: null,
      hidden_at: null,
      parent_message_id: parentMessageId ?? null,
      pending: true,
      message_attachments: optimisticAttachments,
    };
    setMessages((prev) => [...prev, optimistic]);

    try {
      const res = await fetch(`/api/conversations/${conversationId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientMessageId, body, attachmentFileIds, parentMessageId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        throw new Error(data.error ?? "message didn't send");
      }
      const resolvedMessage: MessageRecord = { ...data.message, message_attachments: optimisticAttachments };
      setMessages((prev) => mergeById(prev.filter((m) => m.id !== optimisticId), [resolvedMessage]));
      lastKnownRef.current = resolvedMessage.created_at;
      return resolvedMessage;
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      throw e;
    }
  }, [conversationId, currentUserId]);

  const markRead = useCallback(() => {
    fetch(`/api/conversations/${conversationId}/read`, { method: "POST" }).catch(() => {});
  }, [conversationId]);

  // Reactions (founder decision, 2026-09-12). Optimistic toggle — the
  // reaction_INSERT/reaction_DELETE broadcast handlers above will also fire
  // for this client's own change (harmless: both branches check
  // "does this (user,emoji) pair already exist" before mutating, so the
  // optimistic update and the echoed broadcast converge, not duplicate).
  const toggleReaction = useCallback(async (messageId: string, emoji: string) => {
    setMessages((prev) => prev.map((m) => {
      if (m.id !== messageId) return m;
      const existing = m.message_reactions ?? [];
      const alreadyReacted = existing.some((r) => r.user_id === currentUserId && r.emoji === emoji);
      return {
        ...m,
        message_reactions: alreadyReacted
          ? existing.filter((r) => !(r.user_id === currentUserId && r.emoji === emoji))
          : [...existing, { user_id: currentUserId, emoji }],
      };
    }));
    try {
      await fetch(`/api/messages/${messageId}/reactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emoji }),
      });
    } catch {
      // silent — next gap-fill-equivalent (a manual reload, or the
      // broadcast echo) reconciles; a failed reaction toggle is low-stakes
      // enough not to need its own retry/error UI
    }
  }, [currentUserId]);

  // Reply preview resolution (threads, founder decision 2026-09-12). Checks
  // the currently-loaded `messages` window first — the common case, since a
  // reply is usually to a message still visible on screen — and only falls
  // back to a network fetch for a parent that's been paginated out of view
  // or wasn't in the initial page. Returns `undefined` while a fetch is in
  // flight (caller renders nothing yet, same "possibly a moment behind,
  // never wrong" posture as the rest of this hook) and `null` if the parent
  // doesn't exist or isn't visible to this user (RLS-filtered — same as
  // everywhere else, indistinguishable from nonexistent, deliberately).
  //
  // Known limitation: a cached (out-of-window) parent is not invalidated if
  // it's later edited/hidden by someone else — same class of staleness this
  // hook already accepts elsewhere (gap-fill only refreshes the visible
  // window, not this cache), not worth a dedicated invalidation path for a
  // secondary quote preview.
  const getParentPreview = useCallback((parentId: string): ParentMessagePreview | null | undefined => {
    const inWindow = messages.find((m) => m.id === parentId);
    if (inWindow) {
      return { id: inWindow.id, sender_id: inWindow.sender_id, body: inWindow.body, hidden_at: inWindow.hidden_at };
    }
    if (parentId in parentCache) return parentCache[parentId];
    if (!fetchingParentsRef.current.has(parentId)) {
      fetchingParentsRef.current.add(parentId);
      fetch(`/api/messages/${parentId}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => setParentCache((prev) => ({ ...prev, [parentId]: data?.message ?? null })))
        .catch(() => setParentCache((prev) => ({ ...prev, [parentId]: null })))
        .finally(() => { fetchingParentsRef.current.delete(parentId); });
    }
    return undefined;
  }, [messages, parentCache]);

  // Edit (founder decision, 2026-09-12). Optimistic, same "apply now, revert
  // on failure" shape as sendMessage — the realtime UPDATE broadcast
  // (trg_broadcast_message_change, 0023) will also echo this change back,
  // but not waiting for it keeps the editor's own UI responsive even if
  // that socket is momentarily down (the 20s gap-fill would otherwise be
  // the only reconciliation path).
  const editMessage = useCallback(async (messageId: string, body: string) => {
    const trimmed = body.trim();
    let previous: MessageRecord | undefined;
    setMessages((prev) => prev.map((m) => {
      if (m.id !== messageId) return m;
      previous = m;
      return { ...m, body: trimmed, edited_at: new Date().toISOString() };
    }));
    try {
      const res = await fetch(`/api/messages/${messageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "couldn't edit this message");
    } catch (e) {
      const snapshot = previous;
      setMessages((prev) => prev.map((m) => (m.id === messageId && snapshot ? snapshot : m)));
      throw e;
    }
  }, []);

  // Hide (user-facing "delete", founder decision 2026-09-12). Same
  // optimistic/revert shape as editMessage above — the route decides
  // fn_hide_own_message vs. fn_moderate_hide_message server-side, but this
  // hook is only ever invoked for the caller's own messages today (see
  // MessageThread.tsx), so the optimistic placeholder here always matches
  // what fn_hide_own_message will actually produce.
  const deleteMessage = useCallback(async (messageId: string) => {
    let previous: MessageRecord | undefined;
    setMessages((prev) => prev.map((m) => {
      if (m.id !== messageId) return m;
      previous = m;
      return { ...m, body: "Message deleted", hidden_at: new Date().toISOString() };
    }));
    try {
      const res = await fetch(`/api/messages/${messageId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "couldn't remove this message");
    } catch (e) {
      const snapshot = previous;
      setMessages((prev) => prev.map((m) => (m.id === messageId && snapshot ? snapshot : m)));
      throw e;
    }
  }, []);

  return {
    messages,
    loading,
    error,
    hasMore,
    readStates,
    loadOlder,
    sendMessage,
    markRead,
    toggleReaction,
    editMessage,
    deleteMessage,
    getParentPreview,
    reload: loadInitial,
  };
}
