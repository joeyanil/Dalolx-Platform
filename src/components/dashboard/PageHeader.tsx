import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 border-b border-border-subtle pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-border-subtle-dark">
      <div>
        <h1 className="text-h2-sm font-semibold text-text-primary sm:text-h2 dark:text-text-primary-dark">{title}</h1>
        {description && <p className="mt-1 text-body-sm text-text-secondary dark:text-text-secondary-dark">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
