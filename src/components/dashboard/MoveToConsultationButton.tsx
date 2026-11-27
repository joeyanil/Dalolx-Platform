"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";

export function MoveToConsultationButton({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function move() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/consultation`, { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "could not move this project to consultation");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not move this project to consultation");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button size="sm" variant="secondary" loading={loading} disabled={loading} onClick={move}>
        Move to consultation
      </Button>
      {error && <p role="alert" className="text-caption text-dash-crit">{error}</p>}
    </div>
  );
}
