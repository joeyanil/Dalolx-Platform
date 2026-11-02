"use client";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { Check, CheckCheck, CornerUpLeft } from "lucide-react";
import { MessageAttachment } from "./MessageAttachment";
import { ReactionPicker, ReactionsBar } from "./ReactionPicker";
import { MessageActionsMenu } from "./MessageActionsMenu";
import { Button } from "@/components/foundations/Button";

interface AttachmentInfo {
  id: string;
  file_id: string;
  files?: { mime_type: string | null; size_bytes: number | null } | null;
}

// Threads/replies (founder decision, 2026-09-12). Resolved by MessageThread
// (via useConversation's getParentPreview) and passed down as a plain,
// already-normalized prop — MessageBubble stays presentational, same as it
// already is for attachments/reactions.
interface ParentPreview {
  senderName: string;
  snippet: string;
  /** True when the parent couldn't be resolved (deleted-before-fetch, or a
   *  genuinely inaccessible edge case) — renders a generic fallback instead
   *  of a blank sender/snippet. */
  unavailable?: boolean;
}

interface MessageBubbleProps {
  messageId: string;
  body: string;
  isOwn: boolean;
  senderName?: string;
  createdAt: string;
  editedAt?: string | null;
  hidden?: boolean;
  pending?: boolean;
  showSenderName?: boolean;
  attachments?: AttachmentInfo[];
  reactions?: { user_id: string; emoji: string }[];
  currentUserId: string;
  onToggleReaction?: (emoji: string) => void;
  seenLabel?: "Sent" | "Seen" | null;
  parentMessageId?: string | null;
  parentPreview?: ParentPreview | null;
  /** Starts a reply targeting this message — offered on every non-hidden,
   *  non-pending message regardless of ownership (replying to your own
   *  message is ordinary chat-app behavior, not restricted at the DB layer
   *  either). */
  onReply?: () => void;
  /** Present only for the sender's own, non-hidden messages (see
   *  MessageThread.tsx's wiring) — PATCH /api/messages/[id] via
   *  fn_edit_message, body-only per that function's signature. */
  onEdit?: (newBody: string) => Promise<void>;
  /** Present only for the sender's own, non-hidden messages —
   *  DELETE /api/messages/[id] (fn_hide_own_message path). */
  onDelete?: () => Promise<void>;
}

// URLs get linkified; nothing else is auto-formatted (no rich embeds) —
// 16_DESIGN_SYSTEM.md §5.4.
function linkify(text: string) {
  const parts = text.split(/(\bhttps?:\/\/[^\s]+\b)/g);
  return parts.map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
        {part}
      </a>
    ) : (
      part
    )
  );
}

export function MessageBubble({
  messageId,
  body,
  isOwn,
  senderName,
  createdAt,
  editedAt,
  hidden,
  pending,
  showSenderName,
  attachments = [],
  reactions = [],
  currentUserId,
  onToggleReaction,
  seenLabel,
  parentMessageId,
  parentPreview,
  onReply,
  onEdit,
  onDelete,
}: MessageBubbleProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(body);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);
  const time = new Date(createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

  // Same auto-grow technique as Composer.tsx's textarea — kept in sync here
  // independently rather than extracted into a shared hook for two call
  // sites, matching this codebase's existing tolerance for this amount of
  // small duplication (see ConversationActionsMenu.tsx / MessageActionsMenu.tsx's
  // own near-identical MenuItem helpers).
  useEffect(() => {
    const el = editTextareaRef.current;
    if (!el || !isEditing) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [editValue, isEditing]);

  function startEdit() {
    setEditValue(body);
    setEditError(null);
    setIsEditing(true);
  }

  function cancelEdit() {
    setIsEditing(false);
    setEditError(null);
  }

  async function saveEdit() {
    const trimmed = editValue.trim();
    if (!trimmed || !onEdit) return;
    setEditSaving(true);
    setEditError(null);
    try {
      await onEdit(trimmed);
      setIsEditing(false);
    } catch (e) {
      setEditError(e instanceof Error ? e.message : "couldn't save this edit");
    } finally {
      setEditSaving(false);
    }
  }

  function handleEditKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      saveEdit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancelEdit();
    }
  }

  // Best-effort only: a parent outside the currently-rendered window (not
  // yet paginated in) simply has no element to scroll to — a silent no-op,
  // same posture as everything else in this hook/component tree that
  // degrades quietly rather than erroring on a not-yet-loaded row.
  function jumpToParent() {
    if (!parentMessageId) return;
    document.getElementById(`message-${parentMessageId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <div id={`message-${messageId}`} className={cn("flex flex-col", isOwn ? "items-end" : "items-start")}>
      {showSenderName && senderName && !isOwn && (
        <span className="mb-1 px-1 text-caption text-text-tertiary">{senderName}</span>
      )}
      <div className={cn("group flex items-end gap-1", isOwn ? "flex-row-reverse" : "flex-row")}>
        <div
          className={cn(
            "max-w-[75%] rounded-lg border px-3.5 py-2 text-body-sm leading-relaxed",
            isOwn
              ? "border-action/20 bg-action/10 text-text-primary dark:border-action-dark/30 dark:bg-action-dark/10 dark:text-text-primary-dark"
              : "border-border-subtle bg-surface text-text-primary dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark",
            pending && "opacity-60",
            isEditing && "w-[75%]"
          )}
        >
          {!hidden && !isEditing && parentPreview && (
            <button
              type="button"
              onClick={jumpToParent}
              className="mb-1.5 flex w-full flex-col items-start rounded border-l-2 border-accent/60 bg-black/5 px-2 py-1 text-left dark:border-accent-dark/60 dark:bg-white/5"
            >
              {parentPreview.unavailable ? (
                <span className="text-caption italic text-text-tertiary">Original message unavailable</span>
              ) : (
                <>
                  <span className="text-caption font-medium text-accent-text dark:text-accent-text-dark">{parentPreview.senderName}</span>
                  <span className="w-full truncate text-caption text-text-tertiary">{parentPreview.snippet}</span>
                </>
              )}
            </button>
          )}
          {isEditing ? (
            <div className="flex flex-col gap-1.5">
              <textarea
                ref={editTextareaRef}
                autoFocus
                value={editValue}
                onChange={(e) => setEditValue(e.target.value.slice(0, 8000))}
                onKeyDown={handleEditKeyDown}
                rows={1}
                aria-label="Edit message"
                className="w-full resize-none rounded-md border border-border-subtle bg-surface px-2 py-1.5 text-body-sm text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
              />
              {editError && <span className="text-caption text-error">{editError}</span>}
              <div className="flex items-center justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={cancelEdit} disabled={editSaving}>Cancel</Button>
                <Button type="button" variant="primary" size="sm" loading={editSaving} disabled={!editValue.trim()} onClick={saveEdit}>Save</Button>
              </div>
            </div>
          ) : hidden ? (
            <span className="italic text-text-tertiary">Message deleted</span>
          ) : (
            <span className="whitespace-pre-wrap break-words">{linkify(body)}</span>
          )}
          {!hidden && attachments.length > 0 && (
            <div className="mt-1.5 flex flex-col gap-1">
              {attachments.map((a) => (
                <MessageAttachment key={a.id} fileId={a.file_id} mimeType={a.files?.mime_type} sizeBytes={a.files?.size_bytes} />
              ))}
            </div>
          )}
        </div>
        {!hidden && !pending && !isEditing && (
          <div className="flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
            {onToggleReaction && <ReactionPicker onPick={onToggleReaction} align={isOwn ? "right" : "left"} />}
            {onReply && (
              <button
                type="button"
                onClick={onReply}
                aria-label="Reply"
                className="flex h-6 w-6 items-center justify-center rounded-full text-text-tertiary hover:bg-background hover:text-text-primary dark:hover:bg-surface-dark-raised dark:hover:text-text-primary-dark"
              >
                <CornerUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <MessageActionsMenu
              messageId={messageId}
              body={body}
              isOwn={isOwn}
              align={isOwn ? "right" : "left"}
              onEdit={onEdit ? startEdit : undefined}
              onDelete={onDelete}
            />
          </div>
        )}
      </div>
      {!hidden && onToggleReaction && (
        <ReactionsBar reactions={reactions} currentUserId={currentUserId} onToggle={onToggleReaction} />
      )}
      <span className="mt-1 flex items-center gap-1 px-1 text-caption text-text-tertiary">
        {pending ? "Sending…" : time}
        {editedAt && !hidden && " · edited"}
        {seenLabel && (
          seenLabel === "Seen"
            ? <CheckCheck className="h-3 w-3 text-accent-text dark:text-accent-text-dark" aria-label="Seen" />
            : <Check className="h-3 w-3" aria-label="Sent" />
        )}
      </span>
    </div>
  );
}
