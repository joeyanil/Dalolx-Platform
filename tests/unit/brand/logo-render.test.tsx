import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { LogoLockup, LogoMark, LogoWordmark } from "@/components/brand/Logo";
import { AnimatedLogoMark } from "@/components/brand/AnimatedLogoMark";
import { HeroLogoScene } from "@/components/marketing/hero-scene/HeroLogoScene";
import { MARK_ARMS, WORD_GLYPHS } from "@/components/brand/brand-paths";

describe("logo components render the kit's exact vectors", () => {
  it("the mark has the four kit arms, byte-for-byte", () => {
    const html = renderToString(<LogoMark />);
    for (const d of MARK_ARMS) expect(html).toContain(`d="${d}"`);
    expect((html.match(/data-arm=/g) ?? []).length).toBe(4);
  });
  it("the wordmark has all six glyphs and exactly one gradient glyph (the x)", () => {
    expect(WORD_GLYPHS).toHaveLength(6);
    expect(WORD_GLYPHS.filter((g) => g.fill === "gradient")).toHaveLength(1);
    const html = renderToString(<LogoWordmark />);
    expect((html.match(/<path /g) ?? []).length).toBe(6);
  });
  it("the lockup contains the mark arms AND the wordmark glyphs", () => {
    const html = renderToString(<LogoLockup />);
    expect((html.match(/data-arm=/g) ?? []).length).toBe(4);
    expect((html.match(/<path /g) ?? []).length).toBe(10);
  });
  it("NO inline style attribute is ever emitted (the CSP would strip it in production)", () => {
    for (const el of [<LogoMark key="a" />, <LogoWordmark key="b" />, <LogoLockup key="c" />, <LogoMark key="d" tone="dark" />, <LogoMark key="e" tone="gradient" />, <AnimatedLogoMark key="f" />, <HeroLogoScene key="g" />]) {
      expect(renderToString(el)).not.toMatch(/\sstyle=/);
    }
  });
  it("auto tone is theme-driven by CSS classes; forced tones use presentation attributes", () => {
    expect(renderToString(<LogoMark />)).toMatch(/class="logo-stop-1"/);
    const forced = renderToString(<LogoMark tone="dark" />);
    expect(forced).toContain('stop-color="#080A0F"');
    expect(forced).not.toContain("logo-stop-");
  });
  it("accessible name only when a title is given; otherwise decorative", () => {
    expect(renderToString(<LogoMark title="Dalolx" />)).toContain('aria-label="Dalolx"');
    expect(renderToString(<LogoMark />)).toContain('aria-hidden="true"');
    expect(renderToString(<LogoLockup />)).toContain('aria-label="Dalolx"');
  });
  it("two logos on one page never share a gradient id", () => {
    const a = renderToString(<><LogoMark /><LogoMark /></>);
    const ids = [...a.matchAll(/<linearGradient id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("animated mark & hero scene server render", () => {
  it("the animated mark is server-rendered FINAL (all four arms) and hidden by the fail-safe class until the intro starts", () => {
    const html = renderToString(<AnimatedLogoMark title="Dalolx" />);
    expect(html).toContain("logo-intro-pending");
    expect((html.match(/data-arm=/g) ?? []).length).toBe(4);
  });
  it("globals.css has the CSS-only fail-safe that reveals the logo even if JS never runs", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toMatch(/\.logo-intro-pending\s*{[^}]*opacity:\s*0;[^}]*animation:\s*logo-failsafe[^}]*1\.6s/);
    expect(css).toMatch(/@keyframes logo-failsafe\s*{\s*to\s*{\s*opacity:\s*1;/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*{\s*\.logo-intro-pending\s*{\s*opacity:\s*1;\s*animation:\s*none/);
  });
  it("server render of the hero scene is the STATIC state with a pending tier (no 3D on the server)", () => {
    const html = renderToString(<HeroLogoScene />);
    expect(html).toContain('data-scene="static"');
    expect(html).toContain('data-tier="pending"');
    expect(html).not.toContain("<canvas");
  });
  it("REGRESSION: the static logo wrapper has a DEFINITE size (aspect-square h-[68%]) and the svg fills it — a % height in an auto box made the logo 0x0", () => {
    const html = renderToString(<HeroLogoScene />);
    expect(html).toMatch(/class="block aspect-square h-\[68%\]"/);
    expect(html).toMatch(/<svg[^>]*class="[^"]*\bh-full\b[^"]*\bw-full\b/);
    expect(html).toMatch(/class="[^"]*aspect-square[^"]*w-full[^"]*"[^>]*data-hero-scene|data-hero-scene[^>]*class="[^"]*aspect-square/);
  });
  it("three.js and Anime.js are never statically imported by anything the server or the first paint loads", () => {
    for (const f of ["src/components/marketing/hero-scene/HeroLogoScene.tsx", "src/components/brand/AnimatedLogoMark.tsx", "src/components/marketing/HeroSection.tsx"]) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/from\s+["']three["']/);
      expect(src, f).not.toMatch(/from\s+["']animejs["']/);
      // only the dynamic import("./scene") is allowed; a type-only import is erased at build time and is fine
      expect(src, f).not.toMatch(/^import\s+(?!type\b)[^;]*from\s+["']\.\/scene["']/m);
    }
    expect(readFileSync("src/components/marketing/hero-scene/HeroLogoScene.tsx", "utf8")).toContain('import("./scene")');
    expect(readFileSync("src/components/brand/AnimatedLogoMark.tsx", "utf8")).toContain('import("./logo-motion")');
  });
});
