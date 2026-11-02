import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { GiveConsentButton, TestimonialForm, WithdrawConsentButton, ModerateTestimonialControls } from "@/components/dashboard/TestimonialControls";
import { canPublish, canUnpublish, canShareFeedback, canWithdraw, wasEdited, type TestimonialView } from "@/domain/testimonials/state";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const TEXT = "text-body-sm text-text-secondary dark:text-text-secondary-dark";
const HEAD = "text-h4 font-medium text-text-primary dark:text-text-primary-dark";
const QUOTE = "whitespace-pre-wrap text-body italic text-text-primary dark:text-text-primary-dark";

export interface ClientTestimonial extends TestimonialView { id: string; created_at: string }

/** Client project page card. Server component: it loads nothing itself; the form is shown only while no feedback exists. */
export function ClientTestimonialPanel({ projectId, projectStatus, testimonial, defaultName }: {
  projectId: string; projectStatus: string; testimonial: ClientTestimonial | null; defaultName: string;
}) {
  if (!testimonial) {
    if (!canShareFeedback(projectStatus)) return null;
    return (
      <Card>
        <h2 className={HEAD}>Share your feedback</h2>
        <div className="mt-3"><TestimonialForm projectId={projectId} defaultName={defaultName} /></div>
      </Card>
    );
  }
  const edited = wasEdited(testimonial);
  const published = testimonial.visibility === "public";
  return (
    <Card>
      <div className="flex items-center justify-between">
        <h2 className={HEAD}>Your feedback</h2>
        <StatusBadge label={published ? "Published" : testimonial.client_consent_given ? "Awaiting review" : "Private"} tone={published ? "success" : "neutral"} />
      </div>
      <p className={`mt-1 ${TEXT}`}>{`Thank you — submitted on ${fmt(testimonial.created_at)}.`}</p>
      {testimonial.client_consent_given ? (
        <div className="mt-3 flex flex-col gap-3">
          <div data-testid="what-we-publish">
            <p className="text-caption font-medium text-text-tertiary">What we publish</p>
            <p className={QUOTE}>&ldquo;{testimonial.quote}&rdquo;</p>
          </div>
          {edited && (
            <div data-testid="what-you-wrote">
              <p className="text-caption font-medium text-text-tertiary">What you wrote</p>
              <p className={QUOTE}>&ldquo;{testimonial.original_quote}&rdquo;</p>
            </div>
          )}
          {canWithdraw(testimonial) && <WithdrawConsentButton testimonialId={testimonial.id} />}
        </div>
      ) : (
        <div className="mt-3" data-testid="what-you-wrote">
          <p className="text-caption font-medium text-text-tertiary">What you wrote</p>
          <p className={QUOTE}>&ldquo;{testimonial.original_quote}&rdquo;</p>
          <p className={`mt-2 ${TEXT}`}>This is shared privately with the Dalolx team and is not published.</p>
          <div className="mt-3"><GiveConsentButton testimonialId={testimonial.id} /></div>
        </div>
      )}
    </Card>
  );
}

export interface TeamTestimonial extends TestimonialView {
  id: string; author_name: string; author_title: string | null; created_at: string;
  organizations: { name: string } | null; projects: { title: string } | null;
}

/** Team list. `canModerate` comes from fn_is_founder_or_owner on the page; the API checks it again. */
export function TestimonialModerationList({ rows, canModerate }: { rows: TeamTestimonial[]; canModerate: boolean }) {
  return (
    <div className="divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
      {rows.map((t) => {
        const consent = t.client_consent_given;
        return (
          <div key={t.id} className="py-4" data-testid="testimonial-row">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className={QUOTE}>&ldquo;{t.quote}&rdquo;</p>
                <p className="mt-1 text-caption text-text-tertiary">
                  {t.author_name}{t.author_title ? `, ${t.author_title}` : ""} · {t.organizations?.name ?? "—"} · {t.projects?.title ?? "—"} · {fmt(t.created_at)}
                </p>
              </div>
              <div className="flex flex-shrink-0 flex-col items-end gap-1">
                <StatusBadge label={t.visibility} tone={t.visibility === "public" ? "success" : "neutral"} />
                <StatusBadge label={consent ? "consent given" : "no consent"} tone={consent ? "info" : "warning"} />
                {wasEdited(t) && <StatusBadge label="edited" tone="neutral" />}
              </div>
            </div>
            {wasEdited(t) && (
              <details className="mt-2">
                <summary className="cursor-pointer text-caption text-text-secondary dark:text-text-secondary-dark">Original wording</summary>
                <p className={`mt-1 ${QUOTE}`}>&ldquo;{t.original_quote}&rdquo;</p>
              </details>
            )}
            {canModerate ? (
              <>
                <ModerateTestimonialControls id={t.id} quote={t.quote} canPublish={canPublish(t)} canUnpublish={canUnpublish(t)} />
                {!consent && <p className="mt-2 text-caption text-text-secondary dark:text-text-secondary-dark">Cannot be published: the client did not agree to publish it.</p>}
              </>
            ) : (
              <p className="mt-2 text-caption text-text-secondary dark:text-text-secondary-dark">Only founders and the owner can publish or edit testimonials.</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
