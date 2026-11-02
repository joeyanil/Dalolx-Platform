import type { Metadata } from "next";
import Link from "next/link";
import { COPY } from "@/content/copy";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <PublicHeader />
      <main id="main" className="flex flex-1 items-center bg-[#080A0F] text-[#F4F7FC]">
        <div className="mx-auto max-w-2xl px-6 py-24 text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.26em] text-[#5CE3FC]">404</p>
          <h1 className="mt-4 text-4xl font-black tracking-tight sm:text-6xl">{COPY.notFound.heading}</h1>
          <p className="mx-auto mt-5 max-w-md text-[#AAB4CC]">{COPY.notFound.body}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/" className="inline-flex min-h-[48px] cursor-pointer items-center rounded-full bg-[#5CE3FC] px-6 font-semibold text-[#0B0E17]">Home</Link>
            <Link href="/services" className="inline-flex min-h-[48px] cursor-pointer items-center rounded-full border border-white/20 px-6 font-medium">Services</Link>
            <Link href="/contact" className="inline-flex min-h-[48px] cursor-pointer items-center rounded-full border border-white/20 px-6 font-medium">Contact</Link>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
