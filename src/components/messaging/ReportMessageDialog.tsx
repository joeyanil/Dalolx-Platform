"use client";
import { useState } from "react";
import { Dialog } from "@/components/foundations/Dialog";
import { Button } from "@/components/foundations/Button";
import { useToast } from "@/components/foundations/Toast";
import { cn } from "@/lib/cn";

// No fixed reason enum at the DB layer — /api/messages/[id]/report's zod
// schema just requires reason 1-200 chars, details optional up to 2000.
// This preset list is a product/UX choice (a free-text-only report form
// converts poorly and produces unusable moderation queues), matching the
// reasoning already given for ReactionPicker's fixed emoji palette.
const REASONS = ["Spam", "Harassment or abuse", "Inappropriate content", "Something else"];

interface ReportMessageDialogProps {
  messageId: string;
  open: boolean;
  onClose: () => void;
}

export function ReportMessageDialog({ messageId, open, onClose }: ReportMessageDialogProps) {
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const toast = useToast();

  function reset() {
    setReason(null);
    setDetails("");
  }

  async function submit() {
    if (!reason) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/messages/${messageId}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, details: details.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.show(data.error ?? "couldn't submit the report", "error");
        return;
      }
      toast.show("Report submitted — our team will review it", "success");
      reset();
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => { reset(); onClose(); }}
      title="Report message"
      footer={
        <>
          <Button variant="ghost" onClick={() => { reset(); onClose(); }}>Cancel</Button>
          <Button variant="destructive" disabled={!reason} loading={submitting} onClick={submit}>Submit report</Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <p className="mb-1 text-body-sm text-text-secondary dark:text-text-secondary-dark">
          Let us know what&rsquo;s wrong with this message. Our team will review it.
        </p>
        {REASONS.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setReason(r)}
            className={cn(
              "rounded-md border px-3 py-2 text-left text-body-sm",
              reason === r
                ? "border-accent bg-accent/10 text-text-primary dark:border-accent-dark dark:bg-accent-dark/10 dark:text-text-primary-dark"
                : "border-border-subtle text-text-secondary hover:bg-background dark:border-border-subtle-dark dark:text-text-secondary-dark dark:hover:bg-surface-dark-raised"
            )}
          >
            {r}
          </button>
        ))}
        <textarea
          value={details}
          onChange={(e) => setDetails(e.target.value.slice(0, 2000))}
          placeholder="Additional details (optional)"
          rows={3}
          className="mt-1 resize-none rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
        />
      </div>
    </Dialog>
  );
}
