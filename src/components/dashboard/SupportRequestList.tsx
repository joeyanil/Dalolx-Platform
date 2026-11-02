import { StatusBadge } from "@/components/foundations/StatusBadge";
import { SupportRequestActions } from "@/components/dashboard/SupportRequestActions";
import { CATEGORY_LABEL, STATUS_LABEL, STATUS_TONE } from "@/domain/support/labels";

export interface ClientSupportRow {
  id: string; subject: string; category: string; status: string; body: string; response: string | null;
  responded_at: string | null; created_at: string; projects: { title: string } | null;
  project_id?: string | null; follows_request_id?: string | null;
}
const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const QUOTE = "whitespace-pre-wrap text-body-sm text-text-primary dark:text-text-primary-dark";

/** What the client sees: their own message, the status and the team's answer. Nothing internal (no assignee, no names). */
export function SupportRequestList({ rows }: { rows: ClientSupportRow[] }) {
  if (rows.length === 0) return <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">You have not sent any requests yet.</p>;
  return (
    <ul className="flex flex-col divide-y divide-border-subtle dark:divide-border-subtle-dark" aria-label="Your requests">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-col gap-2 py-4" data-testid="support-row">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-body font-medium text-text-primary dark:text-text-primary-dark">{r.subject}</p>
              <p className="text-caption text-text-tertiary">{`${CATEGORY_LABEL[r.category] ?? r.category}${r.projects ? ` · ${r.projects.title}` : ""} · ${fmt(r.created_at)}${r.follows_request_id ? " · follow-up" : ""}`}</p>
            </div>
            <StatusBadge label={STATUS_LABEL[r.status] ?? r.status} tone={STATUS_TONE[r.status] ?? "neutral"} />
          </div>
          <p className={QUOTE}>{r.body}</p>
          {r.response && (
            <div className="rounded-md border border-border-subtle p-3 dark:border-border-subtle-dark" data-testid="support-response">
              <p className="text-caption font-medium text-text-tertiary">{r.responded_at ? `Reply from Dalolx · ${fmt(r.responded_at)}` : "Reply from Dalolx"}</p>
              <p className={QUOTE}>{r.response}</p>
            </div>
          )}
          <SupportRequestActions id={r.id} status={r.status} subject={r.subject} category={r.category} projectId={r.project_id ?? null} />
        </li>
      ))}
    </ul>
  );
}
