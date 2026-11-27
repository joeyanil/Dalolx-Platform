"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MailCheck } from "lucide-react";
import { AuthButton, AuthCard, AuthField, AuthLink, AuthNotice, PasswordRules, passwordMeetsPolicy, sentence, useHydrated } from "@/components/auth/AuthKit";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser-client";

function RequestStep() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const hydrated = useHydrated();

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
      <AuthCard title="Check your email" lead={<>If an account exists for <span className="break-all font-medium text-pub-text">{email}</span>, a reset link is on its way.</>}>
        <MailCheck className="mb-6 h-8 w-8 text-pub-accent" aria-hidden="true" />
        <p className="text-body-sm text-pub-text-3">It can take a minute or two. Look in your spam folder if it doesn&apos;t show up.</p>
        <p className="mt-7 text-body-sm"><AuthLink href="/login">Back to sign in</AuthLink></p>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Reset your password" lead="Enter your email and we'll send you a link to choose a new one.">
      <form method="post" onSubmit={handleSubmit} className="flex flex-col gap-5">
        <AuthField label="Email" type="email" name="email" autoComplete="email" autoFocus value={email} onChange={setEmail} />
        <AuthButton loading={loading} disabled={!hydrated} loadingLabel="Sending the link">Send reset link</AuthButton>
      </form>
      <p className="mt-7 text-body-sm"><AuthLink href="/login">Back to sign in</AuthLink></p>
    </AuthCard>
  );
}

function ConfirmStep() {
  const router = useRouter();
  const [ready, setReady] = useState<boolean | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const hydrated = useHydrated();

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
        setError(sentence(data.error));
        setAttempt((n) => n + 1);
        return;
      }
      router.push("/login");
    } catch {
      setError(sentence(null));
      setAttempt((n) => n + 1);
    } finally {
      setLoading(false);
    }
  }

  if (ready === null) {
    return <AuthCard title="One moment" lead="Checking your link…"><span className="sr-only" role="status">Checking your link</span></AuthCard>;
  }

  if (!ready) {
    return (
      <AuthCard title="This link has expired" lead="Reset links work once and only for a short time. You can ask for a fresh one.">
        <AuthLink href="/reset-password" className="inline-flex min-h-[44px] items-center">Request a new link</AuthLink>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Set a new password" lead="Choose something you don't use anywhere else.">
      <form method="post" onSubmit={handleSubmit} className="flex flex-col gap-5">
        <AuthField label="New password" type="password" name="newPassword" autoComplete="new-password" autoFocus value={newPassword} onChange={setNewPassword}>
          <PasswordRules value={newPassword} />
        </AuthField>
        <AuthNotice message={error} attempt={attempt} />
        <AuthButton loading={loading} loadingLabel="Updating your password" disabled={!hydrated || newPassword.length > 0 && !passwordMeetsPolicy(newPassword)}>Update password</AuthButton>
      </form>
    </AuthCard>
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
