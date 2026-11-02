"use client";
import { useEffect, useRef, useState } from "react";
import { MoreVertical, Copy, Check, Pencil, Trash2, Flag } from "lucide-react";
import { cn } from "@/lib/cn";
import { Dialog } from "@/components/foundations/Dialog";
import { Button } from "@/components/foundations/Button";
import { useToast } from "@/components/foundations/Toast";
import { ReportMessageDialog } from "./ReportMessageDialog";

interface MessageActionsMenuProps {
  messageId: string;
  /** Raw, un-linkified body — copied to the clipboard as-is. */
  body: string;
  isOwn: boolean;
  align?: "left" | "right";
  /** Present only for the sender's own, non-hidden messages (see
   *  MessageBubble.tsx) — starts that bubble's inline edit mode. This menu
   *  never edits in place itself; fn_edit_message only touches `body`. */
  onEdit?: () => void;
  /** Present only for the sender's own, non-hidden messages. Hides the
   *  message (fn_hide_own_message via DELETE /api/messages/[id]) —
   *  moderator-hide of someone else's message (fn_moderate_hide_message)
   *  has no UI trigger here; that's a deliberately separate, not-yet-built
   *  moderation surface, not an oversight. */
  onDelete?: () => Promise<void>;
}

// Copy/Edit/Delete/Report, consolidated behind one "more actions" trigger —
// Reply and React stay as direct hover icons on the bubble (the two most
// frequent actions), same "primary actions inline, everything else behind
// •••" split as Telegram/Discord/Slack use. Same click-outside dropdown
// pattern as ConversationActionsMenu.tsx and ReactionPicker.tsx.
export function MessageActionsMenu({ messageId, body, isOwn, align = "right", onEdit, onDelete }: MessageActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const toast = useToast();

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Design system §5.4's "copy-message-text action" — a quiet icon
      // swap on success (below), matching 18_UI_SCREEN_SPEC.md §6's "message
      // send success is implicit... a toast would be noise in a chat
      // context." A failure is rare enough (clipboard permission denied) and
      // low-stakes enough to warrant breaking that quiet posture with a toast.
      toast.show("Couldn't copy — try selecting the text instead", "error");
    }
    setOpen(false);
  }

  async function handleDelete() {
    if (!onDelete) return;
    setBusy(true);
    try {
      await onDelete();
      setConfirmDelete(false);
      setOpen(false);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "couldn't remove this message", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Message actions"
        aria-expanded={open}
        className="flex h-6 w-6 items-center justify-center rounded-full text-text-tertiary hover:bg-background hover:text-text-primary dark:hover:bg-surface-dark-raised dark:hover:text-text-primary-dark"
      >
        <MoreVertical className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {open && (
        <div
          className={cn(
            "absolute top-7 z-20 w-44 overflow-hidden rounded-md border border-border-subtle bg-surface py-1 shadow-md dark:border-border-subtle-dark dark:bg-surface-dark",
            align === "right" ? "right-0" : "left-0"
          )}
        >
          <MenuItem icon={copied ? Check : Copy} label={copied ? "Copied" : "Copy text"} onClick={handleCopy} />
          {isOwn && onEdit && (
            <MenuItem icon={Pencil} label="Edit" onClick={() => { onEdit(); setOpen(false); }} />
          )}
          {isOwn && onDelete && (
            <MenuItem icon={Trash2} label="Delete" destructive onClick={() => { setConfirmDelete(true); setOpen(false); }} />
          )}
          {!isOwn && (
            <MenuItem icon={Flag} label="Report" onClick={() => { setReportOpen(true); setOpen(false); }} />
          )}
        </div>
      )}

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete message?"
        destructive
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
            <Button variant="destructive" loading={busy} onClick={handleDelete}>Delete</Button>
          </>
        }
      >
        <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">
          This removes the message for everyone in this conversation. It can&rsquo;t be undone.
        </p>
      </Dialog>

      <ReportMessageDialog messageId={messageId} open={reportOpen} onClose={() => setReportOpen(false)} />
    </div>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
  destructive,
}: {
  icon: typeof MoreVertical;
  label: string;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 px-3 py-2 text-left text-body-sm hover:bg-background dark:hover:bg-surface-dark-raised",
        destructive ? "text-error" : "text-text-primary dark:text-text-primary-dark"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {label}
    </button>
  );
}
