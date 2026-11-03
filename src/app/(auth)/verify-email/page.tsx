"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/foundations/Card";
import { MailCheck } from "lucide-react";

export default function VerifyEmailPage() {
  const [status, setStatus] = useState<"pending" | "verified" | "checking">("checking");

  useEffect(() => {
    // Supabase's own confirmation link verifies the token via a redirect
    // before this page is ever reached (03_API_CONTRACTS.md §1 note on
    // /api/auth/verify-email) — this just reflects whatever session state
    // results, it never handles a raw token itself.
    fetch("/api/auth/verify-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: "session" }) })
      .then((res) => setStatus(res.ok ? "verified" : "pending"))
      .catch(() => setStatus("pending"));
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
