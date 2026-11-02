"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { STATUS_LABEL } from "@/domain/support/labels";
import { SUPPORT_STATUSES } from "@/validation/support";

const FIELD =
  "rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark";
const LABEL = "text-body-sm font-medium text-text-primary dark:text-text-primary-dark";

/** Team: assign to me / unassign, set the status and write the one response the client will see. Shown only to people who can handle requests. */
export function SupportRequestControls({ id, status, response, assignedToMe, unassigned }: { id: string; status: string; response: string | null; assignedToMe: boolean; unassigned: boolean }) {
  const router = useRouter();
  const [newStatus, setNewStatus] = useState(status);
  const [text, setText] = useState(response ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closed = status === "closed";

  async function patch(body: object) {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/support-requests/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(typeof data.error === "string" ? data.error : "Could not save. Please try again.");
        return;
      }
      router.refresh();
    } catch {
      setError("Could not save. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (closed) return <p className="text-caption text-text-secondary dark:text-text-secondary-dark">This request is closed.</p>;

  const body: Record<string, unknown> = {};
  if (newStatus !== status) body.status = newStatus;
  if (text.trim() && text.trim() !== (response ?? "").trim()) body.response = text.trim();
  const dirty = Object.keys(body).length > 0;

  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {assignedToMe
          ? <Button size="sm" variant="ghost" disabled={loading} onClick={() => patch({ assignee: null })}>Unassign me</Button>
          : <Button size="sm" variant="secondary" disabled={loading} onClick={() => patch({ assignee: "me" })}>{unassigned ? "Assign to me" : "Take over"}</Button>}
      </div>
      <form aria-label="Respond" className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (dirty) void patch(body); }}>
        <div className="flex flex-col gap-1">
          <label htmlFor={`support-status-${id}`} className={LABEL}>Status</label>
          <select id={`support-status-${id}`} value={newStatus} onChange={(e) => setNewStatus(e.target.value)} className={FIELD}>
            {SUPPORT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`support-response-${id}`} className={LABEL}>Reply (the client sees this)</label>
          <textarea id={`support-response-${id}`} rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} className={FIELD} />
        </div>
        <div><Button type="submit" size="sm" loading={loading} disabled={loading || !dirty}>Save</Button></div>
      </form>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
    </div>
  );
}
