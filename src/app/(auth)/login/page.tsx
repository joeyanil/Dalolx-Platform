"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthButton, AuthCard, AuthField, AuthLink, AuthNotice, sentence, useHydrated } from "@/components/auth/AuthKit";
import { validateRedirectTarget } from "@/lib/validate-redirect";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const hydrated = useHydrated();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(sentence(data.error));
        setAttempt((n) => n + 1);
        return;
      }
      // A value from a query param is never trusted as-is, only ever a same-origin relative path.
      // Phase 10 (F-12): this used to be an ad-hoc `startsWith("/") && !startsWith("//")`, which
      // `?next=/\evil.com` and `?next=/<TAB>/evil.com` both pass and which browsers then resolve to
      // https://evil.com — an open redirect straight after a successful real login. The shared,
      // tested primitive (backslash + resolved-origin check) is the single implementation now.
      const target = validateRedirectTarget(searchParams.get("next"), "/dashboard");
      router.push(target);
      router.refresh();
    } catch {
      setError(sentence(null));
      setAttempt((n) => n + 1);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard title="Sign in" lead="Pick up where your project left off.">
      <form method="post" onSubmit={handleSubmit} className="flex flex-col gap-5">
        <AuthField label="Email" type="email" name="email" autoComplete="email" autoFocus value={email} onChange={setEmail} />
        <AuthField label="Password" type="password" name="password" autoComplete="current-password" value={password} onChange={setPassword} />
        <AuthNotice message={error} attempt={attempt} />
        <AuthButton loading={loading} disabled={!hydrated} loadingLabel="Signing in">Sign in</AuthButton>
      </form>
      <div className="mt-7 flex flex-col gap-3 text-body-sm">
        <AuthLink href="/reset-password" className="inline-flex min-h-[44px] w-fit items-center font-medium">Forgot your password?</AuthLink>
        <p className="text-pub-text-2">
          New here? <AuthLink href="/register">Create an account</AuthLink>
        </p>
      </div>
    </AuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
