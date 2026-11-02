import { Download } from "lucide-react";

/** A plain anchor (not a fetch+blob client component) — the export routes
 *  are same-origin authenticated GETs, so a normal navigation already
 *  carries the session cookie and triggers the browser's own download UI
 *  via Content-Disposition. No client-side JS needed. */
export function ExportCsvLink({ href }: { href: string }) {
  return (
    <a
      href={href}
      className="inline-flex h-9 items-center gap-2 rounded-md border border-border-strong px-3 text-body-sm font-medium text-text-primary hover:bg-background dark:border-border-strong-dark dark:text-text-primary-dark dark:hover:bg-surface-dark-raised"
    >
      <Download className="h-4 w-4" aria-hidden="true" /> Export CSV
    </a>
  );
}
