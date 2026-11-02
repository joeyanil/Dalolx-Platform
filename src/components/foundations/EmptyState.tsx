import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: ReactNode;
}

// Motion addendum §40: establishes what this area is, why it's empty, and
// what to do next — not a decorative fade-in on a blank page.
export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border-subtle px-6 py-16 text-center dark:border-border-subtle-dark">
      {icon && <div className="text-text-tertiary" aria-hidden="true">{icon}</div>}
      <h3 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">{title}</h3>
      <p className="max-w-sm text-body-sm text-text-secondary dark:text-text-secondary-dark">{description}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
