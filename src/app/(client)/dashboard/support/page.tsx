import Link from "next/link";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { SupportRequestForm } from "@/components/dashboard/SupportRequestForm";
import { SupportRequestList, type ClientSupportRow } from "@/components/dashboard/SupportRequestList";

const LINK = "font-medium text-dash-accent underline underline-offset-2 ";

export default async function ClientSupportPage() {
  const supabase = await createServerSupabaseClient();
  const [{ data: requests, error }, { data: projects }] = await Promise.all([
    supabase.from("support_requests").select("id, subject, category, status, body, response, responded_at, created_at, project_id, follows_request_id, projects(title)").order("created_at", { ascending: false }),
    supabase.from("projects").select("id, title").order("created_at", { ascending: false }),
  ]);
  if (error) throw new Error("Could not load your support requests.");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Support" description="Ask about a project, a payment or your account. Our answer appears here, and you get a notification when it does." />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section aria-labelledby="new-request" className="clay min-w-0 p-5 sm:p-6">
          <h2 id="new-request" className="text-h4 font-semibold text-dash-text">Send a request</h2>
          <p className="mt-1 text-body-sm text-dash-text-2">
            For a quick question about your work, you can also message your project team from <Link href="/dashboard/messages" className={LINK}>Messages</Link>.
          </p>
          <div className="mt-5"><SupportRequestForm projects={(projects ?? []).map((p) => ({ id: p.id as string, title: p.title as string }))} /></div>
        </section>
        <section aria-labelledby="your-requests" className="clay min-w-0 p-5 sm:p-6">
          <h2 id="your-requests" className="mb-3 text-h4 font-semibold text-dash-text">Your requests</h2>
          <SupportRequestList rows={(requests ?? []) as unknown as ClientSupportRow[]} />
        </section>
      </div>
    </div>
  );
}
