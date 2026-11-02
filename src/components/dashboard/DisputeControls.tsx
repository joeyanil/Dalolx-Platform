"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";

const FIELD =
  "rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark";
const LABEL = "text-body-sm font-medium text-text-primary dark:text-text-primary-dark";
const HINT = "text-caption text-text-secondary dark:text-text-secondary-dark";

async function post(url: string, body: object, fallback: string): Promise<string | null> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return typeof data.error === "string" ? data.error : fallback;
  } catch {
    return fallback;
  }
}

/** Client (or team) raises a dispute on the project. Pauses the project; never moves money (Invariant 14). */
export function RaiseDisputeForm({ projectId, milestones }: { projectId: string; milestones: { id: string; title: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [milestoneId, setMilestoneId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Raise a dispute</Button>;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const err = await post(
      "/api/disputes",
      { projectId, reason, ...(description.trim() ? { description } : {}), ...(milestoneId ? { milestoneId } : {}) },
      "Could not raise the dispute. Please try again.",
    );
    setLoading(false);
    if (err) return setError(err);
    setOpen(false);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-3" aria-label="Raise a dispute">
      <p className={HINT}>
        Raising a dispute pauses the project while Dalolx&apos;s founders review it with you. It does not cancel anything and does not move any money.
      </p>
      <label className="flex flex-col gap-1">
        <span className={LABEL}>What is the problem? (short)</span>
        <input required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className={FIELD} />
      </label>
      <label className="flex flex-col gap-1">
        <span className={LABEL}>Details (optional)</span>
        <textarea rows={4} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} className={FIELD} />
      </label>
      {milestones.length > 0 && (
        <label className="flex flex-col gap-1">
          <span className={LABEL}>Is this about one milestone? (optional)</span>
          <select value={milestoneId} onChange={(e) => setMilestoneId(e.target.value)} className={FIELD}>
            <option value="">The project as a whole</option>
            {milestones.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
        </label>
      )}
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="destructive" loading={loading} disabled={loading || reason.trim().length === 0}>Raise dispute</Button>
        <Button type="button" size="sm" variant="ghost" disabled={loading} onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

/** Founder / owner resolves an open dispute. `outcome` only applies when the dispute is about a milestone. */
export function ResolveDisputeForm({ disputeId, hasMilestone }: { disputeId: string; hasMilestone: boolean }) {
  const router = useRouter();
  const [resolution, setResolution] = useState("");
  const [outcome, setOutcome] = useState<"back_to_review" | "rework">("back_to_review");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const err = await post(`/api/disputes/${disputeId}/resolve`, { resolution, outcome }, "Could not resolve the dispute. Please try again.");
    setLoading(false);
    if (err) return setError(err);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-3" aria-label="Resolve this dispute">
      <label className="flex flex-col gap-1">
        <span className={LABEL}>Resolution (shared with the client)</span>
        <textarea required rows={4} maxLength={2000} value={resolution} onChange={(e) => setResolution(e.target.value)} className={FIELD} />
      </label>
      {hasMilestone && (
        <label className="flex flex-col gap-1">
          <span className={LABEL}>What happens to the disputed milestone?</span>
          <select value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)} className={FIELD}>
            <option value="back_to_review">Back to client review (fresh deadline)</option>
            <option value="rework">Reopen as a revision (team redelivers)</option>
          </select>
        </label>
      )}
      <p className={HINT}>Resolving resumes the project. It never creates a refund — money is a separate, deliberate action.</p>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
      <div><Button type="submit" size="sm" loading={loading} disabled={loading || resolution.trim().length === 0}>Resolve dispute</Button></div>
    </form>
  );
}
