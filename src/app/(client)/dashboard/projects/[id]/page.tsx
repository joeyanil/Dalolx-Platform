import { notFound } from "next/navigation";
import Link from "next/link";
import { FileSignature, MessageSquare, PackageCheck, Receipt } from "lucide-react";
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
import { ProjectJourney } from "@/components/dashboard/ui/ProjectJourney";
import { ProgressBar } from "@/components/dashboard/ui/ProgressBar";
import { Reveal } from "@/components/dashboard/ui/Reveal";
import { CountUp } from "@/components/dashboard/ui/CountUp";
import { NEXT_ACTION, formatDate, formatMoney, statusLabel, statusTone } from "@/lib/project-status";

// A delivered milestone sits in "milestone_review" in the database; "delivered" is kept for older rows. Both mean "the client should review it".
const AWAITING_REVIEW = new Set(["delivered", "milestone_review"]);
const MILESTONE_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  pending: "neutral",
  in_progress: "info",
  delivered: "warning",
  milestone_review: "warning",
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

  const approvedCount = (milestones ?? []).filter((m) => m.status === "approved").length;
  const milestoneCount = milestones?.length ?? 0;
  const quoteWaiting = activeQuote?.status === "sent" && Boolean(latestVersion);
  const contractWaiting = latestContractVersion?.state === "sent" && Boolean(latestContractVersion.document_file_id);
  const firstDelivered = (milestones ?? []).find((m) => AWAITING_REVIEW.has(m.status));
  const needsYou = quoteWaiting || contractWaiting || Boolean(firstDelivered);
  const depositAmount = latestVersion ? (Number(latestVersion.total) * Number(latestVersion.deposit_percent ?? 0)) / 100 : 0;
  const nav: Array<[string, string]> = [
    ...(activeQuote && latestVersion ? [["quote", "Quote"] as [string, string]] : []),
    ...(latestContractVersion ? [["contract", "Contract"] as [string, string]] : []),
    ["milestones", "Milestones"], ["team", "Team"], ["timeline", "Timeline"],
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        back={{ href: "/dashboard/projects", label: "All projects" }}
        title={project.title}
        description={`Started ${formatDate(project.created_at)}`}
        actions={
          <div className="flex items-center gap-2">
            <ChangeRequestForm projectId={project.id} />
            {conversation && (
              <Link
                href={`/dashboard/messages/${conversation.id}`}
                className="clay clay-press inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-5 text-body-sm font-semibold text-dash-text"
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" /> Message the team
              </Link>
            )}
          </div>
        }
      />

      <section aria-label="Where this project stands" className="clay p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <StatusBadge label={statusLabel(project.status)} tone={statusTone(project.status)} />
            <p className="mt-2 text-h4 font-bold text-dash-text [text-wrap:balance]">{NEXT_ACTION[project.status] ?? ""}</p>
          </div>
          {milestoneCount > 0 && (
            <p className="text-body-sm tabular-nums text-dash-text-2">
              <CountUp value={approvedCount} /> of {milestoneCount} milestones signed off
            </p>
          )}
        </div>
        <ProjectJourney status={project.status} className="mt-5" />
        {milestoneCount > 0 && (
          <ProgressBar className="mt-5" size="sm" value={(approvedCount / milestoneCount) * 100} label="Milestones signed off" />
        )}
      </section>

      {needsYou && (
        <section aria-label="Waiting on you" className="flex flex-col gap-4">
          <h2 className="flex items-center gap-2.5 text-h4 font-semibold text-dash-text">
            <span aria-hidden="true" className="dash-ping relative inline-flex h-2.5 w-2.5 rounded-full bg-dash-accent" />
            Waiting on you
          </h2>

          {quoteWaiting && activeQuote && latestVersion && (
            <Card id="quote" className="scroll-mt-24">
              <div className="flex flex-wrap items-start gap-4">
                <span aria-hidden="true" className="clay-well grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-dash-accent"><Receipt className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-body font-semibold text-dash-text">Your quote is ready</h3>
                  <p className="mt-1 text-h2 font-black tabular-nums text-dash-text">
                    <CountUp value={Number(latestVersion.total)} decimals={2} prefix={latestVersion.currency === "USD" ? "$" : `${latestVersion.currency} `} />
                  </p>
                  <p className="mt-1 max-w-xl text-body-sm text-dash-text-2">
                    {Number(latestVersion.deposit_percent ?? 0) > 0
                      ? `To start, you pay a ${latestVersion.deposit_percent}% deposit (${formatMoney(depositAmount, latestVersion.currency)}). The rest follows as you approve each milestone.`
                      : "Nothing is due up front. You pay as you approve each milestone."}
                    {" "}Accepting moves you to the contract. Not sure about something? Ask for changes and we&rsquo;ll revise it.
                  </p>
                </div>
              </div>
              <div className="mt-5 flex justify-end"><QuoteResponseActions quoteVersionId={latestVersion.id} /></div>
            </Card>
          )}

          {contractWaiting && latestContractVersion && latestContractVersion.document_file_id && (
            <Card id="contract" className="scroll-mt-24">
              <div className="flex flex-wrap items-start gap-4">
                <span aria-hidden="true" className="clay-well grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-dash-accent"><FileSignature className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-body font-semibold text-dash-text">Your contract is ready to read</h3>
                  <p className="mt-1 max-w-xl text-body-sm text-dash-text-2">
                    This is version {latestContractVersion.version_number}. Open it, read it through, then accept when you&rsquo;re comfortable. Work starts once you accept.
                  </p>
                </div>
              </div>
              <div className="mt-5 flex justify-end">
                <ContractReviewActions
                  contractVersionId={latestContractVersion.id}
                  fileId={latestContractVersion.document_file_id}
                  versionNumber={latestContractVersion.version_number}
                  documentHash={latestContractVersion.document_hash}
                />
              </div>
            </Card>
          )}

          {firstDelivered && (
            <Card>
              <div className="flex flex-wrap items-start gap-4">
                <span aria-hidden="true" className="clay-well grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-dash-accent"><PackageCheck className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-body font-semibold text-dash-text">{firstDelivered.title} is delivered</h3>
                  <p className="mt-1 max-w-xl text-body-sm text-dash-text-2">Have a look at what we sent. Approve it if it&rsquo;s right, or tell us what to change. Details are in Milestones below.</p>
                </div>
                <a href="#milestones" className="clay clay-press inline-flex min-h-[44px] items-center rounded-full px-5 text-body-sm font-semibold text-dash-text">See the milestone</a>
              </div>
            </Card>
          )}
        </section>
      )}

      <nav aria-label="On this page" className="clay-well -mt-2 flex flex-wrap gap-1 p-1.5">
        {nav.map(([key, label]) => (
          <a key={key} href={`#${key}`} className="inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-4 text-body-sm font-semibold text-dash-text-2 transition-colors hover:bg-dash-soft hover:text-dash-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-dash-accent">{label}</a>
        ))}
      </nav>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-8">
          {!quoteWaiting && activeQuote && latestVersion && (
            <Card id="quote" className="scroll-mt-24">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-h4 font-semibold text-dash-text">Quote</h2>
                <StatusBadge label={activeQuote.status === "accepted" ? "Accepted" : activeQuote.status} tone={activeQuote.status === "accepted" ? "success" : "neutral"} />
              </div>
              <p className="mt-3 text-h3 font-bold tabular-nums text-dash-text">{formatMoney(Number(latestVersion.total), latestVersion.currency)}</p>
              <p className="mt-1 text-body-sm text-dash-text-2">{latestVersion.deposit_percent}% deposit{latestVersion.accepted_at ? `, accepted ${formatDate(latestVersion.accepted_at)}` : ""}</p>
            </Card>
          )}
          {!contractWaiting && latestContractVersion && (
            <Card id="contract" className="scroll-mt-24">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-h4 font-semibold text-dash-text">Contract</h2>
                <StatusBadge label={latestContractVersion.state === "accepted" ? "Accepted" : latestContractVersion.state.replace(/_/g, " ")} tone={latestContractVersion.state === "accepted" ? "success" : "neutral"} />
              </div>
              <p className="mt-2 text-body-sm text-dash-text-2">
                Version {latestContractVersion.version_number}{latestContractVersion.accepted_at ? `, accepted ${formatDate(latestContractVersion.accepted_at)}` : ""}.
              </p>
            </Card>
          )}

          <section id="milestones" className="scroll-mt-24" aria-labelledby="milestones-title">
            <div className="flex min-h-[44px] items-center justify-between">
              <h2 id="milestones-title" className="text-h4 font-semibold text-dash-text">Milestones</h2>
              {milestoneCount > 0 && (
                <Link href={`/dashboard/projects/${project.id}/milestones`} className="inline-flex min-h-[44px] items-center text-body-sm font-semibold text-dash-accent hover:underline">Open full view</Link>
              )}
            </div>
            {milestoneCount === 0 ? (
              <div className="mt-3">
                <EmptyState title="No milestones yet" description="Once you've accepted the quote and the contract, we break the work into milestones. You'll approve each one before it's paid." />
              </div>
            ) : (
              <ol className="relative mt-3 flex flex-col gap-3">
                {(milestones ?? []).map((m) => {
                  const deliverables = (m.milestone_deliverables as unknown as Array<{ file_id: string | null; description: string | null }> | null) ?? [];
                  const waiting = AWAITING_REVIEW.has(m.status);
                  return (
                    <li key={m.id} className={`clay flex flex-col gap-3 p-4 sm:p-5 ${waiting ? "ring-2 ring-dash-accent/50" : ""}`}>
                      <div className="flex items-start gap-3.5">
                        <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-body-sm font-bold tabular-nums ${m.status === "approved" ? "bg-dash-good text-dash-bg" : waiting ? "clay-accent" : "clay-well text-dash-text-3"}`}>{m.sequence}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-body font-semibold text-dash-text">{m.title}</p>
                          <p className="text-caption tabular-nums text-dash-text-3">{formatMoney(Number(m.amount), latestVersion?.currency ?? "USD")}{m.delivered_at ? `, delivered ${formatDate(m.delivered_at)}` : ""}</p>
                        </div>
                        <StatusBadge label={waiting ? "Ready for your review" : m.status.replace(/_/g, " ")} tone={MILESTONE_TONE[m.status] ?? "neutral"} />
                      </div>
                      {deliverables.length > 0 && (
                        <div className="flex flex-col gap-1.5 rounded-2xl bg-dash-well/60 px-3 py-2">
                          {deliverables.map((d, i) => (
                            <div key={i}>{d.file_id && <DownloadFileButton fileId={d.file_id} label={d.description || `Deliverable ${i + 1}`} />}</div>
                          ))}
                        </div>
                      )}
                      {waiting && <div className="flex justify-end"><MilestoneResponseActions milestoneId={m.id} /></div>}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {changeRequests && changeRequests.length > 0 && (
            <Reveal>
              <h2 className="text-h4 font-semibold text-dash-text">Change requests</h2>
              <ul className="mt-3 flex flex-col gap-3">
                {changeRequests.map((cr) => (
                  <li key={cr.id} className="clay flex items-start justify-between gap-4 p-4">
                    <div className="min-w-0">
                      <p className="text-body-sm text-dash-text">{cr.description}</p>
                      <p className="mt-1 text-caption text-dash-text-3">Asked on {formatDate(cr.created_at)}</p>
                    </div>
                    <StatusBadge label={cr.status === "pending" ? "With the team" : cr.status} tone={CHANGE_REQUEST_TONE[cr.status] ?? "neutral"} />
                  </li>
                ))}
              </ul>
            </Reveal>
          )}

          <DisputePanel
            audience="client"
            disputes={(disputes ?? []) as DisputeRow[]}
            raiseAction={
              canOpenDispute(project.status) ? (
                <RaiseDisputeForm projectId={project.id} milestones={(milestones ?? []).filter((m) => m.status !== "approved").map((m) => ({ id: m.id, title: m.title }))} />
              ) : undefined
            }
          />

          <ClientTestimonialPanel
            projectId={project.id}
            projectStatus={project.status}
            testimonial={(testimonial as ClientTestimonial | null) ?? null}
            defaultName={profile?.display_name || profile?.full_name || ""}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-8">
          <div id="team" className="scroll-mt-24"><ProjectTeamCard members={teamMembers} /></div>
          <Reveal><div id="timeline" className="scroll-mt-24"><ProjectTimeline events={timelineEvents} audience="client" /></div></Reveal>
        </div>
      </div>
    </div>
  );
}
