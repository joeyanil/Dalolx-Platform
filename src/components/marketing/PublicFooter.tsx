import Link from "next/link";
import { COPY } from "@/content/copy";
import { getFooterNav } from "./nav";
import { getContactEmails } from "@/lib/site";
import { LogoLockup } from "@/components/brand/Logo";

export function PublicFooter({ hasWork = false }: { hasWork?: boolean }) {
  return (
    <footer className="pub-ink rounded-t-[32px] border-t border-white/10 bg-[#0F0F12] text-[#B9B7B0] sm:rounded-t-[44px]">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <LogoLockup tone="light" className="text-3xl" title="Dalolx" />
          <p className="mt-3 max-w-xs text-sm leading-relaxed">
            {COPY.brand.footerBlurb}
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-col gap-1">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#F26B45]">Explore</p>
          {getFooterNav(hasWork).map((item) => (
            <Link key={item.href} href={item.href} className="inline-flex min-h-[44px] cursor-pointer items-center text-sm transition-colors hover:text-[#F6F4EF]">
              {item.label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Legal and account" className="flex flex-col gap-1">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#F26B45]">Company</p>
          <Link href="/legal" className="inline-flex min-h-[44px] cursor-pointer items-center text-sm transition-colors hover:text-[#F6F4EF]">Legal</Link>
          <Link href="/login" className="inline-flex min-h-[44px] cursor-pointer items-center text-sm transition-colors hover:text-[#F6F4EF]">Client sign in</Link>
          {getContactEmails().map((email) => (
            <a key={email} href={`mailto:${email}`} className="inline-flex min-h-[44px] cursor-pointer items-center break-all text-sm transition-colors hover:text-[#F6F4EF]">{email}</a>
          ))}
        </nav>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-6xl px-6 pb-[calc(1.25rem+env(safe-area-inset-bottom)+5.5rem)] pt-5 text-xs text-[#9A9892] md:pb-5">© {new Date().getFullYear()} Dalolx. All rights reserved.</p>
      </div>
    </footer>
  );
}
