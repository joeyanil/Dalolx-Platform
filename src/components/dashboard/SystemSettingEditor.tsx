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
    <div className="flex w-full flex-wrap items-start gap-2 sm:w-auto sm:flex-nowrap">
      <input
        aria-label={`Value for ${settingKey}`}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="h-11 w-full min-w-0 rounded-md sm:w-48 border border-dash-line bg-dash-card px-2 font-mono text-caption text-dash-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dash-accent "
      />
      <Button size="sm" variant="secondary" loading={saving} onClick={handleSave} aria-label={`Save ${settingKey}`}>Save</Button>
      {saved && <span className="self-center text-caption text-dash-good">Saved</span>}
      {error && <span className="self-center text-caption text-dash-crit">{error}</span>}
    </div>
  );
}
