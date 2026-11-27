"use client";
import { Tick } from "@/components/dashboard/ui/Tick";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { Card } from "@/components/foundations/Card";
import { Input } from "@/components/foundations/Input";
import type { AccountProfile } from "@/server/account/load-account";

type Status = { kind: "idle" } | { kind: "saved" } | { kind: "error"; message: string };

async function patch(url: string, body: object): Promise<string | null> {
  const res = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (res.ok) return null;
  const data = await res.json().catch(() => ({}));
  return data.error ?? "could not save";
}

/** Master Spec §8.1 Profile: name, company, country, preferred currency/language. The company block is editable only by the company's admin. */
export function ProfileForm({ profile }: { profile: AccountProfile }) {
  const router = useRouter();
  const [p, setP] = useState({ fullName: profile.fullName, displayName: profile.displayName, phone: profile.phone, locale: profile.locale });
  const [c, setC] = useState({
    name: profile.company?.name ?? "", country: profile.company?.country ?? "",
    preferredCurrency: profile.company?.preferredCurrency ?? "", preferredLanguage: profile.company?.preferredLanguage ?? "",
  });
  const [personal, setPersonal] = useState<Status>({ kind: "idle" });
  const [company, setCompany] = useState<Status>({ kind: "idle" });
  const [busy, setBusy] = useState<"personal" | "company" | null>(null);

  async function savePersonal(e: React.FormEvent) {
    e.preventDefault();
    setBusy("personal"); setPersonal({ kind: "idle" });
    const err = await patch("/api/profile", p);
    setPersonal(err ? { kind: "error", message: err } : { kind: "saved" });
    setBusy(null);
    if (!err) router.refresh();
  }
  async function saveCompany(e: React.FormEvent) {
    e.preventDefault();
    if (!profile.company) return;
    setBusy("company"); setCompany({ kind: "idle" });
    const err = await patch(`/api/organizations/${profile.company.id}`, c);
    setCompany(err ? { kind: "error", message: err } : { kind: "saved" });
    setBusy(null);
    if (!err) router.refresh();
  }

  return (
    <div className="flex flex-col gap-8">
      <Card>
        <h2 className="mb-1 text-h4 font-medium text-dash-text">Profile</h2>
        <p className="mb-4 text-body-sm text-dash-text-2">Signed in as {profile.email}</p>
        <form onSubmit={savePersonal} className="flex flex-col gap-4">
          <Input label="Full name" name="fullName" value={p.fullName} required maxLength={200} onChange={(e) => setP({ ...p, fullName: e.target.value })} />
          <Input label="Display name" name="displayName" value={p.displayName} maxLength={100} hint="Shown to others instead of your full name." onChange={(e) => setP({ ...p, displayName: e.target.value })} />
          <Input label="Phone" name="phone" value={p.phone} maxLength={40} inputMode="tel" onChange={(e) => setP({ ...p, phone: e.target.value })} />
          <Input label="Language" name="locale" value={p.locale} maxLength={5} hint="A code such as en or fr." onChange={(e) => setP({ ...p, locale: e.target.value })} />
          {personal.kind === "error" && <p role="alert" className="text-body-sm text-dash-crit">{personal.message}</p>}
          {personal.kind === "saved" && <p role="status" className="flex items-center gap-2 text-body-sm font-semibold text-dash-good"><Tick />Saved. Your details are up to date.</p>}
          <div><Button type="submit" loading={busy === "personal"} disabled={busy !== null}>Save profile</Button></div>
        </form>
      </Card>

      {profile.company && (
        <Card>
          <h2 className="mb-1 text-h4 font-medium text-dash-text">Company</h2>
          {!profile.company.canEdit && (
            <p className="mb-4 text-body-sm text-dash-text-2">Only a company administrator can change these details.</p>
          )}
          <form onSubmit={saveCompany} className="flex flex-col gap-4">
            <fieldset disabled={!profile.company.canEdit} className="flex flex-col gap-4">
              <Input label="Company name" name="companyName" value={c.name} required maxLength={200} onChange={(e) => setC({ ...c, name: e.target.value })} />
              <Input label="Country" name="country" value={c.country} maxLength={100} onChange={(e) => setC({ ...c, country: e.target.value })} />
              <Input label="Preferred currency" name="preferredCurrency" value={c.preferredCurrency} maxLength={3} hint="Three letters, e.g. USD." onChange={(e) => setC({ ...c, preferredCurrency: e.target.value.toUpperCase() })} />
              <Input label="Preferred language" name="preferredLanguage" value={c.preferredLanguage} maxLength={5} hint="A code such as en or fr." onChange={(e) => setC({ ...c, preferredLanguage: e.target.value })} />
            </fieldset>
            {company.kind === "error" && <p role="alert" className="text-body-sm text-dash-crit">{company.message}</p>}
            {company.kind === "saved" && <p role="status" className="flex items-center gap-2 text-body-sm font-semibold text-dash-good"><Tick />Saved. Your details are up to date.</p>}
            {profile.company.canEdit && <div><Button type="submit" loading={busy === "company"} disabled={busy !== null}>Save company</Button></div>}
          </form>
        </Card>
      )}
    </div>
  );
}
