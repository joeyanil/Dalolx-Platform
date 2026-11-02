"use client";
import { useState } from "react";
import { Button } from "@/components/foundations/Button";
import { Input } from "@/components/foundations/Input";

const ROLES = [
  { value: "admin", label: "Admin" },
  { value: "project_manager", label: "Project manager" },
  { value: "engineer", label: "Engineer" },
  { value: "designer", label: "Designer" },
  { value: "founder", label: "Founder" },
] as const;

// createInvitationSchema (src/validation/auth.ts) also allows roleKey
// 'client' — deliberately excluded from this picker: clients are onboarded
// through the public project-intake flow (POST /api/projects), not an
// internal team invite, so offering it here would just invite mistakes.
export function InviteTeamMemberForm() {
  const [email, setEmail] = useState("");
  const [roleKey, setRoleKey] = useState<(typeof ROLES)[number]["value"]>("engineer");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(false);
    try {
      const res = await fetch("/api/team/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, roleKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "could not send invitation");
      setSuccess(true);
      setEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not send invitation");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-3">
      <div className="flex-1">
        <Input
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@company.com"
          required
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="roleKey" className="text-label font-medium text-text-primary dark:text-text-primary-dark">
          Role
        </label>
        <select
          id="roleKey"
          value={roleKey}
          onChange={(e) => setRoleKey(e.target.value as typeof roleKey)}
          className="h-10 rounded-md border border-border-subtle bg-surface px-3 text-body text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
        >
          {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </div>
      <Button type="submit" loading={submitting}>Send invite</Button>
      {error && <p role="alert" className="text-caption text-error sm:basis-full">{error}</p>}
      {success && <p className="text-caption text-success sm:basis-full">Invitation sent.</p>}
    </form>
  );
}
