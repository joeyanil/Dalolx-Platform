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
  { bgColor: "#0B0E17", textColor: "#F4F7FC", cls: "bg-[#0B0E17] text-[#F4F7FC]" },
  { bgColor: "#5CE3FC", textColor: "#0B0E17", cls: "bg-[#5CE3FC] text-[#0B0E17]" },
  { bgColor: "#F4F7FC", textColor: "#0B0E17", cls: "bg-[#F4F7FC] text-[#0B0E17]" },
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
      <section aria-label="How a project runs" className="bg-[#080A0F] text-[#F4F7FC]">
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
    <section aria-labelledby="how-it-runs" className="bg-[#080A0F] py-20 text-[#F4F7FC] sm:py-24">
      <div className="mx-auto max-w-6xl px-6">
        <SplitHeading as="h2" id="how-it-runs" className="max-w-xl text-3xl font-black tracking-tight sm:text-4xl">
          {COPY.home.process.heading}
        </SplitHeading>
        <Reveal as="ol" className="mt-10 grid gap-4 md:grid-cols-3">
          {STEPS.map((s) => (
            <li key={s.n} data-reveal className={`rounded-2xl p-6 ${s.cls}`}>
              <span className="text-sm font-bold tracking-widest opacity-70">{s.n}</span>
              <h3 className="mt-2 text-2xl font-bold">{s.title}</h3>
              <p className="mt-3 text-sm leading-relaxed opacity-90">{s.description}</p>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
