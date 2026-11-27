"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { useToast } from "@/components/foundations/Toast";

export interface VerifySummaryLine { label: string; value: string; warn?: boolean }

// 09_DASHBOARD_UI_SPEC.md §3: "the verification action is a two-step confirm
// (view proof detail → confirm verify) to prevent an accidental tap from
// verifying real money" — a UX safeguard layered on top of (not instead of)
// the server-side idempotency guard in fn_verify_payment. Rejecting already
// had its own second step (a required reason + Confirm).
export function PaymentVerifyActions({ paymentId, summary = [] }: { paymentId: string; summary?: VerifySummaryLine[] }) {
  const router = useRouter();
  const toast = useToast();
  const [loading, setLoading] = useState<"verify" | "reject" | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [confirmingVerify, setConfirmingVerify] = useState(false);
  const [reason, setReason] = useState("");

  async function verify() {
    setLoading("verify");
    try {
      const res = await fetch(`/api/payments/${paymentId}/verify`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) return toast.show(data.error ?? "something went wrong", "error");
      toast.show("Payment verified", "success");
      setConfirmingVerify(false);
      router.refresh();
    } finally {
      setLoading(null);
    }
  }

  async function reject() {
    if (!reason.trim()) return;
    setLoading("reject");
    try {
      const res = await fetch(`/api/payments/${paymentId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) return toast.show(data.error ?? "something went wrong", "error");
      toast.show("Payment rejected", "success");
      router.refresh();
    } finally {
      setLoading(null);
    }
  }

  if (rejecting) {
    return (
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          autoFocus
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason for rejecting…"
          className="h-8 rounded-md border border-dash-line bg-dash-card px-2 text-body-sm text-dash-text"
        />
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>Cancel</Button>
          <Button size="sm" variant="destructive" loading={loading === "reject"} disabled={!reason.trim()} onClick={reject}>Confirm</Button>
        </div>
      </div>
    );
  }

  if (confirmingVerify) {
    return (
      <div role="group" aria-label="Confirm payment verification" className="flex w-full flex-col gap-3 rounded-md border border-dash-line p-3 sm:w-auto sm:min-w-[280px]">
        <p className="text-body-sm font-medium text-dash-text">Confirm you&apos;ve checked this proof</p>
        {summary.length > 0 && (
          <dl className="flex flex-col gap-1 text-caption">
            {summary.map((line) => (
              <div key={line.label} className="flex justify-between gap-4">
                <dt className="text-dash-text-3">{line.label}</dt>
                <dd className={line.warn ? "font-medium text-dash-crit" : "text-dash-text"}>{line.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="text-caption text-dash-text-3">This records the payment as received. It can&apos;t be undone from here.</p>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" disabled={loading !== null} onClick={() => setConfirmingVerify(false)}>Cancel</Button>
          <Button size="sm" loading={loading === "verify"} disabled={loading !== null} onClick={verify}>Confirm verify</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-2">
      <Button size="sm" variant="secondary" disabled={loading !== null} onClick={() => setRejecting(true)}>Reject</Button>
      <Button size="sm" disabled={loading !== null} onClick={() => setConfirmingVerify(true)}>Review &amp; verify</Button>
    </div>
  );
}
