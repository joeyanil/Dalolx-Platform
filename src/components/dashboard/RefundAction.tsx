"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { Dialog } from "@/components/foundations/Dialog";
import { Input } from "@/components/foundations/Input";
import { useToast } from "@/components/foundations/Toast";

/**
 * Issue a refund against a VERIFIED payment (Master Spec §8.2 Payments; permission `issue_refunds`; step-up required, 04 §6).
 * Three deliberate steps because it moves real money and cannot be undone: password, then amount + reason, then a summary to
 * confirm. The server re-checks permission, step-up, "verified only" and "not more than what remains" (fn_issue_refund).
 */
export function RefundAction({ paymentId, remaining, currency, clientName }: { paymentId: string; remaining: number; currency: string; clientName: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<"password" | "details" | "confirm">("password");
  const [password, setPassword] = useState("");
  const [amount, setAmount] = useState(String(remaining));
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fmt = (n: number) => n.toLocaleString(undefined, { style: "currency", currency });
  const amountNumber = Number(amount);
  const amountOk = Number.isFinite(amountNumber) && amountNumber > 0 && amountNumber <= remaining;

  function close() { setOpen(false); setStage("password"); setPassword(""); setReason(""); setAmount(String(remaining)); setError(null); }

  async function reauth(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(null);
    try {
      const res = await fetch("/api/auth/reauthenticate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword: password }) });
      if (!res.ok) throw new Error("password did not match");
      setPassword(""); setStage("details");
    } catch (err) { setError(err instanceof Error ? err.message : "could not verify"); } finally { setLoading(false); }
  }

  async function issue() {
    setLoading(true); setError(null);
    try {
      const res = await fetch("/api/refunds", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paymentId, amount: amountNumber, reason: reason.trim() }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "could not issue the refund");
      toast.show("Refund issued", "success");
      close(); router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "could not issue the refund"); } finally { setLoading(false); }
  }

  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Refund…</Button>
      <Dialog open={open} onClose={close} title={`Refund ${clientName}`} destructive>
        {stage === "password" && (
          <form onSubmit={reauth} className="flex flex-col gap-4">
            <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">Refunds move real money. Confirm your password first.</p>
            <Input label="Your password" name="refundPassword" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
            <div className="flex gap-2"><Button type="submit" loading={loading}>Continue</Button><Button type="button" variant="ghost" onClick={close}>Cancel</Button></div>
          </form>
        )}
        {stage === "details" && (
          <form onSubmit={(e) => { e.preventDefault(); if (amountOk && reason.trim()) setStage("confirm"); }} className="flex flex-col gap-4">
            <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">Up to {fmt(remaining)} can still be refunded on this payment.</p>
            <Input label="Amount" name="refundAmount" type="number" step="0.01" min="0.01" max={remaining} required value={amount} onChange={(e) => setAmount(e.target.value)}
              error={amount !== "" && !amountOk ? `Enter an amount between 0.01 and ${remaining}` : undefined} />
            <Input label="Reason (kept on the record)" name="refundReason" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="flex gap-2"><Button type="submit" disabled={!amountOk || !reason.trim()}>Review</Button><Button type="button" variant="ghost" onClick={close}>Cancel</Button></div>
          </form>
        )}
        {stage === "confirm" && (
          <div className="flex flex-col gap-4">
            <p className="text-body text-text-primary dark:text-text-primary-dark">Refund <strong>{fmt(amountNumber)}</strong> to {clientName}?</p>
            <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">Reason: {reason.trim()}</p>
            <p className="text-caption text-text-tertiary">This records the refund and notifies the client. It cannot be undone. Send the money back through the original payment method.</p>
            {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
            <div className="flex gap-2"><Button variant="destructive" loading={loading} onClick={issue}>Issue refund</Button><Button variant="ghost" onClick={() => setStage("details")}>Back</Button></div>
          </div>
        )}
      </Dialog>
    </>
  );
}
