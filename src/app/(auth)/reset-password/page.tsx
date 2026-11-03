"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Card } from "@/components/foundations/Card";
import { Input } from "@/components/foundations/Input";
import { Button } from "@/components/foundations/Button";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser-client";

function RequestStep() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await fetch("/api/auth/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      // Same response either way, by design — 03_API_CONTRACTS.md §1's
      // "never reveals whether the email exists."
      setSent(true);
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <Card className="text-center">
        <h1 className="text-h3 font-semibold text-text-primary dark:text-text-primary-dark">Check your email</h1>
        <p className="mt-2 text-body-sm text-text-secondary dark:text-text-secondary-dark">
          If an account exists for {email}, a reset link is on its way.
        </p>
        <p className="mt-4 text-body-sm text-text-secondary dark:text-text-secondary-dark">
          Not in your inbox? Check your <strong>spam or junk</strong> folder.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <h1 className="text-h3 font-semibold text-text-primary dark:text-text-primary-dark">Reset your password</h1>
      <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
        <Input label="Email" type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Button type="submit" loading={loading} className="mt-2 w-full">Send reset link</Button>
      </form>
      <p className="mt-6 text-center text-body-sm">
        <Link href="/login" className="text-accent-text dark:text-accent-text-dark">Back to sign in</Link>
      </p>
    </Card>
  );
}

function ConfirmStep() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // The emailed link's redirect establishes a recovery session via the
    // URL fragment — the browser client picks this up automatically on
    // load (detectSessionInUrl, @supabase/ssr's default).
    const supabase = createSupabaseBrowserClient();
    supabase.auth.getSession().then(({ data }) => setReady(Boolean(data.session)));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: "session", newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "something went wrong");
        return;
      }
      router.push("/login");
    } finally {
      setLoading(false);
    }
  }

  if (!ready) {
    return (
      <Card className="text-center">
        <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">
          This link is invalid or has expired. <Link href="/reset-password" className="text-accent-text dark:text-accent-text-dark">Request a new one</Link>.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <h1 className="text-h3 font-semibold text-text-primary dark:text-text-primary-dark">Set a new password</h1>
      <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
        <Input
          label="New password"
          type="password"
          name="newPassword"
          autoComplete="new-password"
          required
          hint="At least 12 characters, with an uppercase letter, a lowercase letter, and a digit."
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
        {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
        <Button type="submit" loading={loading} className="mt-2 w-full">Update password</Button>
      </form>
    </Card>
  );
}

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const isConfirmStep = searchParams.get("step") === "confirm" || searchParams.has("code");
  return isConfirmStep ? <ConfirmStep /> : <RequestStep />;
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordContent />
    </Suspense>
  );
}
