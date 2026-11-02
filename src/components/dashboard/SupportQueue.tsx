import { StatusBadge } from "@/components/foundations/StatusBadge";
import { SupportRequestControls } from "@/components/dashboard/SupportRequestControls";
import { CATEGORY_LABEL, STATUS_LABEL, STATUS_TONE } from "@/domain/support/labels";

export interface TeamSupportRow {
  id: string; subject: string; body: string; category: string; status: string; response: string | null; created_at: string;
  assigned_to: string | null; created_by: string; follows_request_id: string | null;
  organizations: { name: string } | null; projects: { title: string } | null;
}
const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const QUOTE = "whitespace-pre-wrap text-body-sm text-text-primary dark:text-text-primary-dark";

/** Team queue. `canHandle` only decides whether the controls are drawn; the API and the database refuse everyone else. */
export function SupportQueue({ rows, canHandle, userId, names }: { rows: TeamSupportRow[]; canHandle: boolean; userId: string; names: Record<string, string> }) {
  return (
    <ul className="flex flex-col divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark" aria-label="Support queue">
      {rows.map((r) => (
        <li key={r.id} className="py-4" data-testid="support-queue-row">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-body font-medium text-text-primary dark:text-text-primary-dark">{r.subject}</p>
              <p className="text-caption text-text-tertiary">
                {`${r.organizations?.name ?? "—"} · ${names[r.created_by] ?? "Unknown"} · ${CATEGORY_LABEL[r.category] ?? r.category}${r.projects ? ` · ${r.projects.title}` : ""} · ${fmt(r.created_at)}`}
              </p>
              <p className="text-caption text-text-tertiary">{r.assigned_to ? `Assigned to ${r.assigned_to === userId ? "you" : names[r.assigned_to] ?? "a team member"}` : "Unassigned"}{r.follows_request_id ? " · follow-up" : ""}</p>
            </div>
            <StatusBadge label={STATUS_LABEL[r.status] ?? r.status} tone={STATUS_TONE[r.status] ?? "neutral"} />
          </div>
          <p className={`mt-2 ${QUOTE}`}>{r.body}</p>
          {canHandle ? (
            <SupportRequestControls id={r.id} status={r.status} response={r.response} assignedToMe={r.assigned_to === userId} unassigned={r.assigned_to === null} />
          ) : (
            r.response && <p className={`mt-2 ${QUOTE}`}>{`Reply: ${r.response}`}</p>
          )}
        </li>
      ))}
    </ul>
  );
}
