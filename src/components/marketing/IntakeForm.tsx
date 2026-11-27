"use client";

import { CheckCircle2 } from "lucide-react";
import { useRef, useState } from "react";
import SlideCommit from "./source/SlideCommit";
import { TurnstileWidget } from "./TurnstileWidget";
import { useIsoLayoutEffect } from "@/hooks/useMounted";
import { ensureGsap, whenMotionAllowed } from "@/lib/gsap";
import { GSAP_DURATION, GSAP_EASE } from "@/components/foundations/motion/motion";

/**
 * Public project brief. POSTs to the existing unauthenticated intake route
 * (POST /api/projects -> organisation + contact + project + requirements) — no new
 * backend. Submit control = SlideCommit (slide to send). Because dragging must never
 * be the ONLY way to act (WCAG 2.2 SC 2.5.7), a plain "send with a tap" button does
 * the same thing. A hidden honeypot field ("website") is dropped server-side.
 */
type Fields = {
  organizationName: string; contactName: string; contactEmail: string;
  title: string; description: string; commercialModel: string; deliveryModel: string; expectedTimeline: string;
};

const COMMERCIAL = [
  { value: "custom_quote", label: "I'd like a custom quote" },
  { value: "fixed_project", label: "A fixed-scope project" },
  { value: "hourly_consulting", label: "Hourly consulting" },
  { value: "retainer", label: "An ongoing retainer" },
];
const DELIVERY = [
  { value: "hybrid", label: "Not sure yet, let's talk it through" },
  { value: "build_and_handoff", label: "Build it, then hand it over" },
  { value: "build_and_manage", label: "Build it and keep managing it" },
];

const STARTERS = ["We need a website for our business.", "We need a mobile app.", "We need an internal tool for our team.", "We need a security review."];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(f: Fields): Partial<Record<keyof Fields, string>> {
  const e: Partial<Record<keyof Fields, string>> = {};
  if (!f.organizationName.trim()) e.organizationName = "Tell us who this is for.";
  if (!f.contactName.trim()) e.contactName = "Please add your name.";
  if (!EMAIL_RE.test(f.contactEmail.trim())) e.contactEmail = "Enter a valid email so we can reply.";
  if (!f.title.trim()) e.title = "Give the project a short name.";
  if (f.description.trim().length < 20) e.description = "A couple of sentences (at least 20 characters) helps us respond well.";
  return e;
}

const inputCls =
  "min-h-[48px] w-full rounded-lg border border-pub-border-strong bg-pub-surface px-4 py-3 text-base text-pub-text placeholder:text-pub-text-3 focus:border-pub-accent focus:outline-none focus:ring-2 focus:ring-pub-accent/30 aria-[invalid=true]:border-pub-error";

function Field({ id, label, error, children, hint }: { id: string; label: string; error?: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-label font-medium text-pub-text">{label}</label>
      {children}
      {hint && !error && <p id={`${id}-hint`} className="mt-1.5 text-caption text-pub-text-3">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-caption text-pub-error">{error}</p>}
    </div>
  );
}

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

export function IntakeForm({ initialBrief = "" }: { initialBrief?: string }) {
  const [f, setF] = useState<Fields>({
    organizationName: "", contactName: "", contactEmail: "", title: "", description: initialBrief,
    commercialModel: "custom_quote", deliveryModel: "hybrid", expectedTimeline: "",
  });
  const [touched, setTouched] = useState<Partial<Record<keyof Fields, boolean>>>({});
  const [honeypot, setHoneypot] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState("");
  const [humanToken, setHumanToken] = useState<string | null>(null);
  const [humanReset, setHumanReset] = useState(0);
  const successRef = useRef<HTMLDivElement>(null);

  const errors = validate(f);
  const humanOk = !TURNSTILE_SITE_KEY || humanToken !== null;
  const valid = Object.keys(errors).length === 0 && humanOk;
  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF((prev) => ({ ...prev, [k]: e.target.value }));
  const blur = (k: keyof Fields) => () => setTouched((t) => ({ ...t, [k]: true }));
  const err = (k: keyof Fields) => (touched[k] ? errors[k] : undefined);

  async function submit() {
    if (!valid || busy) throw new Error("form incomplete");
    setBusy(true);
    setServerError("");
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationName: f.organizationName.trim(),
          contactName: f.contactName.trim(),
          contactEmail: f.contactEmail.trim(),
          title: f.title.trim(),
          description: f.description.trim(),
          commercialModel: f.commercialModel,
          deliveryModel: f.deliveryModel,
          ...(f.expectedTimeline.trim() ? { expectedTimeline: f.expectedTimeline.trim() } : {}),
          website: honeypot,
          ...(TURNSTILE_SITE_KEY ? { turnstileToken: humanToken } : {}),
        }),
      });
      if (!res.ok) {
        setServerError(
          res.status === 429
            ? "You've sent a few requests today already. Please try again tomorrow, or email us."
            : res.status === 403
              ? "We couldn't confirm you're human. Please complete the check and try again."
              : "We couldn't send that just now. Please try again in a moment.",
        );
        if (TURNSTILE_SITE_KEY) setHumanReset((n) => n + 1); // tokens are single-use
        throw new Error(`intake failed: ${res.status}`);
      }
    } finally {
      setBusy(false);
    }
  }

  useIsoLayoutEffect(() => {
    const el = successRef.current;
    if (!sent || !el) return;
    const gsap = ensureGsap();
    const stop = whenMotionAllowed(() => {
      const ctx = gsap.context(() => {
        gsap.from(el.querySelectorAll("[data-pop]"), { opacity: 0, y: 18, scale: 0.94, duration: GSAP_DURATION.base, ease: GSAP_EASE.emphasis, stagger: 0.12 });
      }, el);
      return () => ctx.revert();
    });
    el.focus();
    return stop;
  }, [sent]);

  if (sent) {
    return (
      <div ref={successRef} tabIndex={-1} role="status" className="rounded-2xl border border-pub-border bg-pub-surface p-8 text-center outline-none">
        <CheckCircle2 data-pop className="mx-auto h-12 w-12 text-pub-success" aria-hidden="true" />
        <h2 data-pop className="mt-4 text-h3 font-semibold text-pub-text">Request received</h2>
        <p data-pop className="mx-auto mt-3 max-w-sm text-body text-pub-text-2">
          Thank you, {f.contactName.split(" ")[0]}. We&apos;ll read your brief and come back to you at <strong className="font-medium text-pub-text">{f.contactEmail}</strong>.
        </p>
        <ol data-pop className="mx-auto mt-6 max-w-sm space-y-2 text-left text-body-sm text-pub-text-2">
          <li>1. A person reads your brief.</li>
          <li>2. We reply with questions or a first idea of scope.</li>
          <li>3. If it fits, you get a quote and a contract to read before any work starts.</li>
        </ol>
        <a data-pop href="/register" className="mt-6 inline-flex min-h-[44px] cursor-pointer items-center rounded-full bg-pub-action px-6 text-label font-semibold text-pub-on-action transition-transform duration-150 hover:-translate-y-0.5 active:scale-95">Create an account to follow it</a>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTouched({ organizationName: true, contactName: true, contactEmail: true, title: true, description: true });
      }}
      className="space-y-5 rounded-2xl border border-pub-border bg-pub-surface p-6 sm:p-8"
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="organizationName" label="Company or organisation" error={err("organizationName")}>
          <input id="organizationName" name="organizationName" autoComplete="organization" className={inputCls} value={f.organizationName} onChange={set("organizationName")} onBlur={blur("organizationName")} aria-invalid={!!err("organizationName")} aria-describedby={err("organizationName") ? "organizationName-error" : undefined} />
        </Field>
        <Field id="contactName" label="Your name" error={err("contactName")}>
          <input id="contactName" name="contactName" autoComplete="name" className={inputCls} value={f.contactName} onChange={set("contactName")} onBlur={blur("contactName")} aria-invalid={!!err("contactName")} aria-describedby={err("contactName") ? "contactName-error" : undefined} />
        </Field>
      </div>
      <Field id="contactEmail" label="Email" error={err("contactEmail")}>
        <input id="contactEmail" name="contactEmail" type="email" inputMode="email" autoComplete="email" className={inputCls} value={f.contactEmail} onChange={set("contactEmail")} onBlur={blur("contactEmail")} aria-invalid={!!err("contactEmail")} aria-describedby={err("contactEmail") ? "contactEmail-error" : undefined} />
      </Field>
      <Field id="title" label="Project name" error={err("title")}>
        <input id="title" name="title" className={inputCls} value={f.title} onChange={set("title")} onBlur={blur("title")} aria-invalid={!!err("title")} aria-describedby={err("title") ? "title-error" : undefined} />
      </Field>
      <Field id="description" label="What do you want to build?" error={err("description")} hint="What it does, who uses it, and anything you already have.">
        <div className="mb-2 flex flex-wrap gap-2" aria-label="Quick starters">
          {STARTERS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => { setF((p) => ({ ...p, description: p.description.trim() ? `${p.description.trim()} ${t}` : t })); document.getElementById("description")?.focus(); }}
              className="min-h-[44px] cursor-pointer rounded-full border border-pub-border-strong px-4 text-caption font-medium text-pub-text-2 transition-[transform,border-color,color] duration-150 hover:border-pub-accent hover:text-pub-text active:scale-95"
            >
              + {t.replace(/\s?$/, "").replace(/:$/, "")}
            </button>
          ))}
        </div>
        <textarea id="description" name="description" rows={5} placeholder="For example: we sell fabric and want customers to see stock and order online." maxLength={5000} className={`${inputCls} resize-y`} value={f.description} onChange={set("description")} onBlur={blur("description")} aria-invalid={!!err("description")} aria-describedby={err("description") ? "description-error" : "description-hint"} />
        <p aria-hidden="true" className="mt-1 text-right text-caption tabular-nums text-pub-text-3">{f.description.trim().length < 20 ? `${20 - f.description.trim().length} more characters to go` : "That's plenty to start with"}</p>
      </Field>
      <div className="grid gap-5 grid-cols-1">
        <Field id="commercialModel" label="How would you like to work?">
          <select id="commercialModel" className={inputCls} value={f.commercialModel} onChange={set("commercialModel")}>
            {COMMERCIAL.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        <Field id="deliveryModel" label="After launch">
          <select id="deliveryModel" className={inputCls} value={f.deliveryModel} onChange={set("deliveryModel")}>
            {DELIVERY.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
      </div>
      <Field id="expectedTimeline" label="Timeline (optional)">
        <input id="expectedTimeline" name="expectedTimeline" maxLength={500} placeholder="e.g. launch before March" className={inputCls} value={f.expectedTimeline} onChange={set("expectedTimeline")} />
      </Field>

      {/* Honeypot — invisible to people and to assistive tech, dropped server-side if filled. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website<input tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} /></label>
      </div>

      {TURNSTILE_SITE_KEY && <TurnstileWidget siteKey={TURNSTILE_SITE_KEY} onToken={setHumanToken} resetSignal={humanReset} theme="dark" />}

      <div className="border-t border-pub-border pt-6">
        <div className="flex flex-col items-start gap-4">
          <SlideCommit
            trackColor="#F26B45"
            handleColor="#16161A"
            label="Slide to send request"
            doneLabel="Request sent"
            errorLabel="Couldn't send. Try again."
            disabled={!valid || busy}
            onConfirm={submit}
            onDone={() => setSent(true)}
          />
          <p aria-live="polite" className="text-caption text-pub-text-3">
            {valid
              ? "Ready. Slide (or focus the slider and press End) to send."
              : Object.keys(errors).length > 0
                ? `${Object.keys(errors).length} required ${Object.keys(errors).length === 1 ? "field is" : "fields are"} still empty. Fill ${Object.keys(errors).length === 1 ? "it" : "them"} in to unlock the slider.`
                : "Complete the security check to unlock the slider."}
          </p>
          <button
            type="button"
            disabled={!valid || busy}
            onClick={() => submit().then(() => setSent(true)).catch(() => undefined)}
            className="inline-flex min-h-[44px] cursor-pointer items-center rounded-full border border-pub-border-strong px-5 text-label font-medium text-pub-text transition-colors hover:border-pub-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            Or send with a tap
          </button>
          {serverError && <p role="alert" className="text-body-sm text-pub-error">{serverError}</p>}
        </div>
      </div>
    </form>
  );
}
