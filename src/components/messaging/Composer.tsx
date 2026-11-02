"use client";
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { Paperclip, Send, X, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { useFileUpload } from "@/hooks/useFileUpload";
import { isMimeTypeAllowed, maxSizeForCategory } from "@/domain/files/categories";

const MAX_LENGTH = 8000; // system_settings.messaging.max_message_body_length
const MAX_ATTACHMENTS = 10; // sendMessageSchema's attachmentFileIds ceiling
const CATEGORY = "message_attachment" as const;

interface PendingAttachment {
  key: string;
  name: string;
  uploading: boolean;
  fileId: string | null;
  error: string | null;
}

interface ReplyPreview {
  senderName: string;
  snippet: string;
}

interface ComposerProps {
  onSend: (body: string, attachmentFileIds: string[]) => Promise<void>;
  onTyping?: () => void;
  disabled?: boolean;
  disabledReason?: string;
  // Threads/replies (founder decision, 2026-09-12) — purely a display
  // concern here. The composer doesn't know or care about
  // parentMessageId itself; MessageThread.tsx holds that state and folds
  // it into its own onSend closure, same separation as it already has for
  // sendMessage's other parameters.
  replyTo?: ReplyPreview | null;
  onCancelReply?: () => void;
}

export function Composer({ onSend, onTyping, disabled, disabledReason, replyTo, onCancelReply }: ComposerProps) {
  const [value, setValue] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { upload } = useFileUpload();

  useEffect(() => {
    if (replyTo) textareaRef.current?.focus();
  }, [replyTo]);

  const anyUploading = attachments.some((a) => a.uploading);
  const readyAttachmentIds = attachments.filter((a) => a.fileId).map((a) => a.fileId as string);

  function autoGrow() {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  async function handleFilesSelected(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    const room = MAX_ATTACHMENTS - attachments.length;
    const accepted = files.slice(0, Math.max(room, 0));

    for (const file of accepted) {
      const key = crypto.randomUUID();
      if (!isMimeTypeAllowed(CATEGORY, file.type)) {
        setAttachments((prev) => [...prev, { key, name: file.name, uploading: false, fileId: null, error: "file type not supported" }]);
        continue;
      }
      if (file.size > maxSizeForCategory(CATEGORY)) {
        setAttachments((prev) => [...prev, { key, name: file.name, uploading: false, fileId: null, error: "file is too large" }]);
        continue;
      }
      setAttachments((prev) => [...prev, { key, name: file.name, uploading: true, fileId: null, error: null }]);
      const result = await upload(file, CATEGORY);
      setAttachments((prev) => prev.map((a) => (
        a.key === key
          ? result
            ? { ...a, uploading: false, fileId: result.fileId }
            : { ...a, uploading: false, error: "upload failed" }
          : a
      )));
    }
  }

  function removeAttachment(key: string) {
    setAttachments((prev) => prev.filter((a) => a.key !== key));
  }

  async function handleSend() {
    const trimmed = value.trim();
    const hasFailedAttachment = attachments.some((a) => a.error);
    if ((!trimmed && readyAttachmentIds.length === 0) || sending || disabled || anyUploading || hasFailedAttachment) return;
    setSending(true);
    setError(null);
    try {
      await onSend(trimmed, readyAttachmentIds);
      setValue("");
      setAttachments([]);
      requestAnimationFrame(autoGrow);
    } catch (e) {
      setError(e instanceof Error ? e.message : "message didn't send");
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  if (disabled) {
    return (
      <div className="border-t border-border-subtle px-4 py-3 text-center text-body-sm text-text-tertiary dark:border-border-subtle-dark">
        {disabledReason ?? "You can't send messages here."}
      </div>
    );
  }

  return (
    <div className="border-t border-border-subtle p-3 dark:border-border-subtle-dark">
      {error && (
        <div className="mb-2 flex items-center justify-between text-body-sm text-error">
          <span>{error}</span>
          <button onClick={handleSend} className="font-medium underline underline-offset-2">Retry</button>
        </div>
      )}
      {replyTo && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-md border-l-2 border-accent bg-background px-2.5 py-1.5 dark:border-accent-dark dark:bg-surface-dark-raised">
          <div className="min-w-0">
            <p className="text-caption font-medium text-accent-text dark:text-accent-text-dark">Replying to {replyTo.senderName}</p>
            <p className="truncate text-caption text-text-tertiary">{replyTo.snippet}</p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Cancel reply"
            className="shrink-0 text-text-tertiary hover:text-text-primary dark:hover:text-text-primary-dark"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {attachments.map((a) => (
            <div
              key={a.key}
              className={cn(
                "flex items-center gap-1.5 rounded-md border px-2 py-1 text-caption",
                a.error
                  ? "border-error/40 text-error"
                  : "border-border-subtle bg-background text-text-secondary dark:border-border-subtle-dark dark:bg-surface-dark-raised dark:text-text-secondary-dark"
              )}
            >
              {a.uploading ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
              ) : a.error ? null : (
                <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="max-w-[140px] truncate">{a.error ? `${a.name} — ${a.error}` : a.name}</span>
              <button type="button" onClick={() => removeAttachment(a.key)} aria-label={`Remove ${a.name}`} className="text-text-tertiary hover:text-text-primary">
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,application/pdf"
          className="hidden"
          onChange={handleFilesSelected}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={attachments.length >= MAX_ATTACHMENTS}
          aria-label="Attach a file"
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border-subtle text-text-secondary",
            "hover:bg-background disabled:opacity-40 disabled:cursor-not-allowed",
            "dark:border-border-subtle-dark dark:text-text-secondary-dark dark:hover:bg-surface-dark-raised"
          )}
        >
          <Paperclip className="h-4 w-4" aria-hidden="true" />
        </button>
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => { setValue(e.target.value.slice(0, MAX_LENGTH)); autoGrow(); onTyping?.(); }}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder="Write a message…"
          aria-label="Message"
          className={cn(
            "max-h-40 flex-1 resize-none rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary",
            "placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
            "dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
          )}
        />
        <button
          onClick={handleSend}
          disabled={sending || anyUploading || (!value.trim() && readyAttachmentIds.length === 0)}
          aria-label="Send message"
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-action bg-action text-background",
            "hover:bg-action-hover disabled:opacity-40 disabled:cursor-not-allowed",
            "dark:border-action-dark dark:bg-action-dark dark:text-action dark:hover:bg-action-dark-hover"
          )}
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
