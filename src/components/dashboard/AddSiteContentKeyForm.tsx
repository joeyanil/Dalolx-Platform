"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/foundations/Button";
import { Input } from "@/components/foundations/Input";
import { cn } from "@/lib/cn";

export function AddSiteContentKeyForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/site-content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, content: value, publish: false }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "could not create this content key");
      }
      setOpen(false);
      setKey("");
      setValue("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not create this content key");
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" aria-hidden="true" /> New content key
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-dashed border-border-subtle p-4 dark:border-border-subtle-dark">
      <Input
        label="Key"
        hint="lowercase letters, numbers, underscores — e.g. about_page_intro"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        placeholder="about_page_intro"
      />
      <textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        rows={6}
        placeholder="Content…"
        className={cn(
          "w-full rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
          "dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
        )}
      />
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" loading={saving} disabled={saving || !key || !value} onClick={create}>
          Create as draft
        </Button>
        <Button size="sm" variant="ghost" disabled={saving} onClick={() => { setOpen(false); setError(null); }}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
