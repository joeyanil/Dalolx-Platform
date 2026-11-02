"use client";
import { useState } from "react";
import { Button } from "@/components/foundations/Button";
import { Card } from "@/components/foundations/Card";
import { Input } from "@/components/foundations/Input";

export function ChangePasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setDone(false);
    if (next !== confirm) { setError("The new passwords do not match."); return; }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "could not change password");
      setDone(true); setCurrent(""); setNext(""); setConfirm("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not change password");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <h2 className="mb-1 text-h4 font-medium text-text-primary dark:text-text-primary-dark">Password</h2>
      <p className="mb-4 text-body-sm text-text-secondary dark:text-text-secondary-dark">
        At least 12 characters with an uppercase letter, a lowercase letter and a digit. Changing it signs you out on your other devices.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Input label="Current password" name="currentPassword" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        <Input label="New password" name="newPassword" type="password" autoComplete="new-password" required minLength={12} value={next} onChange={(e) => setNext(e.target.value)} />
        <Input label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
        {done && <p role="status" className="text-body-sm text-success">Password changed. Your other sessions were signed out.</p>}
        <div><Button type="submit" loading={loading}>Change password</Button></div>
      </form>
    </Card>
  );
}
