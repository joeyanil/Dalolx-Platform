import Link from "next/link";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";
import { SupportRequestForm } from "@/components/dashboard/SupportRequestForm";
import { SupportRequestList, type ClientSupportRow } from "@/components/dashboard/SupportRequestList";

const LINK = "font-medium text-accent-text underline underline-offset-2 dark:text-accent-text-dark";

export default async function ClientSupportPage() {
  const supabase = await createServerSupabaseClient();
  const [{ data: requests, error }, { data: projects }] = await Promise.all([
    supabase.from("support_requests").select("id, subject, category, status, body, response, responded_at, created_at, project_id, follows_request_id, projects(title)").order("created_at", { ascending: false }),
    supabase.from("projects").select("id, title").order("created_at", { ascending: false }),
  ]);
  if (error) throw new Error("Could not load your support requests.");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Support" />
      <Card>
        <p className="text-body text-text-secondary dark:text-text-secondary-dark">
          Need help with a project, a payment or your account? Send us a request and we will reply here. For a quick question about your work, you can also message your project team from{" "}
          <Link href="/dashboard/messages" className={LINK}>Messages</Link>.
        </p>
        <div className="mt-4"><SupportRequestForm projects={(projects ?? []).map((p) => ({ id: p.id as string, title: p.title as string }))} /></div>
      </Card>
      <Card>
        <h2 className="mb-2 text-h4 font-medium text-text-primary dark:text-text-primary-dark">Your requests</h2>
        <SupportRequestList rows={(requests ?? []) as unknown as ClientSupportRow[]} />
      </Card>
    </div>
  );
}
