"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";

const FIELD =
  "rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark";
const LABEL = "text-body-sm font-medium text-text-primary dark:text-text-primary-dark";
const HINT = "text-caption text-text-secondary dark:text-text-secondary-dark";

async function send(url: string, method: "POST" | "PATCH", body: object | undefined, fallback: string): Promise<string | null> {
  try {
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return typeof data.error === "string" ? data.error : fallback;
  } catch {
    return fallback;
  }
}

/** Client: share feedback on a completed project. Consent is optional — unticked feedback stays private to the team. */
export function TestimonialForm({ projectId, defaultName }: { projectId: string; defaultName: string }) {
  const router = useRouter();
  const [quote, setQuote] = useState("");
  const [authorName, setAuthorName] = useState(defaultName);
  const [authorTitle, setAuthorTitle] = useState("");
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = quote.trim().length;
  const valid = trimmed >= 10 && trimmed <= 600 && authorName.trim().length >= 2;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || loading) return;
    setLoading(true);
    setError(null);
    const err = await send("/api/testimonials", "POST", { projectId, quote, authorName, ...(authorTitle.trim() ? { authorTitle } : {}), consent }, "Could not send your feedback. Please try again.");
    setLoading(false);
    if (err) return setError(err);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-3" aria-label="Share your feedback">
      <p className={HINT}>Tell us how the project went. Only the Dalolx team sees this unless you tick the box below.</p>
      <div className="flex flex-col gap-1">
        <label htmlFor="testimonial-quote" className={LABEL}>Your feedback</label>
        <textarea id="testimonial-quote" required rows={4} maxLength={600} value={quote} onChange={(e) => setQuote(e.target.value)} aria-describedby="testimonial-quote-count" className={FIELD} />
        <span id="testimonial-quote-count" className={HINT}>{trimmed}/600 (at least 10)</span>
      </div>
      <label className="flex flex-col gap-1">
        <span className={LABEL}>Your name</span>
        <input required minLength={2} maxLength={80} value={authorName} onChange={(e) => setAuthorName(e.target.value)} className={FIELD} />
      </label>
      <label className="flex flex-col gap-1">
        <span className={LABEL}>Your role (optional)</span>
        <input maxLength={80} value={authorTitle} onChange={(e) => setAuthorTitle(e.target.value)} className={FIELD} />
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
        <span className="text-body-sm text-text-primary dark:text-text-primary-dark">Dalolx may publish this on its website with my name.</span>
      </label>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
      <div><Button type="submit" size="sm" loading={loading} disabled={loading || !valid}>Send feedback</Button></div>
    </form>
  );
}

/** Client: withdraw consent. Immediate; the testimonial becomes private right away. Needs a confirm step. */
export function WithdrawConsentButton({ testimonialId }: { testimonialId: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function withdraw() {
    setLoading(true);
    setError(null);
    const err = await send(`/api/testimonials/${testimonialId}/withdraw`, "POST", undefined, "Could not withdraw your consent. Please try again.");
    setLoading(false);
    if (err) return setError(err);
    setConfirming(false);
    router.refresh();
  }

  if (!confirming) return <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>Withdraw my consent</Button>;
  return (
    <div className="flex flex-col gap-2">
      <p className={HINT}>This takes your feedback off the Dalolx website straight away. The team keeps it privately.</p>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" variant="destructive" loading={loading} disabled={loading} onClick={withdraw}>Yes, withdraw</Button>
        <Button size="sm" variant="ghost" disabled={loading} onClick={() => setConfirming(false)}>Keep it</Button>
      </div>
    </div>
  );
}

/** Client: allow publishing again after a withdrawal. Consent returns; the feedback stays private until a founder publishes it. */
export function GiveConsentButton({ testimonialId }: { testimonialId: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function give() {
    if (loading) return;
    setLoading(true);
    setError(null);
    const err = await send(`/api/testimonials/${testimonialId}/consent`, "POST", undefined, "Could not save your choice. Please try again.");
    setLoading(false);
    if (err) return setError(err);
    setConfirming(false);
    router.refresh();
  }

  if (!confirming) return <Button size="sm" variant="secondary" onClick={() => setConfirming(true)}>Allow publishing again</Button>;
  return (
    <div className="flex flex-col gap-2">
      <p className={HINT}>Dalolx may publish this feedback on its website with your name. It stays private until the team publishes it, and you can withdraw again at any time.</p>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" loading={loading} disabled={loading} onClick={give}>Yes, allow it</Button>
        <Button size="sm" variant="ghost" disabled={loading} onClick={() => setConfirming(false)}>Not now</Button>
      </div>
    </div>
  );
}

/** Founder/owner: publish, unpublish, and edit the wording. The page only renders this for founders; the API enforces it again. */
export function ModerateTestimonialControls({ id, quote, canPublish, canUnpublish }: { id: string; quote: string; canPublish: boolean; canUnpublish: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(quote);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const len = text.trim().length;

  async function run(url: string, method: "POST" | "PATCH", body: object | undefined, fallback: string, done?: () => void) {
    setLoading(true);
    setError(null);
    const err = await send(url, method, body, fallback);
    setLoading(false);
    if (err) return setError(err);
    done?.();
    router.refresh();
  }

  return (
    <div className="mt-3 flex flex-col gap-2">
      {editing ? (
        <form
          aria-label="Edit wording"
          className="flex flex-col gap-2"
          onSubmit={(e) => { e.preventDefault(); if (len >= 10 && len <= 600) void run(`/api/testimonials/${id}`, "PATCH", { quote: text }, "Could not save the wording.", () => setEditing(false)); }}
        >
          <div className="flex flex-col gap-1">
            <label htmlFor={`edit-${id}`} className={LABEL}>Wording (the client is told, and their original is kept)</label>
            <textarea id={`edit-${id}`} required rows={3} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} aria-describedby={`edit-${id}-count`} className={FIELD} />
            <span id={`edit-${id}-count`} className={HINT}>{len}/600 (at least 10)</span>
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={loading} disabled={loading || len < 10 || len > 600}>Save wording</Button>
            <Button type="button" size="sm" variant="ghost" disabled={loading} onClick={() => { setEditing(false); setText(quote); }}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {canPublish && <Button size="sm" loading={loading} disabled={loading} onClick={() => run(`/api/testimonials/${id}/publish`, "POST", undefined, "Could not publish.")}>Publish</Button>}
          {canUnpublish && <Button size="sm" variant="secondary" loading={loading} disabled={loading} onClick={() => run(`/api/testimonials/${id}/unpublish`, "POST", undefined, "Could not unpublish.")}>Unpublish</Button>}
          <Button size="sm" variant="ghost" disabled={loading} onClick={() => setEditing(true)}>Edit wording</Button>
        </div>
      )}
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
    </div>
  );
}
