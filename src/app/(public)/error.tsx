"use client";

import Link from "next/link";
import { useEffect } from "react";

// Generic public 500 (10_PUBLIC_SITE §6): no stack, no internals — a way forward only.
export default function PublicError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[public-site] render error", error.digest ?? "", error.message);
  }, [error]);
  return (
    <div className="mx-auto max-w-xl px-6 py-24 text-center">
      <h1 className="text-h1-sm font-semibold text-pub-text">Something went wrong on our side.</h1>
      <p className="mt-4 text-body text-pub-text-2">Please try again. If it keeps happening, let us know and we&apos;ll sort it out.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={reset} className="inline-flex min-h-[48px] cursor-pointer items-center rounded-full bg-pub-action px-6 font-medium text-pub-on-action hover:bg-pub-action-hover">Try again</button>
        <Link href="/" className="inline-flex min-h-[48px] cursor-pointer items-center rounded-full border border-pub-border-strong px-6 font-medium text-pub-text">Go home</Link>
      </div>
    </div>
  );
}
