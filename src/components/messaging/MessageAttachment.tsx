"use client";
import { useState } from "react";
import { FileImage, FileText, File as FileIcon, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

interface MessageAttachmentProps {
  fileId: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
}

function formatSize(bytes?: number | null): string | null {
  if (!bytes) return null;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function iconFor(mimeType?: string | null) {
  if (mimeType?.startsWith("image/")) return FileImage;
  if (mimeType === "application/pdf") return FileText;
  return FileIcon;
}

function labelFor(mimeType?: string | null): string {
  if (mimeType?.startsWith("image/")) return "Image";
  if (mimeType === "application/pdf") return "PDF";
  return "Attachment";
}

// 16_DESIGN_SYSTEM.md §5.4: "no direct link, always through the
// presigned-URL request" — the files table has no filename column at all
// (checked directly: 0008_files.sql only ever stored storage_key, category,
// mime_type, size_bytes, checksum; every other file surface in this app —
// payment evidence, deliverables, contracts — has the same limitation and
// shows a generic label the same way), so this shows a category-derived
// label + size rather than an invented filename, and opens the real file
// on click rather than eagerly resolving a download URL for every
// attachment the moment a message list renders.
export function MessageAttachment({ fileId, mimeType, sizeBytes }: MessageAttachmentProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const Icon = loading ? Loader2 : iconFor(mimeType);
  const size = formatSize(sizeBytes);

  async function open() {
    setLoading(true);
    setError(false);
    try {
      const res = await fetch(`/api/files/${fileId}/download-url`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "could not open file");
      window.open(data.downloadUrl as string, "_blank", "noopener,noreferrer");
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={open}
      disabled={loading}
      className={cn(
        "flex items-center gap-2 rounded-md border border-border-subtle bg-background/60 px-2.5 py-1.5 text-left text-caption",
        "hover:bg-background disabled:cursor-wait",
        "dark:border-border-subtle-dark dark:bg-surface-dark-raised dark:hover:bg-surface-dark-raised/70"
      )}
    >
      <Icon className={cn("h-3.5 w-3.5 shrink-0 text-text-tertiary", loading && "animate-spin")} aria-hidden="true" />
      <span className="flex flex-col">
        <span className="font-medium text-text-primary dark:text-text-primary-dark">
          {error ? "Couldn't open — retry" : labelFor(mimeType)}
        </span>
        {size && !error && <span className="text-text-tertiary">{size}</span>}
      </span>
    </button>
  );
}
