import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { LogoLockup, LogoMark } from "@/components/brand/Logo";
import { PublicThemeShell } from "@/components/marketing/ThemeProvider";

/**
 * Every sign-in screen shares this frame: the site's dark world, a way back to the site, and (on wide screens)
 * a quiet side panel saying what the account is for. No navigation bars here — signing in is a focused task.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <PublicThemeShell className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="pub-ink relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16" aria-hidden="false">
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,rgba(242,107,69,0.28),transparent_55%),radial-gradient(ellipse_at_90%_100%,rgba(245,166,35,0.16),transparent_50%)]" />
        <LogoMark aria-hidden="true" className="pointer-events-none absolute -bottom-24 -right-24 h-[30rem] w-[30rem] opacity-[0.07]" />
        <Link href="/" className="relative inline-flex min-h-[44px] items-center w-fit cursor-pointer rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pub-accent" aria-label="Dalolx home">
          <LogoLockup tone="light" className="text-3xl" />
        </Link>
        <div className="relative max-w-md">
          <p className="text-3xl font-black leading-tight tracking-tight text-pub-text xl:text-4xl">Your project, in one place.</p>
          <p className="mt-4 text-body text-pub-text-2">
            Messages, files, milestones and status all sit in one thread, the same dashboard our team works from.
          </p>
          <ul className="mt-8 space-y-3 text-body-sm text-pub-text-2">
            {["Approve each milestone or ask for changes", "Send payment proof and see it verified", "Message the team without chasing emails"].map((t, i) => (
              <li key={t} className={`auth-rise flex items-center gap-3 ${["[animation-delay:150ms]", "[animation-delay:300ms]", "[animation-delay:450ms]"][i]}`}>
                <Check className="h-4 w-4 shrink-0 text-pub-accent" aria-hidden="true" /> {t}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <div className="flex min-h-dvh flex-col px-6 py-6 sm:px-10 lg:min-h-0">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full pr-3 text-body-sm font-medium text-pub-text-2 transition-colors hover:text-pub-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pub-accent"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to site
          </Link>
          <Link href="/" className="inline-flex min-h-[44px] items-center cursor-pointer lg:hidden" aria-label="Dalolx home">
            <LogoLockup tone="dark" className="text-2xl" />
          </Link>
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">{children}</div>
      </div>
    </PublicThemeShell>
  );
}

// Phase 9 (10_PUBLIC_SITE §1): authenticated and auth-flow surfaces are never indexable.
export const metadata = { robots: { index: false, follow: false } };

// Phase 10: these pages sit under the STRICT nonce CSP (middleware.ts). A pre-built page cannot carry
// a fresh per-request nonce, so they must render on demand.
export const dynamic = "force-dynamic";
