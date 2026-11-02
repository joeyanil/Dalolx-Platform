"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card } from "@/components/foundations/Card";
import { Input } from "@/components/foundations/Input";
import { Button } from "@/components/foundations/Button";

export interface RegisterLegalDoc { documentKey: string; version: number; title: string; slug: string }

export function RegisterForm({ legalDocs }: { legalDocs: RegisterLegalDoc[] }) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [accepted, setAccepted] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName, email, password,
          // the EXACT versions shown beside the checkbox, recorded server-side as what was accepted
          legalAcceptances: legalDocs.map((d) => ({ documentKey: d.documentKey, version: d.version })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "something went wrong");
        return;
      }
      router.push("/verify-email");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <h1 className="text-h3 font-semibold text-text-primary dark:text-text-primary-dark">Create an account</h1>
      <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
        <Input label="Full name" name="fullName" autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
        <Input label="Email" type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input
          label="Password"
          type="password"
          name="password"
          autoComplete="new-password"
          required
          hint="At least 12 characters, with an uppercase letter, a lowercase letter, and a digit."
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {legalDocs.length > 0 && (
          <label className="flex items-start gap-2 text-body-sm text-text-secondary dark:text-text-secondary-dark">
            <input type="checkbox" required checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-border-strong" />
            <span>
              I have read and accept the{" "}
              {legalDocs.map((d, i) => (
                <span key={d.documentKey}>
                  {i > 0 && (i === legalDocs.length - 1 ? " and " : ", ")}
                  <Link href={`/legal/${d.slug}`} target="_blank" className="font-medium text-accent-text underline dark:text-accent-text-dark">{d.title}</Link>
                </span>
              ))}
              .
            </span>
          </label>
        )}
        {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
        <Button type="submit" loading={loading} disabled={legalDocs.length > 0 && !accepted} className="mt-2 w-full">Create account</Button>
      </form>
      <p className="mt-6 text-center text-body-sm text-text-secondary dark:text-text-secondary-dark">
        Already have an account? <Link href="/login" className="font-medium text-accent-text dark:text-accent-text-dark">Sign in</Link>
      </p>
    </Card>
  );
}
