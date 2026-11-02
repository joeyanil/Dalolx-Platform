"use client";
import { useState } from "react";

export function FileDownloadLink({ fileId, children }: { fileId: string; children: React.ReactNode }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function handleClick() {
    setLoading(true);
    setError(false);
    try {
      const res = await fetch(`/api/files/${fileId}/download-url`);
      if (!res.ok) throw new Error("failed");
      const data = await res.json();
      window.location.href = data.downloadUrl;
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      onClick={handleClick}
      disabled={loading}
      className="text-body-sm font-medium text-accent-text underline underline-offset-2 disabled:opacity-50 dark:text-accent-text-dark"
    >
      {error ? "Couldn't get file — retry" : loading ? "Preparing…" : children}
    </button>
  );
}
