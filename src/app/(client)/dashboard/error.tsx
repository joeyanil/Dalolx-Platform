"use client";
import { useEffect } from "react";
import { ErrorState } from "@/components/foundations/ErrorState";

// 09_DASHBOARD_UI_SPEC.md §1: "distinguish network/transient errors (retry
// affordance)..." — this boundary catches any unhandled render-time
// exception below /dashboard (including a thrown Supabase query error) and
// gives a retry affordance instead of Next's default crash screen, which
// was the previous behavior everywhere in this app (zero error.tsx files
// existed before this phase). Never renders error.message directly — that
// could be a raw DB/driver string, not a message written for a client to
// read.
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-col gap-8">
      <ErrorState message="Something went wrong loading this page." onRetry={reset} />
    </div>
  );
}
