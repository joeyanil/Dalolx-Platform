"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";

type Decision = "accept" | "request_changes" | "decline";

export function QuoteResponseActions({ quoteVersionId }: { quoteVersionId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDecline, setConfirmingDecline] = useState(false);

  async function respond(decision: Decision) {
    setLoading(decision);
    setError(null);
    try {
      const res = await fetch(`/api/quotes/${quoteVersionId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "could not record your response");
      setConfirmingDecline(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not record your response");
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      {confirmingDecline ? (
        <div className="flex items-center gap-2">
          <span className="text-body-sm text-text-secondary dark:text-text-secondary-dark">Decline this quote?</span>
          <Button size="sm" variant="ghost" disabled={loading !== null} onClick={() => setConfirmingDecline(false)}>Cancel</Button>
          <Button size="sm" variant="destructive" loading={loading === "decline"} onClick={() => respond("decline")}>Confirm decline</Button>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" disabled={loading !== null} onClick={() => setConfirmingDecline(true)}>Decline</Button>
          <Button size="sm" variant="secondary" loading={loading === "request_changes"} disabled={loading !== null} onClick={() => respond("request_changes")}>
            Request changes
          </Button>
          <Button size="sm" loading={loading === "accept"} disabled={loading !== null} onClick={() => respond("accept")}>
            Accept quote
          </Button>
        </div>
      )}
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
    </div>
  );
}
