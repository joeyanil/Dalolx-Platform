"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { LogoutButton } from "@/components/dashboard/LogoutButton";

export interface PendingLegalDoc { documentKey: string; version: number; title: string; slug: string }

/**
 * Blocking prompt shown when a signed-in user has a published legal document they have not accepted (it was published
 * after they joined, or the owner marked a change as material). Sends back the EXACT versions it displayed. A sign-out
 * button is always present so a failing accept can never lock someone inside the app.
 */
export function LegalAcceptanceModal({ docs }: { docs: PendingLegalDoc[] }) {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/legal/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ acceptances: docs.map((d) => ({ documentKey: d.documentKey, version: d.version })) }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "could not record your acceptance");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not record your acceptance");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="legal-gate-title" className="w-full max-w-md rounded-lg bg-surface p-6 shadow-xl dark:bg-surface-dark">
        <h2 id="legal-gate-title" className="text-h4 font-semibold text-text-primary dark:text-text-primary-dark">Please review and accept</h2>
        <p className="mt-2 text-body-sm text-text-secondary dark:text-text-secondary-dark">
          To keep using Dalolx you need to accept the following {docs.length === 1 ? "document" : "documents"}:
        </p>
        <ul className="mt-3 flex flex-col gap-1">
          {docs.map((d) => (
            <li key={d.documentKey}>
              <Link href={`/legal/${d.slug}`} target="_blank" className="text-body-sm font-medium text-accent-text underline dark:text-accent-text-dark">{d.title}</Link>
            </li>
          ))}
        </ul>
        <label className="mt-4 flex items-start gap-2 text-body-sm text-text-secondary dark:text-text-secondary-dark">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-border-strong" />
          <span>I have read and accept {docs.length === 1 ? "this document" : "these documents"}.</span>
        </label>
        {error && <p role="alert" className="mt-3 text-body-sm text-error">{error}</p>}
        <div className="mt-4 flex flex-col gap-1">
          <Button loading={loading} disabled={!checked || loading} onClick={accept} className="w-full">Accept and continue</Button>
          <LogoutButton />
        </div>
      </div>
    </div>
  );
}
