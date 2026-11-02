"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

/**
 * NOT in the supplied source pack (only a usage demo of "../ui/typewriter" was
 * included). Same API as the demo: <Typewriter texts delay baseText />, where
 * `delay` is the pause in SECONDS between phrases.
 *
 * SEO / a11y / CSP:
 *  - SSR and no-JS render the FIRST phrase in full, so the hero always has real text.
 *  - The animated span is aria-hidden; screen readers get one static sentence
 *    listing every phrase (a constantly mutating live region is hostile).
 *  - prefers-reduced-motion => first phrase, no animation.
 * USAGE: hero line "We build …" cycling through real `services` names.
 */
export interface TypewriterProps {
  texts: string[];
  delay?: number;
  baseText?: string;
  typeSpeed?: number;
  eraseSpeed?: number;
  className?: string;
}

export function Typewriter({ texts, delay = 1.6, baseText = "", typeSpeed = 55, eraseSpeed = 28, className }: TypewriterProps) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(texts[0] ?? "");
  const [started, setStarted] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (reduce || texts.length < 2) return;
    setStarted(true);
    let index = 0;
    let cancelled = false;

    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        timer.current = setTimeout(resolve, ms);
      });

    (async () => {
      let current = texts[0] ?? "";
      await wait(delay * 1000);
      while (!cancelled) {
        for (let i = current.length; i >= 0 && !cancelled; i--) {
          setShown(current.slice(0, i));
          await wait(eraseSpeed);
        }
        index = (index + 1) % texts.length;
        current = texts[index] ?? "";
        for (let i = 1; i <= current.length && !cancelled; i++) {
          setShown(current.slice(0, i));
          await wait(typeSpeed);
        }
        await wait(delay * 1000);
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timer.current);
    };
  }, [texts, delay, reduce, typeSpeed, eraseSpeed]);

  return (
    <span className={className}>
      <span className="sr-only">
        {baseText}
        {texts.join(", ")}
      </span>
      <span aria-hidden="true">
        {baseText}
        <span className="whitespace-nowrap">{shown}</span>
        {started && <span className="dalolx-caret" />}
      </span>
    </span>
  );
}
