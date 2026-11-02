"use client";

import dynamic from "next/dynamic";

// Below-the-fold, interaction-only widget: keep motion's layout engine + the panel primitives
// out of the initial bundle. (ssr:false must live in a client component.)
const QuickBriefPanel = dynamic(() => import("./QuickBriefPanel").then((m) => m.QuickBriefPanel), { ssr: false });

export function QuickBriefLoader() {
  return <QuickBriefPanel />;
}
