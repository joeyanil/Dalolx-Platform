import { Card } from "@/components/foundations/Card";
import type { ClientTimelineEvent, TeamTimelineEvent } from "@/domain/projects/timeline";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const HEAD = "text-h4 font-medium text-text-primary dark:text-text-primary-dark";

/** Server component. Clients get events with "Dalolx team"; the team also gets the actor's name and the reason. User text is rendered as text. */
export function ProjectTimeline({ events, audience }: { events: ClientTimelineEvent[] | TeamTimelineEvent[]; audience: "client" | "team" }) {
  return (
    <Card>
      <h2 className={HEAD}>Timeline</h2>
      {events.length === 0 ? (
        <p className="mt-2 text-body-sm text-text-secondary dark:text-text-secondary-dark">Nothing has happened on this project yet.</p>
      ) : (
        <ol className="mt-3 flex flex-col gap-3" aria-label="Project timeline">
          {events.map((e) => (
            <li key={e.id} className="flex flex-col" data-testid="timeline-event">
              <span className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">{e.label}</span>
              <span className="text-caption text-text-tertiary">{`${fmt(e.at)} · ${e.by}`}</span>
              {audience === "team" && "reason" in e && e.reason && (
                <span className="text-caption text-text-secondary dark:text-text-secondary-dark">{`Reason: ${e.reason}`}</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
