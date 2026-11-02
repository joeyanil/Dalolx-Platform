"use client";
import { useState } from "react";
import { Button } from "@/components/foundations/Button";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser-client";

export function SystemSettingEditor({ settingKey, initialValue }: { settingKey: string; initialValue: string }) {
  const [value, setValue] = useState(initialValue);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSave() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      let parsed: unknown;
      try {
        parsed = JSON.parse(value);
      } catch {
        throw new Error("value must be valid JSON (e.g. 30, \"text\", or {\"a\":1})");
      }
      // system_settings_write RLS (0013) is the entire authorization here —
      // owner-only for is_sensitive rows, founder-or-owner otherwise — a
      // plain user-scoped update, same reasoning as notification
      // preferences and the profile display-name save.
      const supabase = createSupabaseBrowserClient();
      const { error: updateError } = await supabase.from("system_settings").update({ value: parsed }).eq("key", settingKey);
      if (updateError) throw new Error(updateError.message);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex items-start gap-2">
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="h-9 w-48 rounded-md border border-border-subtle bg-surface px-2 font-mono text-caption text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
      />
      <Button size="sm" variant="secondary" loading={saving} onClick={handleSave}>Save</Button>
      {saved && <span className="self-center text-caption text-success">Saved</span>}
      {error && <span className="self-center text-caption text-error">{error}</span>}
    </div>
  );
}
