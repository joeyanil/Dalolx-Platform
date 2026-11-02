"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";

interface Candidate { userId: string; name: string; }

export function AssignMemberForm({ projectId, candidates }: { projectId: string; candidates: Candidate[] }) {
  const router = useRouter();
  const [userId, setUserId] = useState(candidates[0]?.userId ?? "");
  const [roleOnProject, setRoleOnProject] = useState<"lead" | "contributor">("contributor");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (candidates.length === 0) return null;

  async function assign() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, roleOnProject }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "could not assign member");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not assign member");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-2">
      <select
        value={userId}
        onChange={(e) => setUserId(e.target.value)}
        className="h-9 rounded-md border border-border-subtle bg-surface px-2 text-body-sm text-text-primary dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
      >
        {candidates.map((c) => <option key={c.userId} value={c.userId}>{c.name}</option>)}
      </select>
      <select
        value={roleOnProject}
        onChange={(e) => setRoleOnProject(e.target.value as typeof roleOnProject)}
        className="h-9 rounded-md border border-border-subtle bg-surface px-2 text-body-sm text-text-primary dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
      >
        <option value="contributor">Contributor</option>
        <option value="lead">Lead</option>
      </select>
      <Button size="sm" loading={loading} onClick={assign}>Assign</Button>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
    </div>
  );
}
