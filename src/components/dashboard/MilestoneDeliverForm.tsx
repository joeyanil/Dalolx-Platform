"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/foundations/Button";
import { FileField } from "@/components/forms/FileField";
import { useFileUpload } from "@/hooks/useFileUpload";

export function MilestoneDeliverForm({ milestoneId }: { milestoneId: string }) {
  const router = useRouter();
  const { upload, uploading } = useFileUpload();
  const [files, setFiles] = useState<(File | null)[]>([null]);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      const toUpload = files.filter((f): f is File => f !== null);
      const fileIds: string[] = [];
      for (const file of toUpload) {
        const result = await upload(file, "milestone_deliverable");
        if (!result) throw new Error("One of your files didn't upload. Please try again.");
        fileIds.push(result.fileId);
      }

      const res = await fetch(`/api/milestones/${milestoneId}/deliver`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileIds, notes: notes.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "could not mark milestone as delivered");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not mark milestone as delivered");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-dash-line p-4 ">
      <p className="text-body-sm font-medium text-dash-text">Deliver this milestone</p>
      {files.map((file, i) => (
        <FileField
          key={i}
          label={i === 0 ? "Deliverable file" : `Deliverable file ${i + 1}`}
          accept="application/pdf,application/zip,image/png,image/jpeg"
          selectedFileName={file?.name ?? null}
          uploading={uploading}
          onSelect={(f) => setFiles((prev) => prev.map((existing, idx) => (idx === i ? f : existing)))}
          onClear={() => setFiles((prev) => prev.map((existing, idx) => (idx === i ? null : existing)))}
        />
      ))}
      <button
        type="button"
        onClick={() => setFiles((prev) => [...prev, null])}
        className="inline-flex min-h-[44px] w-fit items-center gap-1.5 active:scale-95 transition-transform text-body-sm font-medium text-dash-accent hover:underline "
      >
        <Plus className="h-3.5 w-3.5" /> Add another file
      </button>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`notes-${milestoneId}`} className="text-label font-medium text-dash-text">
          Notes for the client (optional)
        </label>
        <textarea
          id={`notes-${milestoneId}`}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          className="rounded-md border border-dash-line bg-dash-card px-3 py-2 text-body-sm text-dash-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dash-accent "
        />
      </div>

      {error && <p role="alert" className="text-caption text-dash-crit">{error}</p>}
      <div className="flex justify-end">
        <Button size="sm" loading={submitting || uploading} onClick={submit}>Mark as delivered</Button>
      </div>
    </div>
  );
}
