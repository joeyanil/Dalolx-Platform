"use client";
import { useEffect, useState } from "react";
import { MailCheck, MailOpen } from "lucide-react";
import Link from "next/link";
import { AuthCard } from "@/components/auth/AuthKit";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser-client";

type Status = "pending" | "verified" | "checking" | "confirmed-signin";

const buttonClass =
  "inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-pub-action px-6 text-body font-semibold text-pub-on-action transition-colors hover:bg-pub-action-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-pub-accent";

export default function VerifyEmailPage() {
  const [status, setStatus] = useState<Status>("checking");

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

  if (status === "verified") {
    return (
      <AuthCard title="Email verified" lead="You're all set.">
        <MailCheck className="mb-6 h-8 w-8 text-pub-success" aria-hidden="true" />
        <Link href="/dashboard" className={buttonClass}>Go to your dashboard</Link>
      </AuthCard>
    );
  }

  if (status === "confirmed-signin") {
    return (
      <AuthCard title="Email confirmed" lead="Your email is confirmed. Sign in to continue.">
        <MailCheck className="mb-6 h-8 w-8 text-pub-success" aria-hidden="true" />
        <Link href="/login" className={buttonClass}>Sign in</Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Check your email" lead="We sent a confirmation link. Open it to activate your account, then come back here.">
      <MailOpen className="mb-4 h-8 w-8 text-pub-accent" aria-hidden="true" />
      <p className="rounded-xl border border-pub-border-strong bg-pub-surface/60 px-4 py-3 text-body-sm text-pub-text-2">
        Can&apos;t find it? Check your <strong className="text-pub-text">spam or junk</strong> folder, and mark the email as &ldquo;Not spam&rdquo; so future messages reach your inbox.
      </p>
      <p className="mt-6 text-body-sm text-pub-text-2">
        Already confirmed?{" "}
        <Link href="/login" className="font-semibold text-pub-accent-text underline underline-offset-4">Sign in</Link>
        {" · "}
        Wrong address?{" "}
        <Link href="/register" className="font-semibold text-pub-accent-text underline underline-offset-4">Start again</Link>
      </p>
      {status === "checking" && <span className="sr-only" role="status">Checking your email status</span>}
    </AuthCard>
  );
}
