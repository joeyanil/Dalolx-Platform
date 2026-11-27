"use client";

import { Printer } from "lucide-react";

/** Opens the browser's print dialog, which also offers "Save as PDF". Hidden when printing. */
export function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-pub-border-strong px-5 text-body-sm font-semibold text-pub-text transition-colors hover:border-pub-accent/60 print:hidden">
      <Printer className="h-4 w-4" aria-hidden="true" /> {label}
    </button>
  );
}
