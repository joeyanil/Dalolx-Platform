"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Card } from "@/components/foundations/Card";
import { Button } from "@/components/foundations/Button";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser-client";

export default function AcceptInvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const [status, setStatus] = useState<"checking" | "needsLogin" | "ready" | "accepted" | "error">("checking");
  const [error, setError] = useState<string | null>(null);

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
        setError(data.error ?? "something went wrong");
        setStatus("error");
        return;
      }
      setStatus("accepted");
      setTimeout(() => router.push("/dashboard"), 1200);
    } catch {
      setError("something went wrong");
      setStatus("error");
    }
  }

  if (status === "checking") return <Card className="text-center text-body-sm text-text-tertiary">Checking your invitation…</Card>;

  if (status === "needsLogin") {
    const next = `/invite/${params.token}`;
    return (
      <Card className="text-center">
        <h1 className="text-h3 font-semibold text-text-primary dark:text-text-primary-dark">You&apos;ve been invited</h1>
        <p className="mt-2 text-body-sm text-text-secondary dark:text-text-secondary-dark">Sign in or create an account to accept.</p>
        <div className="mt-6 flex flex-col gap-2">
          <Link href={`/login?next=${encodeURIComponent(next)}`}><Button className="w-full">Sign in</Button></Link>
          <Link href={`/register?next=${encodeURIComponent(next)}`} className="text-body-sm text-accent-text dark:text-accent-text-dark">
            Create an account instead
          </Link>
        </div>
      </Card>
    );
  }

  if (status === "accepted") {
    return <Card className="text-center text-body-sm text-text-secondary dark:text-text-secondary-dark">Invitation accepted — taking you to your dashboard…</Card>;
  }

  return (
    <Card className="text-center">
      <h1 className="text-h3 font-semibold text-text-primary dark:text-text-primary-dark">You&apos;ve been invited</h1>
      {status === "error" && error && <p role="alert" className="mt-2 text-body-sm text-error">{error}</p>}
      <Button className="mt-6 w-full" onClick={handleAccept}>Accept invitation</Button>
    </Card>
  );
}
