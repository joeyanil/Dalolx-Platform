"use client";
import { useState } from "react";
import { Button } from "@/components/foundations/Button";
import { Card } from "@/components/foundations/Card";
import { Input } from "@/components/foundations/Input";

/**
 * Client account deletion (12_TESTING_ACCEPTANCE_SPEC §2.10). It is ANONYMISATION: personal data is removed and the account can
 * never sign in again; contracts, payments, disputes and audit records are kept, as the law and our contracts require.
 * Irreversible, so: explicit wording, password re-entry (step-up), then a typed confirmation.
 */
export function DeleteAccountPanel() {
  const [stage, setStage] = useState<"closed" | "password" | "confirm" | "done">("closed");
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reauth(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(null);
    try {
      const res = await fetch("/api/auth/reauthenticate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword: password }) });
      if (!res.ok) throw new Error("password did not match");
      setPassword(""); setStage("confirm");
    } catch (err) { setError(err instanceof Error ? err.message : "could not verify"); } finally { setLoading(false); }
  }

  async function deleteNow() {
    setLoading(true); setError(null);
    try {
      const res = await fetch("/api/account/deletion-request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }) });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error ?? "could not delete the account"); }
      setStage("done");
      window.setTimeout(() => { window.location.href = "/"; }, 2500);
    } catch (err) { setError(err instanceof Error ? err.message : "could not delete the account"); } finally { setLoading(false); }
  }

  if (stage === "done") {
    return <Card><p role="status" className="text-body text-text-primary dark:text-text-primary-dark">Your account has been deleted. You will be redirected.</p></Card>;
  }

  return (
    <Card>
      <h2 className="mb-1 text-h4 font-medium text-error">Delete account</h2>
      <p className="mb-4 text-body-sm text-text-secondary dark:text-text-secondary-dark">
        This removes your personal details and permanently blocks sign-in. It cannot be undone. Contracts, payments and other records
        we are required to keep stay on file, no longer linked to your name.
      </p>
      {stage === "closed" && <Button variant="destructive" onClick={() => setStage("password")}>Delete my account…</Button>}
      {stage === "password" && (
        <form onSubmit={reauth} className="flex flex-col gap-4">
          <Input label="Confirm your password to continue" name="deletePassword" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" variant="secondary" loading={loading}>Continue</Button>
            <Button type="button" variant="ghost" onClick={() => { setStage("closed"); setError(null); }}>Cancel</Button>
          </div>
        </form>
      )}
      {stage === "confirm" && (
        <div className="flex flex-col gap-4">
          <Input label='Type DELETE to confirm' name="typedConfirm" value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
          {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
          <div className="flex gap-2">
            <Button variant="destructive" loading={loading} disabled={typed !== "DELETE" || loading} onClick={deleteNow}>Permanently delete my account</Button>
            <Button variant="ghost" onClick={() => { setStage("closed"); setTyped(""); setError(null); }}>Cancel</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
