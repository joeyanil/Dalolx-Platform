"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";

type Mode = "request_revision" | "dispute";
const ENDPOINT: Record<Mode, string> = { request_revision: "request-revision", dispute: "dispute" };
const LABEL: Record<Mode, string> = { request_revision: "Request revision", dispute: "Dispute this milestone" };

export function MilestoneResponseActions({ milestoneId }: { milestoneId: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode | null>(null);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState<"approve" | Mode | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not record your response");
    } finally {
      setLoading(null);
    }
  }

  if (mode) {
    return (
      <div className="flex flex-col gap-2">
        <label className="text-caption font-medium text-text-primary dark:text-text-primary-dark">
          {LABEL[mode]} — tell us why (optional, but helps)
        </label>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          className="rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
        />
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" disabled={loading !== null} onClick={() => { setMode(null); setComment(""); }}>Cancel</Button>
          <Button
            size="sm"
            variant={mode === "dispute" ? "destructive" : "secondary"}
            loading={loading === mode}
            onClick={() => post(ENDPOINT[mode], { comment: comment.trim() || undefined }, mode)}
          >
            Submit
          </Button>
        </div>
        {error && <p role="alert" className="text-caption text-error">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" disabled={loading !== null} onClick={() => setMode("dispute")}>Dispute</Button>
        <Button size="sm" variant="secondary" disabled={loading !== null} onClick={() => setMode("request_revision")}>Request revision</Button>
        <Button size="sm" loading={loading === "approve"} disabled={loading !== null} onClick={() => post("approve", {}, "approve")}>Approve</Button>
      </div>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
    </div>
  );
}
