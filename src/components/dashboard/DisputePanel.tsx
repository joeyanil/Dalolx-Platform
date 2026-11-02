import type { ReactNode } from "react";
import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import type { DisputeRow } from "@/domain/projects/disputes";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/**
 * Disputes on a project. Server component; both sides see the same facts. `action` is whatever the viewer may do next (raise for a
 * client, resolve for a founder) — passed in so this file holds no permission logic.
 */
export function DisputePanel({ disputes, openAction, raiseAction, audience }: {
  disputes: DisputeRow[];
  /** Shown under an OPEN dispute (e.g. the resolve form). */
  openAction?: (d: DisputeRow) => ReactNode;
  /** Shown when there is no open dispute and one can be raised. */
  raiseAction?: ReactNode;
  audience: "client" | "team";
}) {
  const open = disputes.find((d) => d.status === "open");
  const resolved = disputes.filter((d) => d.status === "resolved");
  if (!open && resolved.length === 0 && !raiseAction) return null;

  return (
    <Card>
      <div className="flex items-center justify-between">
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Disputes</h2>
        {open && <StatusBadge label="Open" tone="error" />}
      </div>

      {open && (
        <div className="mt-3 flex flex-col gap-3" data-testid="open-dispute">
          <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">
            {audience === "client"
              ? "This project is paused while Dalolx's founders review the dispute. You will be notified when it is resolved."
              : "This project is paused until the dispute is resolved by a founder or the owner."}
          </p>
          <div>
            <p className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">{open.reason}</p>
            {open.description && <p className="mt-1 whitespace-pre-wrap text-body-sm text-text-secondary dark:text-text-secondary-dark">{open.description}</p>}
            <p className="mt-1 text-caption text-text-secondary dark:text-text-secondary-dark">Raised {fmt(open.created_at)}</p>
          </div>
          {openAction?.(open)}
        </div>
      )}

      {!open && raiseAction && <div className="mt-3">{raiseAction}</div>}

      {resolved.length > 0 && (
        <ul className="mt-4 flex flex-col gap-3 border-t border-border-subtle pt-3 dark:border-border-subtle-dark" aria-label="Resolved disputes">
          {resolved.map((d) => (
            <li key={d.id}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">{d.reason}</p>
                <StatusBadge label="Resolved" tone="success" />
              </div>
              {d.resolution && <p className="mt-1 whitespace-pre-wrap text-body-sm text-text-secondary dark:text-text-secondary-dark">{d.resolution}</p>}
              <p className="mt-1 text-caption text-text-secondary dark:text-text-secondary-dark">
                Raised {fmt(d.created_at)}{d.resolved_at ? ` · resolved ${fmt(d.resolved_at)}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
