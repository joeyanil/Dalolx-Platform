import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** A way back to the page this one belongs to (e.g. a project page back to the project list). */
  back?: { href: string; label: string };
}

/** The top of every signed-in page: where you are, a line on what it is for, and the main actions. */
export function PageHeader({ title, description, actions, back }: PageHeaderProps) {
  return (
    <div className="clay-rise flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-3 inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-body-sm font-medium text-dash-text-2 hover:text-dash-text">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {back.label}
          </Link>
        )}
        <h1 className="text-3xl font-black leading-tight tracking-tight text-dash-text sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-body text-dash-text-2">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div>}
    </div>
  );
}
