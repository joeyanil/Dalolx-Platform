"use client";
import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

export function DownloadFileButton({ fileId, label }: { fileId: string; label: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/files/${fileId}/download-url`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "could not open file");
      window.open(data.downloadUrl as string, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not open file");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={open}
        disabled={loading}
        className={cn(
          "inline-flex items-center gap-1.5 text-body-sm font-medium text-accent-text underline underline-offset-2 hover:no-underline",
          "dark:text-accent-text-dark",
          loading && "opacity-60"
        )}
      >
        {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Download className="h-3.5 w-3.5" aria-hidden="true" />}
        {label}
      </button>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
    </div>
  );
}
