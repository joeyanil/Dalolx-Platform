"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";

export function ContractGenerateAction({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/contracts/${projectId}/generate`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "could not generate contract");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not generate contract");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button size="sm" loading={loading} onClick={generate}>Generate & send contract</Button>
      {error && <p role="alert" className="text-caption text-dash-crit">{error}</p>}
    </div>
  );
}
