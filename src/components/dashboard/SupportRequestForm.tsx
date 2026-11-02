"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { CATEGORY_LABEL } from "@/domain/support/labels";
import { SUPPORT_CATEGORIES } from "@/validation/support";

const FIELD =
  "rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark";
const LABEL = "text-body-sm font-medium text-text-primary dark:text-text-primary-dark";
const HINT = "text-caption text-text-secondary dark:text-text-secondary-dark";

/** Client: one message to the Dalolx team. The organization is never sent — the server derives it from the project or the membership. */
export function SupportRequestForm({ projects }: { projects: { id: string; title: string }[] }) {
  const router = useRouter();
  const [category, setCategory] = useState<(typeof SUPPORT_CATEGORIES)[number]>("project");
  const [projectId, setProjectId] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const subjectLen = subject.trim().length;
  const bodyLen = body.trim().length;
  const valid = subjectLen >= 3 && subjectLen <= 120 && bodyLen >= 10 && bodyLen <= 2000;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || loading) return;
    setLoading(true);
    setError(null);
    setSent(false);
    try {
      const res = await fetch("/api/support-requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ category, subject, body, ...(projectId ? { projectId } : {}) }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(typeof data.error === "string" ? data.error : "Could not send your request. Please try again.");
        return;
      }
      setSubject("");
      setBody("");
      setProjectId("");
      setSent(true);
      router.refresh();
    } catch {
      setError("Could not send your request. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-3" aria-label="Send a support request">
      <div className="flex flex-col gap-1">
        <label htmlFor="support-category" className={LABEL}>What is it about?</label>
        <select id="support-category" value={category} onChange={(e) => setCategory(e.target.value as typeof category)} className={FIELD}>
          {SUPPORT_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
        </select>
      </div>
      {projects.length > 0 && (
        <div className="flex flex-col gap-1">
          <label htmlFor="support-project" className={LABEL}>Project (optional)</label>
          <select id="support-project" value={projectId} onChange={(e) => setProjectId(e.target.value)} className={FIELD}>
            <option value="">Not about one project</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor="support-subject" className={LABEL}>Subject</label>
        <input id="support-subject" required minLength={3} maxLength={120} value={subject} onChange={(e) => setSubject(e.target.value)} className={FIELD} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="support-body" className={LABEL}>Your message</label>
        <textarea id="support-body" required rows={5} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} aria-describedby="support-body-count" className={FIELD} />
        <span id="support-body-count" className={HINT}>{bodyLen}/2000 (at least 10)</span>
      </div>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
      {sent && <p role="status" className="text-caption text-success">Thank you — we have your request and will reply here.</p>}
      <div><Button type="submit" size="sm" loading={loading} disabled={loading || !valid}>Send request</Button></div>
    </form>
  );
}
