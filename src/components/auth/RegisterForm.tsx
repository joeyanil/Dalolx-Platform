"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AuthButton, AuthCard, AuthField, AuthLink, AuthNotice, PasswordRules, passwordMeetsPolicy, sentence, useHydrated } from "./AuthKit";

export interface RegisterLegalDoc { documentKey: string; version: number; title: string; slug: string }

export function RegisterForm({ legalDocs }: { legalDocs: RegisterLegalDoc[] }) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const hydrated = useHydrated();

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
        setError(sentence(data.error));
        setAttempt((n) => n + 1);
        return;
      }
      router.push("/verify-email");
    } catch {
      setError(sentence(null));
      setAttempt((n) => n + 1);
    } finally {
      setLoading(false);
    }
  }

  const waitingOnTerms = legalDocs.length > 0 && !accepted;

  return (
    <AuthCard title="Create an account" lead="One account for your projects, messages and files.">
      <form method="post" onSubmit={handleSubmit} className="flex flex-col gap-5">
        <AuthField label="Full name" name="fullName" autoComplete="name" autoFocus value={fullName} onChange={setFullName} />
        <AuthField label="Email" type="email" name="email" autoComplete="email" value={email} onChange={setEmail} />
        <AuthField label="Password" type="password" name="password" autoComplete="new-password" value={password} onChange={setPassword}>
          <PasswordRules value={password} />
        </AuthField>
        {legalDocs.length > 0 && (
          <label className="flex cursor-pointer items-start gap-3 text-body-sm text-pub-text-2">
            <input
              type="checkbox"
              required
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded border-pub-border-strong bg-pub-surface accent-[rgb(var(--pub-accent))]"
            />
            <span>
              I have read and accept the{" "}
              {legalDocs.map((d, i) => (
                <span key={d.documentKey}>
                  {i > 0 && (i === legalDocs.length - 1 ? " and " : ", ")}
                  <Link href={`/legal/${d.slug}`} target="_blank" className="font-medium text-pub-accent-text underline underline-offset-4">{d.title}</Link>
                </span>
              ))}
              .
            </span>
          </label>
        )}
        <AuthNotice message={error} attempt={attempt} />
        <AuthButton loading={loading} loadingLabel="Creating your account" disabled={!hydrated || waitingOnTerms || (password.length > 0 && !passwordMeetsPolicy(password))}>
          Create account
        </AuthButton>
      </form>
      <p className="mt-7 text-body-sm text-pub-text-2">
        Already have an account? <AuthLink href="/login">Sign in</AuthLink>
      </p>
    </AuthCard>
  );
}
