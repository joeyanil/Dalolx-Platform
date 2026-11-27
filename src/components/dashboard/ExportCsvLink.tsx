import { Download } from "lucide-react";

/** A plain anchor (not a fetch+blob client component) — the export routes
 *  are same-origin authenticated GETs, so a normal navigation already
 *  carries the session cookie and triggers the browser's own download UI
 *  via Content-Disposition. No client-side JS needed. */
export function ExportCsvLink({ href }: { href: string }) {
  return (
    <a
      href={href}
      className="clay clay-press inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-5 text-body-sm font-semibold text-dash-text"
    >
      <Download className="h-4 w-4" aria-hidden="true" /> Export CSV
    </a>
  );
}
