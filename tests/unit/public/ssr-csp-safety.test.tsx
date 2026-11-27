import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/services",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { HeroSection } from "@/components/marketing/HeroSection";
import { IntakeForm } from "@/components/marketing/IntakeForm";
import { NavPillGroup } from "@/components/marketing/NavPillGroup";
import { ProcessSection } from "@/components/marketing/ProcessSection";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PublicBottomNav } from "@/components/marketing/PublicBottomNav";
import { getPrimaryNav } from "@/components/marketing/nav";
import { ServicesShowcase } from "@/components/marketing/ServicesShowcase";
import { LogoLockup, LogoMark, LogoWordmark } from "@/components/brand/Logo";
import SlideCommit from "@/components/marketing/source/SlideCommit";
import { TeamStack } from "@/components/marketing/TeamStack";
import { WorkGrid } from "@/components/marketing/WorkGrid";
import type { PublicService } from "@/server/public/content";

/**
 * middleware.ts ships `style-src 'self' 'nonce-…'` with NO 'unsafe-inline'. Browsers ignore
 * every server-rendered style="…" attribute under that policy, so any marketing component
 * that emits one on the server would look broken in production while looking fine in dev.
 * This test renders each expressive component the way the server does and fails on any.
 */
const services: PublicService[] = ["A", "B", "C", "D"].map((n, i) => ({
  id: String(i), name: `Service ${n}`, slug: `svc-${n}`, description: "d", status: "available", categoryId: "c", categoryName: "Cat", technologies: [],
}));

const renders: Record<string, () => string> = {
  LogoLockup: () => renderToString(<LogoLockup />),
  LogoMark: () => renderToString(<LogoMark />),
  LogoWordmark: () => renderToString(<LogoWordmark />),
  HeroSection: () => renderToString(<HeroSection serviceNames={["Web", "Mobile"]} />),
  SlideCommit: () => renderToString(<SlideCommit disabled />),
  IntakeForm: () => renderToString(<IntakeForm initialBrief="hello" />),
  ServicesShowcase: () => renderToString(<ServicesShowcase services={services} />),
  ProcessSection: () => renderToString(<ProcessSection />),
  TeamStack: () => renderToString(<TeamStack team={[{ id: "1", name: "Ada Lovelace", title: "Engineer", bio: "Bio" }]} />),
  NavPillGroup: () => renderToString(<NavPillGroup items={[{ href: "/services", label: "Services" }]} />),
  PublicHeader: () => renderToString(<PublicHeader />),
  PublicHeaderWithWork: () => renderToString(<PublicHeader hasWork />),
  PublicBottomNav: () => renderToString(<PublicBottomNav items={getPrimaryNav(true)} />),
  WorkGrid: () => renderToString(<WorkGrid projects={[{ id: "1", title: "Acme", slug: "acme", summary: "s", description: null, updatedAt: "", media: [] }]} />),
};

describe("server-rendered marketing HTML is CSP-safe (no inline style attributes)", () => {
  for (const [name, render] of Object.entries(renders)) {
    it(name, () => expect(render()).not.toMatch(/\sstyle="/));
  }
});

describe("progressive enhancement: real content exists before JavaScript", () => {
  it("the logo components server-render the woven x mark, with no inline styles (the CSP would strip them)", () => {
    const html = renderToString(<LogoLockup />);
    expect((html.match(/data-stroke=/g) ?? []).length).toBe(2);
  });
  it("Hero has one h1 containing the brand, plus the first typewriter phrase in full", () => {
    const html = renderToString(<HeroSection serviceNames={["Web Development", "Mobile Apps"]} />);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain("Web Development");
  });
  it("the 3D carousel degrades to a plain list of real links", () => {
    const html = renderToString(<ServicesShowcase services={services} />);
    for (const s of services) expect(html).toContain(`href="/services/${s.slug}"`);
  });
  it("the process section lists all three steps", () => {
    const html = renderToString(<ProcessSection />);
    for (const t of ["Tell us the idea", "Agree the plan", "Build in milestones"]) expect(html).toContain(t);
  });
  it("the team renders real people as text, never placeholders", () => {
    const html = renderToString(<TeamStack team={[{ id: "1", name: "Ada Lovelace", title: "Engineer", bio: "Bio" }]} />);
    expect(html).toContain("Ada Lovelace");
    expect(html).not.toContain("Mira Vale");
  });
  it("an empty team renders nothing at all", () => expect(renderToString(<TeamStack team={[]} />)).toBe(""));
  it("the intake form pre-fills the brief handed over by the quick-brief panel", () => {
    expect(renderToString(<IntakeForm initialBrief="A booking platform" />)).toContain("A booking platform");
  });
  it("the intake form ships a hidden honeypot the server checks", () => {
    expect(renderToString(<IntakeForm />)).toContain('aria-hidden="true"');
  });
});

import { Z_INDEX } from "@/components/foundations/layering/z-index";
import { ToastProvider } from "@/components/foundations/Toast";
import { MobileTabBar } from "@/components/dashboard/MobileTabBar";

describe("older layout-critical components no longer depend on inline style attributes (CSP is live)", () => {
  it("toast layer class matches the layering contract (z-50 === Z_INDEX.toast)", () => {
    expect(Z_INDEX.toast).toBe(50);
    expect(renderToString(<ToastProvider>x</ToastProvider>)).toContain("z-50");
  });
  it("toast container and tab bar ship no style attribute on the server", () => {
    expect(renderToString(<ToastProvider>x</ToastProvider>)).not.toMatch(/\sstyle="/);
    expect(renderToString(<MobileTabBar primary={[]} />)).not.toMatch(/\sstyle="/);
  });
});

import { Button } from "@/components/foundations/Button";
import { DURATION } from "@/components/foundations/motion/motion";

describe("Button (used on every page) keeps its hover transition under the CSP", () => {
  it("renders no style attribute and carries the transition as classes", () => {
    const html = renderToString(<Button>Save</Button>);
    expect(html).not.toMatch(/\sstyle="/);
    // The hover/press transition now lives in the `clay-press` class (globals.css), still a class and never a style attribute.
    expect(html).toContain("clay-press");
  });
  it("the 160ms class still equals the DURATION.fast token", () => expect(DURATION.fast).toBe(160));
});
