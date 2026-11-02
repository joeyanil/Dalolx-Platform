import Link from "next/link";
import { COPY } from "@/content/copy";
import { PUBLIC_NAV } from "./nav";
import { getContactEmails } from "@/lib/site";
import { LogoLockup } from "@/components/brand/Logo";

export function PublicFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#080A0F] text-[#AAB4CC]">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <LogoLockup tone="gradient" className="h-9 w-auto" title="Dalolx" />
          <p className="mt-3 max-w-xs text-sm leading-relaxed">
            {COPY.brand.footerBlurb}
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-col gap-1">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#5CE3FC]">Explore</p>
          {PUBLIC_NAV.map((item) => (
            <Link key={item.href} href={item.href} className="inline-flex min-h-[36px] cursor-pointer items-center text-sm transition-colors hover:text-[#F4F7FC]">
              {item.label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Legal and account" className="flex flex-col gap-1">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#5CE3FC]">Company</p>
          <Link href="/legal" className="inline-flex min-h-[36px] cursor-pointer items-center text-sm transition-colors hover:text-[#F4F7FC]">Legal</Link>
          <Link href="/login" className="inline-flex min-h-[36px] cursor-pointer items-center text-sm transition-colors hover:text-[#F4F7FC]">Client sign in</Link>
          {getContactEmails().map((email) => (
            <a key={email} href={`mailto:${email}`} className="inline-flex min-h-[36px] cursor-pointer items-center break-all text-sm transition-colors hover:text-[#F4F7FC]">{email}</a>
          ))}
        </nav>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-6xl px-6 py-5 text-xs text-[#8793AE]">© {new Date().getFullYear()} Dalolx. All rights reserved.</p>
      </div>
    </footer>
  );
}
