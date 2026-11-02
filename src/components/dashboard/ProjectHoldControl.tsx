"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";

const WAITING_OPTIONS = [
  { value: "client", label: "The client (e.g. needs to send something)" },
  { value: "payment", label: "A payment" },
  { value: "team", label: "Our team" },
  { value: "external_dependency", label: "A third party" },
] as const;

const WAITING_LABEL: Record<string, string> = {
  client: "the client", payment: "a payment", team: "our team", external_dependency: "a third party",
};

/** States the workflow lets a project be held from (05_PROJECT_WORKFLOW_SPEC.md §2). The server enforces this; the UI just avoids offering a button that will fail. */
const HOLDABLE = new Set(["deposit_pending", "in_progress"]);

export function ProjectHoldControl({ projectId, status, waitingOn }: { projectId: string; status: string; waitingOn: string | null }) {
  const router = useRouter();
  const [choice, setChoice] = useState<string>("client");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call(path: "hold" | "resume", body?: object) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body ?? {}),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? `could not ${path} this project`);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : `could not ${path} this project`);
    } finally {
      setLoading(false);
    }
  }

  if (status === "on_hold") {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">
          On hold, waiting on {waitingOn ? WAITING_LABEL[waitingOn] ?? waitingOn : "someone"}. Reminders go out automatically; the platform never resumes or cancels a held project by itself.
        </p>
        <div><Button size="sm" variant="secondary" loading={loading} disabled={loading} onClick={() => call("resume")}>Resume project</Button></div>
        {error && <p role="alert" className="text-caption text-error">{error}</p>}
      </div>
    );
  }

  if (!HOLDABLE.has(status)) return null;

  return (
    <div className="flex flex-col gap-2">
      <label className="text-body-sm text-text-secondary dark:text-text-secondary-dark" htmlFor="waiting-on">
        Put on hold, waiting on:
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <select
          id="waiting-on"
          value={choice}
          onChange={(e) => setChoice(e.target.value)}
          className="h-9 rounded-md border border-border-strong bg-surface px-2 text-body-sm text-text-primary dark:border-border-strong-dark dark:bg-surface-dark dark:text-text-primary-dark"
        >
          {WAITING_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <Button size="sm" variant="secondary" loading={loading} disabled={loading} onClick={() => call("hold", { waitingOn: choice })}>
          Put on hold
        </Button>
      </div>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
    </div>
  );
}
