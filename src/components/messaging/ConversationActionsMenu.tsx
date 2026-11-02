"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MoreVertical, LogOut, RotateCcw, Archive, ShieldOff, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { Dialog } from "@/components/foundations/Dialog";
import { Button } from "@/components/foundations/Button";
import { useToast } from "@/components/foundations/Toast";

interface ConversationActionsMenuProps {
  conversationId: string;
  conversationType: "project" | "direct";
  archivedAt: string | null;
  viewerHasLeft: boolean;
  counterpartId: string | null;
  viewerHasBlockedCounterpart: boolean;
  /** Route-group signal only, per Invariant 0 — the archive button is
   *  offered on this basis, but fn_archive_conversation re-derives "is this
   *  actually the assigned Project Team Member" itself; a wrong guess here
   *  just surfaces as a 403 toast, never a bypassed check. */
  isTeamSide: boolean;
}

type ConfirmKind = "leave" | "archive" | "block" | null;

// Same click-outside dropdown pattern as NotificationBell.tsx — deliberately
// not a new pattern for this codebase's second dropdown.
export function ConversationActionsMenu({
  conversationId,
  conversationType,
  archivedAt,
  viewerHasLeft,
  counterpartId,
  viewerHasBlockedCounterpart,
  isTeamSide,
}: ConversationActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmKind>(null);
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function call(path: string, method: "POST" | "DELETE", successMessage: string) {
    setBusy(true);
    try {
      const res = await fetch(path, { method });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.show(data.error ?? "that didn't work", "error");
        return;
      }
      toast.show(successMessage, "success");
      router.refresh();
    } finally {
      setBusy(false);
      setConfirm(null);
      setOpen(false);
    }
  }

  const isArchived = Boolean(archivedAt);
  if (conversationType !== "direct" && !isTeamSide) {
    // Project conversations have nothing to offer a client-side viewer today
    // (no leave/archive/block for a group project thread) — no empty menu.
    return null;
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Conversation actions"
        aria-expanded={open}
        className="flex h-9 w-9 items-center justify-center rounded-md text-text-secondary hover:bg-background dark:text-text-secondary-dark dark:hover:bg-surface-dark-raised"
      >
        <MoreVertical className="h-4 w-4" aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-20 w-56 overflow-hidden rounded-md border border-border-subtle bg-surface py-1 shadow-md dark:border-border-subtle-dark dark:bg-surface-dark">
          {conversationType === "direct" && !viewerHasLeft && (
            <MenuItem icon={LogOut} label="Leave conversation" onClick={() => setConfirm("leave")} />
          )}
          {conversationType === "direct" && viewerHasLeft && (
            <MenuItem
              icon={RotateCcw}
              label="Rejoin conversation"
              onClick={() => call(`/api/conversations/${conversationId}/rejoin`, "POST", "You've rejoined this conversation")}
              disabled={busy}
            />
          )}
          {conversationType === "direct" && isTeamSide && !isArchived && (
            <MenuItem icon={Archive} label="Archive conversation" onClick={() => setConfirm("archive")} />
          )}
          {conversationType === "direct" && counterpartId && !viewerHasBlockedCounterpart && (
            <MenuItem icon={ShieldOff} label="Block this person" destructive onClick={() => setConfirm("block")} />
          )}
          {conversationType === "direct" && counterpartId && viewerHasBlockedCounterpart && (
            <MenuItem
              icon={ShieldCheck}
              label="Unblock this person"
              onClick={() => call(`/api/users/${counterpartId}/block`, "DELETE", "Unblocked")}
              disabled={busy}
            />
          )}
        </div>
      )}

      <Dialog
        open={confirm === "leave"}
        onClose={() => setConfirm(null)}
        title="Leave conversation?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button variant="destructive" loading={busy} onClick={() => call(`/api/conversations/${conversationId}/leave`, "POST", "You left the conversation")}>
              Leave
            </Button>
          </>
        }
      >
        <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">
          This hides the conversation from your inbox. You can rejoin any time from your archived conversations, and new messages will bring it back automatically.
        </p>
      </Dialog>

      <Dialog
        open={confirm === "archive"}
        onClose={() => setConfirm(null)}
        title="Archive conversation?"
        destructive
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button variant="destructive" loading={busy} onClick={() => call(`/api/conversations/${conversationId}/archive`, "POST", "Conversation archived")}>
              Archive
            </Button>
          </>
        }
      >
        <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">
          Archiving closes this conversation to new messages for both of you. This can&rsquo;t be undone.
        </p>
      </Dialog>

      <Dialog
        open={confirm === "block"}
        onClose={() => setConfirm(null)}
        title="Block this person?"
        destructive
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button
              variant="destructive"
              loading={busy}
              onClick={() => counterpartId && call(`/api/users/${counterpartId}/block`, "POST", "Blocked")}
            >
              Block
            </Button>
          </>
        }
      >
        <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">
          Neither of you will be able to send messages to the other. You can unblock them from this menu at any time.
        </p>
      </Dialog>
    </div>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
  destructive,
  disabled,
}: {
  icon: typeof MoreVertical;
  label: string;
  onClick: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full items-center gap-2.5 px-3 py-2 text-left text-body-sm hover:bg-background disabled:opacity-50 dark:hover:bg-surface-dark-raised",
        destructive ? "text-error" : "text-text-primary dark:text-text-primary-dark"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {label}
    </button>
  );
}
