import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const path = vi.hoisted(() => ({ current: "/services" }));
vi.mock("next/navigation", () => ({
  usePathname: () => path.current,
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { PublicBottomNav } from "@/components/marketing/PublicBottomNav";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { activeNavIndex, getFooterNav, getPrimaryNav } from "@/components/marketing/nav";

describe("main navigation list", () => {
  it("has Home, Services, About, Contact while no project is public", () => {
    expect(getPrimaryNav(false).map((i) => i.id)).toEqual(["home", "services", "about", "contact"]);
  });
  it("adds Work (between Services and About) once a project is public", () => {
    expect(getPrimaryNav(true).map((i) => i.id)).toEqual(["home", "services", "work", "about", "contact"]);
  });
  it("the footer list is the same pages without Home", () => {
    expect(getFooterNav(true).map((i) => i.label)).toEqual(["Services", "Work", "About", "Contact"]);
    expect(getFooterNav(false).map((i) => i.label)).toEqual(["Services", "About", "Contact"]);
  });
  it("finds the active page: Home only on '/', sections by prefix, nothing for other pages", () => {
    const items = getPrimaryNav(true);
    expect(activeNavIndex(items, "/")).toBe(0);
    expect(activeNavIndex(items, "/services/web-development")).toBe(1);
    expect(activeNavIndex(items, "/portfolio/acme")).toBe(2);
    expect(activeNavIndex(items, "/legal")).toBe(-1);
    expect(activeNavIndex(items, "/login")).toBe(-1);
  });
});

describe("phone bottom bar (server HTML, before any script)", () => {
  it("lights the tab for the current page and reports the tab count", () => {
    path.current = "/about";
    const html = renderToString(<PublicBottomNav items={getPrimaryNav(false)} />);
    expect(html).toContain('data-n="4"');
    expect(html).toContain('data-i="2"');
    expect(html).toMatch(/aria-current="page"[^>]*>(?:(?!<\/a>).)*About/);
  });
  it("shows no bubble on pages that are not one of the tabs", () => {
    path.current = "/legal";
    expect(renderToString(<PublicBottomNav items={getPrimaryNav(false)} />)).toContain('data-i="none"');
  });
  it("every tab is a real link, so it works without JavaScript", () => {
    path.current = "/";
    const html = renderToString(<PublicBottomNav items={getPrimaryNav(true)} />);
    for (const href of ["/", "/services", "/portfolio", "/about", "/contact"]) expect(html).toContain(`href="${href}"`);
  });
});

describe("top bar", () => {
  it("offers Sign in and Start a project, and leaves Work out until there is something to show", () => {
    path.current = "/";
    const without = renderToString(<PublicHeader />);
    expect(without).toContain('href="/login"');
    expect(without).toContain('href="/contact"');
    expect(without).not.toContain('href="/portfolio"');
    expect(renderToString(<PublicHeader hasWork />)).toContain('href="/portfolio"');
  });
});
