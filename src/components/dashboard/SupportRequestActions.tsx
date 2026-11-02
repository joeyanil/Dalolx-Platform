"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";

const FIELD =
  "rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark";
const LABEL = "text-body-sm font-medium text-text-primary dark:text-text-primary-dark";
const HINT = "text-caption text-text-secondary dark:text-text-secondary-dark";

async function call(url: string, body?: object): Promise<string | null> {
  try {
    const res = await fetch(url, { method: "POST", headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return typeof data.error === "string" ? data.error : "Something went wrong. Please try again.";
  } catch {
    return "Something went wrong. Please try again.";
  }
}

/**
 * Client actions on one of their own requests. "Close" is final (the team cannot reopen it either) so it asks first; a follow-up is
 * a NEW request that points back at this one — offered once the team has resolved or closed it. The follow-up counts toward the
 * daily limit like any other request.
 */
export function SupportRequestActions({ id, status, subject, category, projectId }: { id: string; status: string; subject: string; category: string; projectId: string | null }) {
  const router = useRouter();
  const [mode, setMode] = useState<"none" | "close" | "followup">("none");
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canClose = status !== "closed";
  const canFollowUp = status === "resolved" || status === "closed";
  const bodyLen = body.trim().length;
  if (!canClose && !canFollowUp) return null;

  async function run(url: string, payload?: object) {
    if (loading) return;
    setLoading(true);
    setError(null);
    const err = await call(url, payload);
    setLoading(false);
    if (err) return setError(err);
    setMode("none");
    setBody("");
    router.refresh();
  }

  if (mode === "close") {
    return (
      <div className="flex flex-col gap-2">
        <p className={HINT}>Closing is final. If you need anything else about this later, you can send a follow-up request.</p>
        {error && <p role="alert" className="text-caption text-error">{error}</p>}
        <div className="flex gap-2">
          <Button size="sm" variant="destructive" loading={loading} disabled={loading} onClick={() => run(`/api/support-requests/${id}/close`)}>Yes, close it</Button>
          <Button size="sm" variant="ghost" disabled={loading} onClick={() => setMode("none")}>Keep it open</Button>
        </div>
      </div>
    );
  }

  if (mode === "followup") {
    return (
      <form
        aria-label="Send a follow-up"
        className="flex max-w-xl flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (bodyLen < 10 || bodyLen > 2000) return;
          void run("/api/support-requests", {
            category, subject: `Follow-up: ${subject}`.slice(0, 120), body, followsRequestId: id, ...(projectId ? { projectId } : {}),
          });
        }}
      >
        <label htmlFor={`followup-${id}`} className={LABEL}>{`Your follow-up to "${subject}"`}</label>
        <textarea id={`followup-${id}`} required rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} className={FIELD} />
        <span className={HINT}>{bodyLen}/2000 (at least 10)</span>
        {error && <p role="alert" className="text-caption text-error">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" size="sm" loading={loading} disabled={loading || bodyLen < 10 || bodyLen > 2000}>Send follow-up</Button>
          <Button type="button" size="sm" variant="ghost" disabled={loading} onClick={() => setMode("none")}>Cancel</Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {canFollowUp && <Button size="sm" variant="secondary" onClick={() => setMode("followup")}>Send a follow-up</Button>}
      {canClose && <Button size="sm" variant="ghost" onClick={() => setMode("close")}>Close request</Button>}
    </div>
  );
}
