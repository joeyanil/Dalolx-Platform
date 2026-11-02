"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { Dialog } from "@/components/foundations/Dialog";

export type AccountKind = "client" | "team";
const base = (kind: AccountKind) => (kind === "client" ? "/api/clients" : "/api/team");
const TEXT = "text-body-sm text-text-secondary dark:text-text-secondary-dark";

async function post(url: string, body?: object): Promise<string | null> {
  try {
    const res = await fetch(url, { method: "POST", headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return typeof data.error === "string" ? data.error : "Something went wrong. Please try again.";
  } catch {
    return "Something went wrong. Please try again.";
  }
}

/** Founder/owner only (the page decides who sees it; the API and the database enforce it again). Confirm dialog + optional reason. */
export function SuspendAccountButton({ userId, name, kind }: { userId: string; name: string; kind: AccountKind }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (loading) return;
    setLoading(true);
    setError(null);
    const err = await post(`${base(kind)}/${userId}/suspend`, reason.trim() ? { reason: reason.trim() } : undefined);
    setLoading(false);
    if (err) return setError(err);
    setOpen(false);
    setReason("");
    router.refresh();
  }

  return (
    <>
      <Button size="sm" variant="destructive" onClick={() => setOpen(true)}>Suspend</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Suspend ${name}?`}
        destructive
        footer={
          <>
            <Button variant="ghost" disabled={loading} onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="destructive" loading={loading} disabled={loading} onClick={confirm}>Suspend</Button>
          </>
        }
      >
        <p className={TEXT}>
          {kind === "client"
            ? `This signs ${name} out everywhere and blocks future logins. Their projects, payments and files are not changed. You can reinstate the account at any time.`
            : `This signs ${name} out everywhere and blocks future logins. You can reinstate the account at any time.`}
        </p>
        <label htmlFor={`suspend-reason-${userId}`} className="mt-3 block text-body-sm font-medium text-text-primary dark:text-text-primary-dark">Reason (optional, kept in the audit trail)</label>
        <textarea
          id={`suspend-reason-${userId}`}
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="mt-1 w-full rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
        />
        {error && <p role="alert" className="mt-2 text-caption text-error">{error}</p>}
      </Dialog>
    </>
  );
}

export function ReinstateAccountButton({ userId, name, kind }: { userId: string; name: string; kind: AccountKind }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (loading) return;
    setLoading(true);
    setError(null);
    const err = await post(`${base(kind)}/${userId}/reinstate`);
    setLoading(false);
    if (err) return setError(err);
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Reinstate</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Reinstate ${name}?`}
        footer={
          <>
            <Button variant="ghost" disabled={loading} onClick={() => setOpen(false)}>Cancel</Button>
            <Button loading={loading} disabled={loading} onClick={confirm}>Reinstate</Button>
          </>
        }
      >
        <p className={TEXT}>{name} will be able to log in again. Nothing else is changed.</p>
        {error && <p role="alert" className="mt-2 text-caption text-error">{error}</p>}
      </Dialog>
    </>
  );
}
