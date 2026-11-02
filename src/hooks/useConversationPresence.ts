"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser-client";

const TYPING_TTL_MS = 4000;
const TYPING_SEND_THROTTLE_MS = 2000;

/**
 * Typing indicators + presence (founder decision, 2026-09-12). Ephemeral
 * only — nothing here is ever written to Postgres or treated as
 * authoritative by any other part of the app (Invariant 15/16). Deliberately
 * a SEPARATE channel/topic (`presence:<id>`) from the message-delivery
 * channel (`conversation:<id>`) used by useConversation.ts — see 0026's
 * migration header comment for why sharing that channel would have been a
 * spoofing risk, not just a style choice.
 *
 * CAVEAT (unlike the rest of this session's work): this is reasoned from
 * 0023's already-working Realtime Authorization pattern, not executed
 * against a live Supabase Realtime instance — this sandbox has no network.
 * Re-verify the presence/broadcast wire-up against a real project (channel
 * config shape, `track()`/`presenceState()` behavior) before shipping.
 */
export function useConversationPresence(conversationId: string, currentUserId: string) {
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [typingUserIds, setTypingUserIds] = useState<string[]>([]);
  const supabaseRef = useRef(createSupabaseBrowserClient());
  const channelRef = useRef<ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null>(null);
  const lastTypingSentRef = useRef(0);
  const typingTimeoutsRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const supabase = supabaseRef.current;
    let cancelled = false;
    // Captured once per effect run so the cleanup below reads the exact Map
    // instance this effect was using, not whatever typingTimeoutsRef.current
    // happens to point to by the time cleanup actually fires (the ref itself
    // is stable across the hook's lifetime today, but this is the correct,
    // not-warning-suppressed pattern either way).
    const typingTimeouts = typingTimeoutsRef.current;

    function markTyping(userId: string) {
      if (userId === currentUserId) return;
      setTypingUserIds((prev) => (prev.includes(userId) ? prev : [...prev, userId]));
      const existing = typingTimeoutsRef.current.get(userId);
      if (existing) clearTimeout(existing);
      typingTimeoutsRef.current.set(
        userId,
        setTimeout(() => setTypingUserIds((prev) => prev.filter((id) => id !== userId)), TYPING_TTL_MS)
      );
    }

    async function subscribe() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || cancelled) return;
      supabase.realtime.setAuth(session.access_token);

      const channel = supabase.channel(`presence:${conversationId}`, {
        config: { private: true, presence: { key: currentUserId } },
      });
      channelRef.current = channel;

      channel
        .on("broadcast", { event: "typing" }, ({ payload }) => {
          const userId = (payload as { user_id?: string })?.user_id;
          if (userId) markTyping(userId);
        })
        .on("presence", { event: "sync" }, () => {
          setOnlineUserIds(Object.keys(channel.presenceState()));
        })
        .subscribe(async (status) => {
          if (status === "SUBSCRIBED") {
            await channel.track({ online_at: new Date().toISOString() });
          }
        });
    }
    subscribe();

    return () => {
      cancelled = true;
      for (const t of typingTimeouts.values()) clearTimeout(t);
      typingTimeouts.clear();
      if (channelRef.current) supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    };
  }, [conversationId, currentUserId]);

  const sendTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingSentRef.current < TYPING_SEND_THROTTLE_MS) return;
    lastTypingSentRef.current = now;
    channelRef.current?.send({ type: "broadcast", event: "typing", payload: { user_id: currentUserId } });
  }, [currentUserId]);

  return { onlineUserIds, typingUserIds, sendTyping };
}
