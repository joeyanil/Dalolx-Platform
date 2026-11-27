"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { DownloadFileButton } from "@/components/dashboard/DownloadFileButton";

interface Props {
  contractVersionId: string;
  fileId: string;
  versionNumber: number;
  documentHash: string;
}

export function ContractReviewActions({ contractVersionId, fileId, versionNumber, documentHash }: Props) {
  const router = useRouter();
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setAccepting(true);
    setError(null);
    try {
      const res = await fetch(`/api/contracts/${contractVersionId}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionNumber, documentHash }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "could not accept the contract");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not accept the contract");
    } finally {
      setAccepting(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex items-center gap-3">
        <DownloadFileButton fileId={fileId} label="View contract PDF" />
        <Button size="sm" loading={accepting} onClick={accept}>Accept contract</Button>
      </div>
      {error && <p role="alert" className="text-caption text-dash-crit">{error}</p>}
    </div>
  );
}
