"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { Tick } from "@/components/dashboard/ui/Tick";

type Mode = "request_revision" | "dispute";
const ENDPOINT: Record<Mode, string> = { request_revision: "request-revision", dispute: "dispute" };
const LABEL: Record<Mode, string> = { request_revision: "Ask for changes", dispute: "Report a problem" };
const PROMPT: Record<Mode, string> = {
  request_revision: "What should we change? The more specific you are, the faster we can fix it.",
  dispute: "What went wrong? Reporting a problem pauses the project while we look at it with you.",
};

export function MilestoneResponseActions({ milestoneId }: { milestoneId: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode | null>(null);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState<"approve" | Mode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function post(path: string, body: { comment?: string }, key: "approve" | Mode) {
    setLoading(key);
    setError(null);
    try {
      const res = await fetch(`/api/milestones/${milestoneId}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "could not record your response");
      setMode(null);
      setComment("");
      setDone(key === "approve" ? "Approved. Thank you for the quick review." : key === "dispute" ? "Reported. We'll be in touch here shortly." : "Sent. We'll come back with the changes.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not record your response");
    } finally {
      setLoading(null);
    }
  }

  if (done) {
    return <p role="status" className="flex items-center gap-2 text-body-sm font-semibold text-dash-good"><Tick />{done}</p>;
  }

  if (mode) {
    return (
      <div className="flex flex-col gap-2">
        <label htmlFor={`ms-${milestoneId}`} className="text-body-sm font-semibold text-dash-text">{LABEL[mode]}</label>
        <p className="text-caption text-dash-text-2">{PROMPT[mode]} Optional, but it helps.</p>
        <textarea
          id={`ms-${milestoneId}`}
          autoFocus
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          className="clay-well px-3 py-2 text-body-sm text-dash-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dash-accent"
        />
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" disabled={loading !== null} onClick={() => { setMode(null); setComment(""); }}>Cancel</Button>
          <Button
            size="sm"
            variant={mode === "dispute" ? "destructive" : "secondary"}
            loading={loading === mode}
            onClick={() => post(ENDPOINT[mode], { comment: comment.trim() || undefined }, mode)}
          >
            {mode === "dispute" ? "Report it" : "Send changes"}
          </Button>
        </div>
        {error && <p role="alert" className="text-caption text-dash-crit">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" disabled={loading !== null} onClick={() => setMode("dispute")}>Report a problem</Button>
        <Button size="sm" variant="secondary" disabled={loading !== null} onClick={() => setMode("request_revision")}>Ask for changes</Button>
        <Button size="sm" loading={loading === "approve"} disabled={loading !== null} onClick={() => post("approve", {}, "approve")}>Approve milestone</Button>
      </div>
      {error && <p role="alert" className="text-caption text-dash-crit">{error}</p>}
    </div>
  );
}
