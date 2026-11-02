"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { Input } from "@/components/foundations/Input";
import { Dialog } from "@/components/foundations/Dialog";

interface Candidate {
  userId: string;
  name: string;
}

// 04_AUTH_SECURITY_SPEC.md §6: ownership transfer requires step-up
// reauthentication first — this form makes that a visible, sequential UI
// step (confirm password, THEN pick a recipient and confirm) rather than
// something happening silently behind one button, since the action itself
// is irreversible from the current owner's side.
export function TransferOwnershipForm({ candidates }: { candidates: Candidate[] }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [steppedUp, setSteppedUp] = useState(false);
  const [targetUserId, setTargetUserId] = useState(candidates[0]?.userId ?? "");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleReauth(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/reauthenticate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: password }),
      });
      if (!res.ok) throw new Error("password did not match");
      setSteppedUp(true);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "reauthentication failed");
    } finally {
      setLoading(false);
    }
  }

  async function confirmTransfer() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/owner/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newOwnerUserId: targetUserId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "transfer failed");
      setConfirmOpen(false);
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "transfer failed");
    } finally {
      setLoading(false);
    }
  }

  if (candidates.length === 0) {
    return <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">No other team members to transfer ownership to yet.</p>;
  }

  if (!steppedUp) {
    return (
      <form onSubmit={handleReauth} className="flex flex-col gap-3 sm:max-w-sm">
        <Input
          label="Confirm your password to continue"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {error && <p role="alert" className="text-caption text-error">{error}</p>}
        <div><Button type="submit" variant="secondary" loading={loading}>Confirm password</Button></div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-3 sm:max-w-sm">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="newOwner" className="text-label font-medium text-text-primary dark:text-text-primary-dark">
          New owner
        </label>
        <select
          id="newOwner"
          value={targetUserId}
          onChange={(e) => setTargetUserId(e.target.value)}
          className="h-10 rounded-md border border-border-subtle bg-surface px-3 text-body text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
        >
          {candidates.map((c) => <option key={c.userId} value={c.userId}>{c.name}</option>)}
        </select>
      </div>
      <div><Button variant="destructive" onClick={() => setConfirmOpen(true)}>Transfer ownership…</Button></div>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Transfer ownership?"
        destructive
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>Cancel</Button>
            <Button variant="destructive" loading={loading} onClick={confirmTransfer}>Yes, transfer ownership</Button>
          </>
        }
      >
        <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">
          {candidates.find((c) => c.userId === targetUserId)?.name} will become the sole platform owner. You will keep your current role, but lose owner-level authority immediately — this cannot be undone from here.
        </p>
      </Dialog>
    </div>
  );
}
