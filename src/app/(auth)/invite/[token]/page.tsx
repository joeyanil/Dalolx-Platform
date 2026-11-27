"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { AuthButton, AuthCard, AuthLink, AuthNotice, sentence } from "@/components/auth/AuthKit";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser-client";

export default function AcceptInvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const [status, setStatus] = useState<"checking" | "needsLogin" | "ready" | "accepted" | "error">("checking");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    supabase.auth.getSession().then(({ data }) => {
      setStatus(data.session ? "ready" : "needsLogin");
    });
  }, []);

  async function handleAccept() {
    setStatus("checking");
    try {
      const res = await fetch(`/api/team/invitations/${params.token}/accept`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(sentence(data.error));
        setAttempt((n) => n + 1);
        setStatus("error");
        return;
      }
      setStatus("accepted");
      setTimeout(() => router.push("/dashboard"), 1200);
    } catch {
      setError(sentence(null));
      setAttempt((n) => n + 1);
      setStatus("error");
    }
  }

  if (status === "checking") return <AuthCard title="One moment" lead="Checking your invitation…"><span className="sr-only" role="status">Checking your invitation</span></AuthCard>;

  if (status === "needsLogin") {
    const next = `/invite/${params.token}`;
    return (
      <AuthCard title="You've been invited" lead="Sign in or create an account to accept.">
        <div className="flex flex-col gap-4">
          <Link
            href={`/login?next=${encodeURIComponent(next)}`}
            className="inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-pub-action px-6 text-body font-semibold text-pub-on-action transition-colors hover:bg-pub-action-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-pub-accent"
          >
            Sign in
          </Link>
          <p className="text-body-sm text-pub-text-2">
            No account yet? <AuthLink href={`/register?next=${encodeURIComponent(next)}`}>Create one instead</AuthLink>
          </p>
          <p className="text-caption text-pub-text-3">If the link has expired, ask whoever invited you to send a new one.</p>
        </div>
      </AuthCard>
    );
  }

  if (status === "accepted") {
    return <AuthCard title="Invitation accepted" lead="Taking you to your dashboard…"><span className="sr-only" role="status">Invitation accepted</span></AuthCard>;
  }

  return (
    <AuthCard title="You've been invited" lead="Accept to join the team.">
      <div className="flex flex-col gap-5">
        <AuthNotice message={status === "error" ? error : null} attempt={attempt} />
        <AuthButton type="button" onClick={handleAccept}>Accept invitation</AuthButton>
      </div>
    </AuthCard>
  );
}
