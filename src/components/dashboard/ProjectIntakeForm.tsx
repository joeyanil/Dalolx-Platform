"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { cn } from "@/lib/cn";

const COMMERCIAL_MODELS = [
  { value: "fixed_project", label: "Fixed-price project", help: "One agreed price for a clearly defined project." },
  { value: "custom_quote", label: "Custom quote", help: "We quote it once we understand what you need." },
  { value: "hourly_consulting", label: "Hourly consulting", help: "You pay for the hours we spend advising or building." },
  { value: "retainer", label: "Retainer", help: "A regular arrangement for ongoing work." },
] as const;

const DELIVERY_MODELS = [
  { value: "build_and_handoff", label: "Build and hand over", help: "We build it, then hand it to your team to run." },
  { value: "build_and_manage", label: "Build and manage", help: "We build it and keep running it for you." },
  { value: "hybrid", label: "A mix of both", help: "We build it, then share the running of it." },
] as const;

type Commercial = (typeof COMMERCIAL_MODELS)[number]["value"];
type Delivery = (typeof DELIVERY_MODELS)[number]["value"];
const IDEAS = ["Company website", "Mobile app", "Internal tool", "Online shop"] as const;
const STEPS = ["The idea", "How we work", "Goal and timing"] as const;
const field = "clay-well h-12 w-full px-4 text-body text-dash-text placeholder:text-dash-text-3 focus:outline-none focus:ring-2 focus:ring-dash-accent";

function Choice<T extends string>({ legend, options, value, onChange, name }: { legend: string; options: readonly { value: T; label: string; help: string }[]; value: T; onChange: (v: T) => void; name: string }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-body-sm font-semibold text-dash-text">{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className={cn("clay-press flex cursor-pointer items-start gap-3 rounded-2xl p-4 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-dash-accent", value === o.value ? "clay-accent" : "clay clay-soft")}>
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="mt-1 h-4 w-4 shrink-0 accent-[rgb(var(--d-accent-ink))]" />
          <span><span className="block text-body-sm font-semibold">{o.label}</span><span className={cn("block text-caption", value === o.value ? "opacity-80" : "text-dash-text-2")}>{o.help}</span></span>
        </label>
      ))}
    </fieldset>
  );
}

export function ProjectIntakeForm({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const draftKey = `dalolx-intake-draft:${organizationId}`;
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [commercialModel, setCommercialModel] = useState<Commercial>("fixed_project");
  const [deliveryModel, setDeliveryModel] = useState<Delivery>("build_and_handoff");
  const [businessGoal, setBusinessGoal] = useState("");
  const [expectedTimeline, setExpectedTimeline] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState(false);
  const loaded = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  // A half-written request survives a closed tab: it is kept on this device only, and cleared once the request is sent.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const d = JSON.parse(raw) as Record<string, string>;
        setTitle(d.title ?? ""); setDescription(d.description ?? ""); setBusinessGoal(d.businessGoal ?? ""); setExpectedTimeline(d.expectedTimeline ?? "");
        if (COMMERCIAL_MODELS.some((m) => m.value === d.commercialModel)) setCommercialModel(d.commercialModel as Commercial);
        if (DELIVERY_MODELS.some((m) => m.value === d.deliveryModel)) setDeliveryModel(d.deliveryModel as Delivery);
        if (d.title || d.description) setDraftNote(true);
      }
    } catch { /* storage unavailable: no draft, nothing else changes */ }
    loaded.current = true;
  }, [draftKey]);
  useEffect(() => {
    if (!loaded.current) return;
    try { localStorage.setItem(draftKey, JSON.stringify({ title, description, commercialModel, deliveryModel, businessGoal, expectedTimeline })); } catch { /* ignore */ }
  }, [draftKey, title, description, commercialModel, deliveryModel, businessGoal, expectedTimeline]);

  const go = (n: number) => { setError(null); setStep(n); requestAnimationFrame(() => heading.current?.focus()); };
  const next = () => {
    if (step === 0 && !title.trim()) { setError("Give your project a name first, even a rough one. You can change it later."); return; }
    go(step + 1);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (step < STEPS.length - 1) { next(); return; }
    if (!title.trim()) { setError("Give the project a name."); setStep(0); return; }
    setSubmitting(true); setError(null);
    try {
      const res = await fetch(`/api/organizations/${organizationId}/projects`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), description: description.trim() || undefined, commercialModel, deliveryModel, businessGoal: businessGoal.trim() || undefined, expectedTimeline: expectedTimeline.trim() || undefined }),
      });
      if (!res.ok) { const data = await res.json().catch(() => ({})); throw new Error(data.error ?? "could not submit your project request"); }
      const data = await res.json();
      try { localStorage.removeItem(draftKey); } catch { /* ignore */ }
      router.push(`/dashboard/projects/${data.projectId}`); router.refresh();
    } catch (err) {
      const m = err instanceof Error ? err.message : "could not submit your project request";
      setError(m.charAt(0).toUpperCase() + m.slice(1) + (/[.!?]$/.test(m) ? "" : "."));
    } finally { setSubmitting(false); }
  }

  return (
    <form onSubmit={submit} method="post" className="flex flex-col gap-7">
      <ol className="flex items-center" aria-label="Steps">
        {STEPS.map((label, i) => (
          <li key={label} className="relative flex flex-1 flex-col items-center text-center" aria-current={i === step ? "step" : undefined}>
            {i > 0 && <span aria-hidden="true" className={cn("absolute right-1/2 top-4 h-[3px] w-full -translate-y-1/2 rounded-full", i <= step ? "bg-dash-accent" : "bg-dash-line")} />}
            <span aria-hidden="true" className={cn("relative z-10 grid h-8 w-8 place-items-center rounded-full text-caption font-bold", i < step ? "bg-dash-accent text-dash-accent-ink" : i === step ? "clay-accent" : "clay-well text-dash-text-3")}>
              {i < step ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
            </span>
            <span className={cn("mt-2 text-caption", i === step ? "font-semibold text-dash-text" : "text-dash-text-3")}>{label}<span className="sr-only">{i < step ? " (done)" : i === step ? " (current)" : ""}</span></span>
          </li>
        ))}
      </ol>
      {draftNote && step === 0 && <p className="text-caption text-dash-text-3">We kept what you wrote last time, on this device.</p>}

      <h2 ref={heading} tabIndex={-1} className="text-h3 font-bold text-dash-text outline-none">
        {step === 0 ? "What do you want to build?" : step === 1 ? "How would you like to work with us?" : "Two last questions, then send it"}
      </h2>

      {step === 0 && (
        <div key="s0" className="clay-rise flex flex-col gap-5">
          <div>
            <label htmlFor="title" className="mb-1.5 block text-body-sm font-semibold text-dash-text">Project name</label>
            <input id="title" name="title" className={field} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Marketing site redesign" maxLength={160} autoFocus />
            <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Quick ideas">
              <span className="text-caption text-dash-text-3">Not sure what to call it?</span>
              {IDEAS.map((idea) => (
                <button key={idea} type="button" onClick={() => setTitle(idea)} className="clay clay-press min-h-[44px] cursor-pointer rounded-full px-4 text-caption font-semibold text-dash-text-2 hover:text-dash-text">{idea}</button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="description" className="mb-1.5 block text-body-sm font-semibold text-dash-text">Tell us about it <span className="font-normal text-dash-text-3">(optional, but it helps us quote faster)</span></label>
            <textarea id="description" className={cn(field, "h-auto min-h-[8rem] py-3")} rows={5} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What it does, who uses it, and anything you already have." />
          </div>
        </div>
      )}

      {step === 1 && (
        <div key="s1" className="clay-rise grid gap-7 lg:grid-cols-2">
          <Choice legend="Engagement type" name="commercialModel" options={COMMERCIAL_MODELS} value={commercialModel} onChange={setCommercialModel} />
          <Choice legend="After it's built" name="deliveryModel" options={DELIVERY_MODELS} value={deliveryModel} onChange={setDeliveryModel} />
        </div>
      )}

      {step === 2 && (
        <div key="s2" className="clay-rise flex flex-col gap-5">
          <div>
            <label htmlFor="businessGoal" className="mb-1.5 block text-body-sm font-semibold text-dash-text">Business goal <span className="font-normal text-dash-text-3">(optional)</span></label>
            <input id="businessGoal" className={field} value={businessGoal} onChange={(e) => setBusinessGoal(e.target.value)} placeholder="What outcome are you hoping for?" />
          </div>
          <div>
            <label htmlFor="expectedTimeline" className="mb-1.5 block text-body-sm font-semibold text-dash-text">Expected timeline <span className="font-normal text-dash-text-3">(optional)</span></label>
            <input id="expectedTimeline" className={field} value={expectedTimeline} onChange={(e) => setExpectedTimeline(e.target.value)} placeholder="e.g. Launch by Q2" />
          </div>
          <dl className="clay-well grid gap-3 p-5 text-body-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
            <dt className="text-dash-text-3">Project</dt><dd className="font-semibold text-dash-text">{title || "-"}</dd>
            <dt className="text-dash-text-3">Engagement</dt><dd className="text-dash-text">{COMMERCIAL_MODELS.find((m) => m.value === commercialModel)?.label}</dd>
            <dt className="text-dash-text-3">After it&apos;s built</dt><dd className="text-dash-text">{DELIVERY_MODELS.find((m) => m.value === deliveryModel)?.label}</dd>
          </dl>
          <p className="text-caption text-dash-text-3">A person reads every request. If it&apos;s a fit, you get a quote and a contract before any work starts. Nothing is charged by sending this.</p>
        </div>
      )}

      {error && <p role="alert" className="auth-shake rounded-xl border border-dash-crit/40 bg-dash-crit/10 px-4 py-3 text-body-sm text-dash-text">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {step > 0 ? (
          <button type="button" onClick={() => go(step - 1)} className="clay clay-press inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full px-6 text-body-sm font-semibold text-dash-text"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Back</button>
        ) : <span />}
        <button type="submit" disabled={submitting} className="clay-accent clay-press inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full px-7 text-body-sm font-semibold disabled:opacity-55">
          {step < STEPS.length - 1 ? <>Continue<ArrowRight className="h-4 w-4" aria-hidden="true" /></> : submitting ? "Sending your request…" : "Send project request"}
        </button>
      </div>
    </form>
  );
}
