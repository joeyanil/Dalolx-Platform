"use client";
import { useState } from "react";
import type { FileCategory } from "@/domain/files/categories";

interface UploadOptions {
  organizationId?: string;
  projectId?: string;
}

interface UploadResult {
  fileId: string;
}

// 07_FILE_STORAGE_SPEC.md §1: the browser talks to R2 directly for the PUT —
// this hook is the client half of that three-step flow (presign -> PUT ->
// complete) shared by every upload surface (payment evidence, milestone
// deliverables, message attachments), so each of those doesn't reimplement
// the same fetch sequence with slightly different error handling.
export function useFileUpload() {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File, category: FileCategory, opts?: UploadOptions): Promise<UploadResult | null> {
    setUploading(true);
    setError(null);
    try {
      const urlRes = await fetch("/api/files/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          mimeType: file.type,
          sizeBytes: file.size,
          organizationId: opts?.organizationId,
          projectId: opts?.projectId,
        }),
      });
      const urlData = await urlRes.json().catch(() => ({}));
      if (!urlRes.ok) throw new Error(urlData.error ?? "could not prepare upload");

      const putRes = await fetch(urlData.uploadUrl as string, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!putRes.ok) throw new Error("upload to storage failed — check your connection and try again");

      const completeRes = await fetch(`/api/files/${urlData.fileId}/complete`, { method: "POST" });
      const completeData = await completeRes.json().catch(() => ({}));
      if (!completeRes.ok) throw new Error(completeData.error ?? "could not finalize upload");

      return { fileId: urlData.fileId as string };
    } catch (err) {
      setError(err instanceof Error ? err.message : "upload failed");
      return null;
    } finally {
      setUploading(false);
    }
  }

  return { upload, uploading, error, setError };
}
