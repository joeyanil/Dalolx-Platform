import type { Metadata } from "next";
import Link from "next/link";
import { COPY } from "@/content/copy";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PublicThemeShell } from "@/components/marketing/ThemeProvider";
import { hasPublicWork } from "@/server/public/content";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };

export default async function NotFound() {
  const hasWork = await hasPublicWork();
  return (
    <PublicThemeShell className="flex min-h-dvh flex-col">
      <PublicHeader hasWork={hasWork} />
      <main id="main" className="flex flex-1 items-center bg-[#0F0F12] text-[#F6F4EF]">
        <div className="mx-auto max-w-2xl px-6 py-24 text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.26em] text-[#F26B45]">404</p>
          <h1 className="mt-4 text-4xl font-black tracking-tight sm:text-6xl">{COPY.notFound.heading}</h1>
          <p className="mx-auto mt-5 max-w-md text-[#B9B7B0]">{COPY.notFound.body}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/" className="inline-flex min-h-[48px] cursor-pointer items-center rounded-full bg-[#F26B45] px-6 font-semibold text-[#16161A]">Home</Link>
            <Link href="/services" className="inline-flex min-h-[48px] cursor-pointer items-center rounded-full border border-white/20 px-6 font-medium">Services</Link>
            <Link href="/contact" className="inline-flex min-h-[48px] cursor-pointer items-center rounded-full border border-white/20 px-6 font-medium">Contact</Link>
          </div>
        </div>
      </main>
      <PublicFooter hasWork={hasWork} />
    </PublicThemeShell>
  );
}
