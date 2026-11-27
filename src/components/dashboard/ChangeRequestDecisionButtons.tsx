"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";

export function ChangeRequestDecisionButtons({ requestId }: { requestId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState<"approved" | "rejected" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "approved" | "rejected") {
    setLoading(decision);
    setError(null);
    try {
      const res = await fetch(`/api/change-requests/${requestId}/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "could not record decision");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not record decision");
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" loading={loading === "rejected"} disabled={loading !== null} onClick={() => decide("rejected")}>
          Reject
        </Button>
        <Button size="sm" loading={loading === "approved"} disabled={loading !== null} onClick={() => decide("approved")}>
          Approve
        </Button>
      </div>
      {error && <p role="alert" className="text-caption text-dash-crit">{error}</p>}
    </div>
  );
}
