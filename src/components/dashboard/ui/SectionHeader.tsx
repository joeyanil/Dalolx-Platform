import Link from "next/link";
import type { ReactNode } from "react";

export function SectionHeader({ title, hint, href, linkLabel = "View all", action }: { title: string; hint?: string; href?: string; linkLabel?: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex min-h-[44px] items-center justify-between gap-3">
      <div>
        <h2 className="text-h4 font-semibold text-dash-text">{title}</h2>
        {hint && <p className="text-caption text-dash-text-3">{hint}</p>}
      </div>
      {action ?? (href && <Link href={href} className="inline-flex min-h-[44px] cursor-pointer items-center text-body-sm font-semibold text-dash-accent hover:underline">{linkLabel}</Link>)}
    </div>
  );
}
