"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { Input } from "@/components/foundations/Input";

/** First-run step for a self-registered client: name the account that will hold their projects, quotes, files and payments. */
export function CreateOrganizationForm({ defaultName }: { defaultName: string }) {
  const router = useRouter();
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Please enter a name.");
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/organizations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      if (!res.ok) throw new Error();
      router.refresh();
    } catch {
      setError("We couldn’t set that up. Please try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-md flex-col gap-4" noValidate>
      <Input label="Your company or your own name" hint="This is how your account appears to our team. You can change it later." value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoComplete="organization" error={error ?? undefined} />
      <Button type="submit" disabled={busy}>{busy ? "Setting up…" : "Continue to your request"}</Button>
    </form>
  );
}
