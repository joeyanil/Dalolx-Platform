"use client";

import { useEffect, useState } from "react";
import { COPY } from "@/content/copy";
import { Reveal } from "./Reveal";
import { SplitHeading } from "./SplitHeading";
import dynamic from "next/dynamic";
import { useMounted } from "@/hooks/useMounted";

const ScrollSplitCard = dynamic(() => import("./source/ScrollSplitCard").then((m) => m.ScrollSplitCard), { ssr: false });

/**
 * "How a project runs" — the honest Dalolx workflow (intake -> quote & contract ->
 * milestones). Desktop with motion allowed: ScrollSplitCard, the pinned scroll-driven
 * split -> flip -> lift sequence. Phones, reduced motion, server HTML and no-JS: the
 * same three steps as plain cards. This is the ONLY pinned section on the site
 * (ui-ux-pro-max: keep pinned sections to 1-2 per page).
 */
const STEP_STYLES = [
  { bgColor: "#16161A", textColor: "#F6F4EF", cls: "bg-[#16161A] text-[#F6F4EF]" },
  { bgColor: "#F26B45", textColor: "#16161A", cls: "bg-[#F26B45] text-[#16161A]" },
  { bgColor: "#F6F4EF", textColor: "#16161A", cls: "bg-[#F6F4EF] text-[#16161A]" },
];
const STEPS = COPY.home.process.steps.map((step, i) => ({ ...step, ...STEP_STYLES[i % STEP_STYLES.length]! }));

function useWideAndMotion() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 768px)");
    const calm = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const update = () => setOk(wide.matches && calm.matches);
    update();
    wide.addEventListener("change", update);
    calm.addEventListener("change", update);
    return () => {
      wide.removeEventListener("change", update);
      calm.removeEventListener("change", update);
    };
  }, []);
  return ok;
}

export function ProcessSection() {
  const mounted = useMounted();
  const rich = useWideAndMotion();

  if (mounted && rich) {
    return (
      <section aria-label="How a project runs" data-tone="blush" className="bg-pub-bg text-pub-text">
        <ScrollSplitCard
          imageSrc="/brand/process-aurora.webp"
          startText={COPY.home.process.startText}
          endText={COPY.home.process.endText}
          cards={STEPS.map((s) => ({
            title: s.title,
            description: s.description,
            bgColor: s.bgColor,
            textColor: s.textColor,
          }))}
        />
      </section>
    );
  }

  return (
    <section aria-labelledby="how-it-runs" data-tone="blush" className="bg-pub-bg py-20 text-pub-text sm:py-24">
      <div className="mx-auto max-w-6xl px-6">
        <SplitHeading as="h2" id="how-it-runs" className="max-w-xl text-3xl font-black tracking-tight sm:text-4xl">
          {COPY.home.process.heading}
        </SplitHeading>
        <Reveal as="ol" className="mt-12 grid gap-10 md:grid-cols-3 md:gap-6">
          {STEPS.map((s, i) => {
            const note = COPY.home.stepNotes[i];
            return (
              <li key={s.n} data-reveal className="relative">
                <div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-pub-border-strong bg-pub-surface text-sm font-bold text-pub-text">{s.n}</span>
                  {i < STEPS.length - 1 && <span aria-hidden="true" className="h-px flex-1 bg-gradient-to-r from-pub-border-strong to-transparent" />}
                </div>
                <h3 className="mt-4 text-2xl font-bold">{s.title}</h3>
                <p className="mt-3 text-body-sm leading-relaxed text-pub-text-2">{s.description}</p>
                {note && (
                  <div className={`process-note mt-5 rounded-2xl border border-pub-border-strong bg-pub-surface p-4 shadow-[0_18px_36px_-22px_rgba(22,22,26,0.35)] ${i === 1 ? "process-note-b" : i === 2 ? "process-note-c" : ""}`}>
                    <p className="text-caption font-semibold text-pub-accent-text">{note.kind}</p>
                    <p className="mt-1 text-body-sm text-pub-text">{note.line}</p>
                  </div>
                )}
              </li>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
}
