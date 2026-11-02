import Link from "next/link";
import { LogoLockup } from "@/components/brand/Logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 py-12 dark:bg-background-dark">
      <Link href="/" className="mb-8" aria-label="Dalolx home">
        <LogoLockup className="h-8 w-auto" />
      </Link>
      <div className="w-full max-w-sm">{children}</div>
    </div>
  );
}

// Phase 9 (10_PUBLIC_SITE §1): authenticated and auth-flow surfaces are never indexable.
export const metadata = { robots: { index: false, follow: false } };

// Phase 10: these pages sit under the STRICT nonce CSP (middleware.ts). A pre-built page cannot carry
// a fresh per-request nonce, so they must render on demand.
export const dynamic = "force-dynamic";
