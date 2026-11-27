"use client";

import { ArrowUpRight, PenLine } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  FloatingPanelCloseButton, FloatingPanelContent, FloatingPanelFooter, FloatingPanelForm, FloatingPanelHeader,
  FloatingPanelBody, FloatingPanelLabel, FloatingPanelRoot, FloatingPanelSubmitButton, FloatingPanelTextarea, FloatingPanelTrigger,
} from "./source/FloatingPanel";
import { ensureGsap } from "@/lib/gsap";
import { GSAP_DURATION, GSAP_EASE } from "@/components/foundations/motion/motion";

/**
 * Site-wide "Quick brief" (FloatingPanel). It captures a few sentences and hands them
 * to /contact as ?brief=… where the real intake form pre-fills — so this widget never
 * pretends to submit anything itself. Appears after the visitor has scrolled a screen,
 * is hidden on /contact (where the full form already is), and sits above the iOS home bar.
 */
export function QuickBriefPanel() {
  const pathname = usePathname();
  const router = useRouter();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    const onScroll = () => setArmed(window.scrollY > window.innerHeight * 0.8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !armed) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const gsap = ensureGsap();
    const tween = gsap.from(el, { opacity: 0, y: 24, scale: 0.92, duration: GSAP_DURATION.base, ease: GSAP_EASE.emphasis });
    return () => {
      tween.kill();
    };
  }, [armed]);

  if (pathname.startsWith("/contact") || !armed) return null;

  return (
    <div ref={wrapRef} className="fixed bottom-[calc(max(1rem,env(safe-area-inset-bottom))+5.25rem)] right-4 z-30 md:bottom-[max(1rem,env(safe-area-inset-bottom))]">
      <FloatingPanelRoot>
        <FloatingPanelTrigger title="Quick project brief">
          <PenLine className="h-4 w-4 text-[#F26B45]" aria-hidden="true" />
          <span>Quick brief</span>
        </FloatingPanelTrigger>
        <FloatingPanelContent className="w-[19rem] sm:w-80">
          <FloatingPanelForm onSubmit={(note) => router.push(`/contact?brief=${encodeURIComponent(note.slice(0, 600))}`)}>
            <FloatingPanelHeader>Tell us what you want to build</FloatingPanelHeader>
            <FloatingPanelBody>
              <FloatingPanelLabel htmlFor="quick-brief-note">A few sentences is plenty</FloatingPanelLabel>
              <FloatingPanelTextarea id="quick-brief-note" placeholder="e.g. A booking platform for our clinics…" />
            </FloatingPanelBody>
            <FloatingPanelFooter>
              <FloatingPanelCloseButton />
              <FloatingPanelSubmitButton>
                Continue <ArrowUpRight className="ml-1 h-4 w-4" aria-hidden="true" />
              </FloatingPanelSubmitButton>
            </FloatingPanelFooter>
          </FloatingPanelForm>
        </FloatingPanelContent>
      </FloatingPanelRoot>
    </div>
  );
}
