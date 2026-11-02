"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Card } from "@/components/foundations/Card";
import { Input } from "@/components/foundations/Input";
import { Button } from "@/components/foundations/Button";
import { validateRedirectTarget } from "@/lib/validate-redirect";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
        setError(data.error ?? "something went wrong");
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
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <h1 className="text-h3 font-semibold text-text-primary dark:text-text-primary-dark">Sign in</h1>
      <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
        <Input label="Email" type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label="Password" type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
        <Button type="submit" loading={loading} className="mt-2 w-full">Sign in</Button>
      </form>
      <div className="mt-6 flex flex-col gap-2 text-center text-body-sm">
        <Link href="/reset-password" className="text-accent-text dark:text-accent-text-dark">Forgot your password?</Link>
        <p className="text-text-secondary dark:text-text-secondary-dark">
          New here? <Link href="/register" className="font-medium text-accent-text dark:text-accent-text-dark">Create an account</Link>
        </p>
      </div>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
