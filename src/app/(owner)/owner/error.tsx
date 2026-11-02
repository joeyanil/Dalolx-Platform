"use client";
import { useEffect } from "react";
import { ErrorState } from "@/components/foundations/ErrorState";

export default function OwnerError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-col gap-8">
      <ErrorState message="Something went wrong loading this page." onRetry={reset} />
    </div>
  );
}
