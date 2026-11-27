"use client";
import { FEATURES } from "@/lib/features";
import { useEffect, useMemo, useRef, useState } from "react";
import { useConversation } from "@/hooks/useConversation";
import { useConversationPresence } from "@/hooks/useConversationPresence";
import { MessageBubble } from "./MessageBubble";
import { DateSeparator } from "./DateSeparator";
import { Composer } from "./Composer";
import { TypingIndicator } from "./TypingIndicator";
import { Skeleton } from "@/components/foundations/Skeleton";
import { ErrorState } from "@/components/foundations/ErrorState";
import { cn } from "@/lib/cn";

interface SenderInfo {
  id: string;
  name: string;
}

interface MessageThreadProps {
  conversationId: string;
  currentUserId: string;
  senders: SenderInfo[];
  conversationType?: "project" | "direct";
  composerDisabledReason?: string;
}

// Threads/replies (founder decision, 2026-09-12) — the message being
// replied to. Purely local UI state, same reasoning as hasScrolledRef
// below: it's about what's currently in the composer, not server-synced
// conversation data, so it doesn't belong in useConversation's state.
interface ReplyTarget {
  id: string;
  senderName: string;
  snippet: string;
}

export function MessageThread({ conversationId, currentUserId, senders, conversationType = "direct", composerDisabledReason }: MessageThreadProps) {
  const { messages, loading, error, hasMore, readStates, loadOlder, sendMessage, markRead, toggleReaction, editMessage, deleteMessage, getParentPreview, reload } = useConversation(conversationId, currentUserId);
  const { onlineUserIds, typingUserIds, sendTyping } = useConversationPresence(conversationId, currentUserId);
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const hasScrolledRef = useRef(false);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);

  const nameById = useMemo(() => new Map(senders.map((s) => [s.id, s.name])), [senders]);
  const otherMemberIds = useMemo(() => senders.map((s) => s.id).filter((id) => id !== currentUserId), [senders, currentUserId]);
  const onlineOthers = useMemo(() => otherMemberIds.filter((id) => onlineUserIds.includes(id)), [otherMemberIds, onlineUserIds]);

  // Read receipts: only the LAST own message ever gets a tick, Telegram/
  // WhatsApp-style, rather than one per own message — otherwise every own
  // bubble in a long run would need its own recomputed "seen" state for no
  // extra information (they all become seen at once when the other side
  // catches up).
  const lastOwnMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m && m.sender_id === currentUserId && !m.pending) return m.id;
    }
    return null;
  }, [messages, currentUserId]);

  const lastOwnSeen = useMemo(() => {
    if (!lastOwnMessageId) return false;
    const message = messages.find((m) => m.id === lastOwnMessageId);
    if (!message || otherMemberIds.length === 0) return false;
    return otherMemberIds.every((id) => {
      const state = readStates.find((r) => r.userId === id);
      return state?.lastReadAt && state.lastReadAt >= message.created_at;
    });
  }, [lastOwnMessageId, messages, otherMemberIds, readStates]);

  useEffect(() => {
    if (!loading && !hasScrolledRef.current && messages.length > 0) {
      bottomRef.current?.scrollIntoView({ block: "end" });
      hasScrolledRef.current = true;
      markRead();
    }
  }, [loading, messages.length, markRead]);

  useEffect(() => {
    // Only auto-scroll for genuinely new messages, not history being
    // prepended by "load older" — a naive length-change scroll would yank
    // the reader down while they're reading backscroll.
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 200;
    if (nearBottom) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
      markRead();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length]);

  if (loading) {
    return (
      <div className="flex flex-1 flex-col gap-3 p-4">
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="ml-auto h-10 w-1/2" />
        <Skeleton className="h-16 w-3/4" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <ErrorState message={error} onRetry={reload} />
      </div>
    );
  }

  let lastDate = "";
  const typingNames = typingUserIds.map((id) => nameById.get(id) ?? "Someone");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {onlineOthers.length > 0 && (
        <div className="flex items-center gap-1.5 border-b border-dash-line px-4 py-1.5 text-caption text-dash-text-3">
          <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full bg-dash-good dark:bg-success-dark")} aria-hidden="true" />
          {conversationType === "direct" ? "Active now" : `${onlineOthers.length} online`}
        </div>
      )}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4">
        {hasMore && (
          <div className="mb-4 text-center">
            <button onClick={loadOlder} className="text-body-sm font-medium text-dash-accent">
              Load earlier messages
            </button>
          </div>
        )}
        {messages.length === 0 && (
          <div className="clay-rise mx-auto my-10 max-w-xs text-center">
            <p className="text-body font-semibold text-dash-text">This conversation is quiet so far.</p>
            <p className="mt-1 text-body-sm text-dash-text-3">Say hello below and start the thread.</p>
          </div>
        )}
        <div className="flex flex-col gap-2">
          {messages.map((m, i) => {
            const dateKey = new Date(m.created_at).toDateString();
            const showDate = dateKey !== lastDate;
            lastDate = dateKey;
            const prev = messages[i - 1];
            const showSenderName = m.sender_id !== currentUserId && (!prev || prev.sender_id !== m.sender_id || showDate);
            const isOwn = m.sender_id === currentUserId;

            // Reply preview: resolve the parent (undefined = still
            // fetching, in which case the quote block just doesn't render
            // yet — see getParentPreview's own comment for why that's an
            // acceptable, self-correcting gap rather than a loading
            // skeleton here).
            const parentRaw = m.parent_message_id ? getParentPreview(m.parent_message_id) : undefined;
            const parentPreview = !m.parent_message_id || parentRaw === undefined
              ? undefined
              : parentRaw === null
                ? { senderName: "", snippet: "", unavailable: true as const }
                : {
                    senderName: nameById.get(parentRaw.sender_id) ?? "Someone",
                    snippet: parentRaw.hidden_at ? "Message deleted" : (parentRaw.body || "Attachment"),
                  };

            return (
              <div key={m.id}>
                {showDate && <DateSeparator date={m.created_at} />}
                <MessageBubble
                  messageId={m.id}
                  body={m.body}
                  isOwn={isOwn}
                  senderName={nameById.get(m.sender_id) ?? "Someone"}
                  createdAt={m.created_at}
                  editedAt={m.edited_at}
                  hidden={Boolean(m.hidden_at)}
                  pending={m.pending}
                  showSenderName={showSenderName}
                  attachments={m.message_attachments}
                  reactions={m.message_reactions}
                  currentUserId={currentUserId}
                  onToggleReaction={FEATURES.messageReactions ? (emoji) => toggleReaction(m.id, emoji) : undefined}
                  seenLabel={isOwn && m.id === lastOwnMessageId ? (lastOwnSeen ? "Seen" : "Sent") : null}
                  parentMessageId={m.parent_message_id}
                  parentPreview={parentPreview}
                  onReply={() => setReplyTarget({
                    id: m.id,
                    senderName: nameById.get(m.sender_id) ?? "Someone",
                    snippet: m.hidden_at ? "Message deleted" : (m.body || "Attachment"),
                  })}
                  onEdit={isOwn ? (newBody) => editMessage(m.id, newBody) : undefined}
                  onDelete={isOwn ? () => deleteMessage(m.id) : undefined}
                />
              </div>
            );
          })}
        </div>
        <div ref={bottomRef} />
      </div>
      <TypingIndicator names={typingNames} />
      <Composer
        onSend={async (body, attachmentFileIds) => {
          await sendMessage(body, attachmentFileIds, replyTarget?.id);
          setReplyTarget(null);
        }}
        onTyping={sendTyping}
        disabled={Boolean(composerDisabledReason)}
        disabledReason={composerDisabledReason}
        replyTo={replyTarget ? { senderName: replyTarget.senderName, snippet: replyTarget.snippet } : null}
        onCancelReply={() => setReplyTarget(null)}
      />
    </div>
  );
}
