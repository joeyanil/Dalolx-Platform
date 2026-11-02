"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { ORG_ROLES } from "@/validation/organizations";

const ROLE_LABEL: Record<string, string> = { org_admin: "Admin", project_contact: "Project contact", billing_contact: "Billing contact", technical_contact: "Technical contact" };
const FIELD =
  "rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark";

async function send(url: string, body: object, fallback: string): Promise<string | null> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return typeof data.error === "string" ? data.error : fallback;
  } catch {
    return fallback;
  }
}

export function InviteMemberForm({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [orgRole, setOrgRole] = useState<(typeof ORG_ROLES)[number]>("project_contact");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSent(null);
    const err = await send(`/api/organizations/${organizationId}/members`, { email: email.trim(), orgRole }, "Could not send the invitation. Please try again.");
    setLoading(false);
    if (err) return setError(err);
    setSent(email.trim());
    setEmail("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-3" aria-label="Invite a co-worker">
      <div className="flex flex-wrap gap-2">
        <label className="flex min-w-[14rem] flex-1 flex-col gap-1">
          <span className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">Co-worker&apos;s email</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" className={FIELD} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">Role</span>
          <select value={orgRole} onChange={(e) => setOrgRole(e.target.value as typeof orgRole)} className={FIELD}>
            {ORG_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </label>
      </div>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
      {sent && <p role="status" className="text-caption text-text-secondary dark:text-text-secondary-dark">Invitation sent to {sent}. It expires in 7 days.</p>}
      <div><Button type="submit" size="sm" loading={loading} disabled={loading || email.trim().length === 0}>Send invitation</Button></div>
    </form>
  );
}

export function MemberRoleSelect({ organizationId, memberId, current, name }: { organizationId: string; memberId: string; current: string; name: string }) {
  const router = useRouter();
  const [value, setValue] = useState(current);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(next: string) {
    const previous = value;
    setValue(next);
    setLoading(true);
    setError(null);
    const err = await send(`/api/organizations/${organizationId}/members/${memberId}/role`, { orgRole: next }, "Could not change the role.");
    setLoading(false);
    if (err) {
      setValue(previous); // never leave the control showing a role the server refused
      return setError(err);
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <select aria-label={`Role of ${name}`} value={value} disabled={loading} onChange={(e) => change(e.target.value)} className={FIELD}>
        {ORG_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
      </select>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
    </div>
  );
}
