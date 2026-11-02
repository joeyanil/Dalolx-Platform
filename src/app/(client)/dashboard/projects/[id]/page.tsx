import { notFound } from "next/navigation";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { QuoteResponseActions } from "@/components/dashboard/QuoteResponseActions";
import { MilestoneResponseActions } from "@/components/dashboard/MilestoneResponseActions";
import { ContractReviewActions } from "@/components/dashboard/ContractReviewActions";
import { ChangeRequestForm } from "@/components/dashboard/ChangeRequestForm";
import { DownloadFileButton } from "@/components/dashboard/DownloadFileButton";
import { DisputePanel } from "@/components/dashboard/DisputePanel";
import { RaiseDisputeForm } from "@/components/dashboard/DisputeControls";
import { createAdminClient } from "@/server/supabase/admin-client";
import { loadClientTimeline, loadProjectTeam } from "@/server/projects/timeline";
import { ProjectTimeline } from "@/components/dashboard/ProjectTimeline";
import { ProjectTeamCard } from "@/components/dashboard/ProjectTeamCard";
import { ClientTestimonialPanel, type ClientTestimonial } from "@/components/dashboard/TestimonialPanel";
import { canOpenDispute, DISPUTE_FIELDS, type DisputeRow } from "@/domain/projects/disputes";

const MILESTONE_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  pending: "neutral",
  in_progress: "info",
  delivered: "warning",
  approved: "success",
  revision_requested: "warning",
  disputed: "error",
};

const CHANGE_REQUEST_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  pending: "warning",
  approved: "success",
  rejected: "error",
};

export default async function ClientProjectWorkspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();

  const [
    { data: project },
    { data: quotes, error: quotesError },
    { data: milestones, error: milestonesError },
    { data: conversation },
    { data: contracts, error: contractsError },
    { data: changeRequests, error: changeRequestsError },
    { data: disputes, error: disputesError },
    { data: testimonial, error: testimonialError },
    { data: { user } },
  ] = await Promise.all([
    supabase.from("projects").select("id, title, status, created_at").eq("id", id).maybeSingle(),
    supabase
      .from("quotes")
      .select("id, status, quote_versions(id, version_number, total, currency, deposit_percent, sent_at, accepted_at)")
      .eq("project_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("milestones")
      .select("id, title, amount, sequence, status, client_response, delivered_at, milestone_deliverables(file_id, description)")
      .eq("project_id", id)
      .order("sequence"),
    supabase.from("conversations").select("id").eq("project_id", id).eq("type", "project").maybeSingle(),
    supabase
      .from("contracts")
      .select("id, status, contract_versions(id, version_number, document_hash, document_file_id, state, sent_at, accepted_at)")
      .eq("project_id", id)
      .maybeSingle(),
    supabase
      .from("change_requests")
      .select("id, description, status, created_at")
      .eq("project_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("disputes").select(DISPUTE_FIELDS).eq("project_id", id).order("created_at", { ascending: false }),
    supabase.from("testimonials").select("id, quote, original_quote, visibility, client_consent_given, created_at").eq("project_id", id).maybeSingle(),
    supabase.auth.getUser(),
  ]);
  // Timeline + team: through definer functions that check the caller belongs to this project's organization and return only
  // what a client may see (no actor, no internal reason; names/roles/titles only). The signed-in user's id is passed, never request input.
  const milestoneFacts = (milestones ?? []).map((m) => ({ title: m.title as string, delivered_at: (m.delivered_at as string | null) ?? null }));
  const [timelineEvents, teamMembers] = user && project
    ? await Promise.all([loadClientTimeline(createAdminClient(), user.id, id, milestoneFacts), loadProjectTeam(createAdminClient(), user.id, id)])
    : [[], []];
  const { data: profile } = user ? await supabase.from("profiles").select("display_name, full_name").eq("id", user.id).maybeSingle() : { data: null };

  if (!project) notFound();
  if (quotesError || milestonesError || contractsError || changeRequestsError || disputesError || testimonialError) {
    throw new Error("Could not load this project's details.");
  }

  const activeQuote = quotes?.[0];
  const latestVersion = activeQuote?.quote_versions?.slice().sort((a, b) => b.version_number - a.version_number)?.[0];

  const contractVersions = (contracts?.contract_versions as unknown as Array<{
    id: string; version_number: number; document_hash: string; document_file_id: string | null; state: string; sent_at: string | null; accepted_at: string | null;
  }> | undefined) ?? [];
  const latestContractVersion = contractVersions.slice().sort((a, b) => b.version_number - a.version_number)[0];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={project.title}
        actions={
          <div className="flex items-center gap-2">
            <ChangeRequestForm projectId={project.id} />
            {conversation && (
              <Link
                href={`/dashboard/messages/${conversation.id}`}
                className="inline-flex h-9 items-center gap-2 rounded-md border border-border-strong px-3 text-body-sm font-medium text-text-primary hover:bg-background dark:border-border-strong-dark dark:text-text-primary-dark dark:hover:bg-surface-dark-raised"
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" /> Messages
              </Link>
            )}
          </div>
        }
      />

      <Card>
        <div className="flex items-center justify-between">
          <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Status</h2>
          <StatusBadge label={project.status.replace(/_/g, " ")} tone="info" />
        </div>
      </Card>

      <DisputePanel
        audience="client"
        disputes={(disputes ?? []) as DisputeRow[]}
        raiseAction={
          canOpenDispute(project.status) ? (
            <RaiseDisputeForm projectId={project.id} milestones={(milestones ?? []).filter((m) => m.status !== "approved").map((m) => ({ id: m.id, title: m.title }))} />
          ) : undefined
        }
      />

      <ProjectTeamCard members={teamMembers} />
      <ProjectTimeline events={timelineEvents} audience="client" />

      <ClientTestimonialPanel
        projectId={project.id}
        projectStatus={project.status}
        testimonial={(testimonial as ClientTestimonial | null) ?? null}
        defaultName={profile?.display_name || profile?.full_name || ""}
      />

      {activeQuote && latestVersion && (
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Quote</h2>
            <StatusBadge label={activeQuote.status} tone={activeQuote.status === "accepted" ? "success" : "warning"} />
          </div>
          <p className="mt-3 text-h3 font-semibold text-text-primary dark:text-text-primary-dark">
            {Number(latestVersion.total).toLocaleString(undefined, { style: "currency", currency: latestVersion.currency })}
          </p>
          <p className="mt-1 text-body-sm text-text-secondary dark:text-text-secondary-dark">
            {latestVersion.deposit_percent}% deposit
          </p>
          {activeQuote.status === "sent" && (
            <div className="mt-4 flex justify-end">
              <QuoteResponseActions quoteVersionId={latestVersion.id} />
            </div>
          )}
        </Card>
      )}

      {latestContractVersion && latestContractVersion.state === "sent" && latestContractVersion.document_file_id && (
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Contract</h2>
            <StatusBadge label="awaiting your acceptance" tone="warning" />
          </div>
          <p className="mt-2 text-body-sm text-text-secondary dark:text-text-secondary-dark">
            Version {latestContractVersion.version_number} — review the document, then accept to proceed.
          </p>
          <div className="mt-4 flex justify-end">
            <ContractReviewActions
              contractVersionId={latestContractVersion.id}
              fileId={latestContractVersion.document_file_id}
              versionNumber={latestContractVersion.version_number}
              documentHash={latestContractVersion.document_hash}
            />
          </div>
        </Card>
      )}

      <div>
        <div className="flex items-center justify-between">
          <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Milestones</h2>
          {milestones && milestones.length > 0 && (
            <Link href={`/dashboard/projects/${project.id}/milestones`} className="text-body-sm font-medium text-accent-text hover:underline dark:text-accent-text-dark">
              View all
            </Link>
          )}
        </div>
        {!milestones || milestones.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No milestones yet" description="These appear once your quote is accepted and a contract is in place." />
          </div>
        ) : (
          <div className="mt-4 divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
            {milestones.map((m) => {
              const deliverables = (m.milestone_deliverables as unknown as Array<{ file_id: string | null; description: string | null }> | null) ?? [];
              return (
                <div key={m.id} className="flex flex-col gap-3 py-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-body font-medium text-text-primary dark:text-text-primary-dark">{m.sequence}. {m.title}</p>
                      <p className="text-caption text-text-tertiary">{Number(m.amount).toLocaleString(undefined, { style: "currency", currency: "USD" })}</p>
                    </div>
                    <StatusBadge label={m.status.replace(/_/g, " ")} tone={MILESTONE_TONE[m.status] ?? "neutral"} />
                  </div>

                  {deliverables.length > 0 && (
                    <div className="flex flex-col gap-1.5 rounded-md bg-background px-3 py-2 dark:bg-surface-dark-raised">
                      {deliverables.map((d, i) => (
                        <div key={i}>
                          {d.file_id && <DownloadFileButton fileId={d.file_id} label={d.description || `Deliverable ${i + 1}`} />}
                        </div>
                      ))}
                    </div>
                  )}

                  {m.status === "delivered" && (
                    <div className="flex justify-end">
                      <MilestoneResponseActions milestoneId={m.id} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {changeRequests && changeRequests.length > 0 && (
        <div>
          <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Change requests</h2>
          <div className="mt-4 divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
            {changeRequests.map((cr) => (
              <div key={cr.id} className="flex items-center justify-between gap-4 py-4">
                <div>
                  <p className="text-body text-text-primary dark:text-text-primary-dark">{cr.description}</p>
                  <p className="text-caption text-text-tertiary">{new Date(cr.created_at).toLocaleDateString()}</p>
                </div>
                <StatusBadge label={cr.status} tone={CHANGE_REQUEST_TONE[cr.status] ?? "neutral"} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
