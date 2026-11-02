"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { Dialog } from "@/components/foundations/Dialog";

export function ChangeRequestForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!description.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/change-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, description: description.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "could not submit change request");
      setOpen(false);
      setDescription("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not submit change request");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>Request a change</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Request a change"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button loading={loading} disabled={!description.trim()} onClick={submit}>Submit</Button>
          </>
        }
      >
        <div className="flex flex-col gap-2">
          <label htmlFor="change-request-description" className="text-label font-medium text-text-primary dark:text-text-primary-dark">
            What would you like changed?
          </label>
          <textarea
            id="change-request-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            autoFocus
            className="rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
          />
          {error && <p role="alert" className="text-caption text-error">{error}</p>}
        </div>
      </Dialog>
    </>
  );
}
