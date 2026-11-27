import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: ReactNode;
}

/** An empty room that says what this area is, why it is empty, and what to do next (never a bare blank). */
export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  return (
    <div className="clay-well clay-rise flex flex-col items-center justify-center gap-3 rounded-[28px] px-6 py-14 text-center">
      {icon && (
        <div aria-hidden="true" className="clay dash-breathe mb-1 grid h-14 w-14 place-items-center rounded-full text-dash-accent">
          {icon}
        </div>
      )}
      <h3 className="text-h4 font-bold text-dash-text">{title}</h3>
      <p className="max-w-sm text-body-sm text-dash-text-2">{description}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
