"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { suggestSlug } from "@/validation/portfolio";

const FIELD =
  "min-h-[44px] rounded-xl border border-dash-line bg-dash-card px-3 py-2 text-body-sm text-dash-text placeholder:text-dash-text-3 transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dash-accent ";
const LABEL = "text-body-sm font-medium text-dash-text";
const HINT = "text-caption text-dash-text-2";

export interface CaseStudyInitial {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  description: string | null;
  visibility: "public" | "private";
  sourceProjectId: string | null;
}

/**
 * Founder/owner: create or edit a case study (plain text only — shown escaped on the public site). The slug is suggested live
 * from the title until the founder edits it. Publishing needs the "real delivered work" confirmation; saving text edits to an
 * already-public study does not ask again (visibility is only sent when it changes).
 */
export function CaseStudyForm({ initial, completedProjects }: { initial?: CaseStudyInitial; completedProjects: { id: string; title: string }[] }) {
  const router = useRouter();
  const editing = !!initial;
  const [title, setTitle] = useState(initial?.title ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(editing);
  const [summary, setSummary] = useState(initial?.summary ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [sourceProjectId, setSourceProjectId] = useState(initial?.sourceProjectId ?? "");
  const [publish, setPublish] = useState(initial?.visibility === "public");
  const [confirmedReal, setConfirmedReal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const wasPublic = initial?.visibility === "public";
  const visibilityChanged = publish !== wasPublic;
  const needsConfirm = publish && (!editing || visibilityChanged);
  const titleLen = title.trim().length;
  const valid =
    titleLen >= 3 && titleLen <= 120 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 3 && slug.length <= 80 &&
    summary.trim().length <= 300 && description.trim().length <= 6000 &&
    (!needsConfirm || confirmedReal);

  function onTitle(v: string) {
    setTitle(v);
    if (!slugTouched) setSlug(suggestSlug(v));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || loading) return;
    setLoading(true);
    setError(null);
    setSaved(false);
    const body: Record<string, unknown> = {
      title, slug, summary, description, sourceProjectId: sourceProjectId || null,
    };
    if (!editing) body.visibility = publish ? "public" : "private";
    else if (visibilityChanged) body.visibility = publish ? "public" : "private";
    if (needsConfirm) body.confirmedReal = true;
    try {
      const res = await fetch(editing ? `/api/portfolio-projects/${initial!.id}` : "/api/portfolio-projects", {
        method: editing ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Could not save the case study. Please try again.");
        return;
      }
      if (editing) {
        setSaved(true);
        setConfirmedReal(false);
        router.refresh();
      } else {
        router.push(`/team/portfolio/${data.id}`);
      }
    } catch {
      setError("Could not save the case study. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-2xl flex-col gap-4" aria-label={editing ? "Edit case study" : "New case study"}>
      <div className="flex flex-col gap-1">
        <label htmlFor="cs-title" className={LABEL}>Title</label>
        <input id="cs-title" required minLength={3} maxLength={120} value={title} onChange={(e) => onTitle(e.target.value)} placeholder="e.g. Ordering app for a Bole bakery" className={FIELD} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="cs-slug" className={LABEL}>Web address (slug)</label>
        <input id="cs-slug" required minLength={3} maxLength={80} value={slug} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase()); }} aria-describedby="cs-slug-hint" placeholder="filled in from the title" className={FIELD} />
        <span id="cs-slug-hint" className={HINT}>/portfolio/{slug || "…"}, lowercase letters, numbers and single hyphens.</span>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="cs-summary" className={LABEL}>Summary</label>
        <textarea id="cs-summary" rows={3} maxLength={300} value={summary} onChange={(e) => setSummary(e.target.value)} aria-describedby="cs-summary-count" placeholder="One or two sentences a visitor reads first." className={FIELD} />
        <span id="cs-summary-count" className={HINT}>{summary.trim().length}/300</span>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="cs-description" className={LABEL}>Description</label>
        <textarea id="cs-description" rows={10} maxLength={6000} value={description} onChange={(e) => setDescription(e.target.value)} aria-describedby="cs-description-count" placeholder="What the client needed, what we built, and what changed for them." className={FIELD} />
        <span id="cs-description-count" className={HINT}>{description.trim().length}/6000, plain text; a blank line starts a new paragraph.</span>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="cs-source" className={LABEL}>Source project (optional)</label>
        <select id="cs-source" value={sourceProjectId} onChange={(e) => setSourceProjectId(e.target.value)} className={FIELD}>
          <option value="">None</option>
          {completedProjects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
        <span className={HINT}>{completedProjects.length === 0 ? "No project is marked completed yet, so there is nothing to link. You can still write the case study." : "Only completed projects can be linked."}</span>
      </div>

      <fieldset className="clay-soft flex flex-col gap-2 rounded-2xl border border-dash-line p-4">
        <legend className={LABEL}>Visibility</legend>
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={publish} onChange={(e) => { setPublish(e.target.checked); setConfirmedReal(false); }} className="mt-1" />
          <span className="text-body-sm text-dash-text">Show this case study on the public website</span>
        </label>
        {needsConfirm && (
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={confirmedReal} onChange={(e) => setConfirmedReal(e.target.checked)} className="mt-1" />
            <span className="text-body-sm text-dash-text">This describes real delivered work and the client agrees to it being shown.</span>
          </label>
        )}
        {!publish && <p className={HINT}>Private: only founders can see it.</p>}
      </fieldset>

      {error && <p role="alert" className="text-caption text-dash-crit">{error}</p>}
      {saved && <p role="status" className="clay-rise text-body-sm font-medium text-dash-good">Saved.</p>}
      <div>
        <Button type="submit" loading={loading} disabled={loading || !valid}>
          {editing ? (visibilityChanged && publish ? "Save and publish" : "Save changes") : publish ? "Create and publish" : "Create case study"}
        </Button>
      </div>
    </form>
  );
}
