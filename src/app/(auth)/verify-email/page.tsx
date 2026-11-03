"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/foundations/Card";
import { MailCheck } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser-client";

export default function VerifyEmailPage() {
  const [status, setStatus] = useState<"pending" | "verified" | "checking" | "confirmed-signin">("checking");

  useEffect(() => {
    // The confirmation link redirects here carrying either a PKCE `?code=` or `#access_token=` fragment. Only the BROWSER client
    // consumes those and stores the session cookie, so it must run BEFORE we ask the server who is signed in; without this
    // the page could never see the new session and stayed on "Check your email" even after a successful confirmation.
    const supabase = createSupabaseBrowserClient();
    const arrivedFromLink = /[?&#](code|access_token|token_hash)=/.test(window.location.search + window.location.hash);
    (async () => {
      try {
        if (arrivedFromLink) {
          const code = new URLSearchParams(window.location.search).get("code");
          if (code) await supabase.auth.exchangeCodeForSession(code).catch(() => undefined);
        }
        await supabase.auth.getSession();
        const res = await fetch("/api/auth/verify-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: "session" }) });
        // If the link was used but the session could not be established (e.g. opened in another browser than the one that
        // registered), the email IS confirmed by Supabase: tell them to sign in rather than leaving them stuck.
        setStatus(res.ok ? "verified" : arrivedFromLink ? "confirmed-signin" : "pending");
      } catch {
        setStatus(arrivedFromLink ? "confirmed-signin" : "pending");
      }
    })();
  }, []);

  return (
    <Card className="text-center">
      <MailCheck className="mx-auto h-6 w-6 text-text-tertiary" aria-hidden="true" />
      {status === "verified" ? (
        <>
          <h1 className="mt-4 text-h3 font-semibold text-text-primary dark:text-text-primary-dark">Email verified</h1>
          <p className="mt-2 text-body-sm text-text-secondary dark:text-text-secondary-dark">You&apos;re all set.</p>
          <Link href="/dashboard" className="mt-6 inline-block text-body-sm font-medium text-accent-text dark:text-accent-text-dark">
            Go to your dashboard
          </Link>
        </>
      ) : status === "confirmed-signin" ? (
        <>
          <h1 className="mt-4 text-h3 font-semibold text-text-primary dark:text-text-primary-dark">Email confirmed</h1>
          <p className="mt-2 text-body-sm text-text-secondary dark:text-text-secondary-dark">Your email is confirmed. Sign in to continue.</p>
          <Link href="/login" className="mt-6 inline-block text-body-sm font-medium text-accent-text dark:text-accent-text-dark">
            Sign in
          </Link>
        </>
      ) : (
        <>
          <h1 className="mt-4 text-h3 font-semibold text-text-primary dark:text-text-primary-dark">Check your email</h1>
          <p className="mt-2 text-body-sm text-text-secondary dark:text-text-secondary-dark">
            We sent a confirmation link. Click it to activate your account, then come back here.
          </p>
          <p className="mt-4 rounded-md border border-border-subtle bg-background px-3 py-2 text-body-sm text-text-secondary dark:border-border-subtle-dark dark:bg-background-dark dark:text-text-secondary-dark">
            Can&apos;t find it? Check your <strong>spam or junk</strong> folder, and mark the email as &ldquo;Not spam&rdquo; so future messages reach your inbox.
          </p>
        </>
      )}
    </Card>
  );
}
