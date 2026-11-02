"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { cn } from "@/lib/cn";
import { LEGAL_DOCS } from "@/lib/public-content";

interface Props {
  contentKey: string;
  initialContent: string;
  published: boolean;
}

export function SiteContentEditor({ contentKey, initialContent, published }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(initialContent);
  const [publish, setPublish] = useState(published);
  const [material, setMaterial] = useState(false);
  const isLegal = LEGAL_DOCS.some((d) => d.key === contentKey);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/site-content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: contentKey, content: value, publish, material: isLegal && publish && material }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "could not save this content");
      }
      setEditing(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not save this content");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
        Edit
      </Button>
    );
  }

  return (
    <div className="flex w-full flex-col gap-3">
      <textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        rows={10}
        className={cn(
          "w-full rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
          "dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
        )}
      />
      <label className="flex w-fit items-center gap-2 text-body-sm text-text-secondary dark:text-text-secondary-dark">
        <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} className="h-4 w-4 rounded border-border-strong" />
        Publish this version immediately
      </label>
      {isLegal && publish && (
        <label className="flex w-fit items-start gap-2 text-body-sm text-text-secondary dark:text-text-secondary-dark">
          <input type="checkbox" checked={material} onChange={(e) => setMaterial(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-border-strong" />
          <span>
            This is a <strong>material change</strong>: everyone who already accepted must accept again.
            <span className="block text-caption text-text-tertiary">
              Tick it for changes to rights or obligations (e.g. new refund rules). Leave it off for typos and wording fixes.
              Published versions can never be edited afterwards, only replaced by a new version.
            </span>
          </span>
        </label>
      )}
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" loading={saving} disabled={saving} onClick={save}>
          Save {publish ? "& publish" : "as draft"}
        </Button>
        <Button size="sm" variant="ghost" disabled={saving} onClick={() => { setEditing(false); setValue(initialContent); setPublish(published); setMaterial(false); setError(null); }}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
