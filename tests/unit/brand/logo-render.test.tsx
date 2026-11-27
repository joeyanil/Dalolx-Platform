import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LogoLockup, LogoMark, LogoWordmark } from "@/components/brand/Logo";

describe("the woven x logo", () => {
  it("the mark is two strokes: one ink, one ember (split so it passes under)", () => {
    const html = renderToString(<LogoMark />);
    expect(html).toContain('data-stroke="ink"');
    expect(html).toContain('data-stroke="ember"');
    expect((html.match(/<path /g) ?? []).length).toBe(2);
  });
  it("the lockup is the mark plus the lowercase wordmark, named once", () => {
    const html = renderToString(<LogoLockup />);
    expect(html).toContain('aria-label="Dalolx"');
    expect(html).toContain("dalolx");
    expect(renderToString(<LogoWordmark />)).toContain("dalolx");
  });
  it("no inline style attribute is ever emitted (the CSP would strip it)", () => {
    for (const el of [<LogoMark key="a" />, <LogoWordmark key="b" />, <LogoLockup key="c" />, <LogoMark key="d" tone="dark" />, <LogoMark key="e" tone="light" />]) {
      expect(renderToString(el)).not.toMatch(/\sstyle=/);
    }
  });
  it("auto tone follows the theme through CSS classes; forced tones use stroke attributes", () => {
    const auto = renderToString(<LogoMark />);
    expect(auto).toContain("logo-ink");
    expect(auto).toContain("logo-ember");
    const forced = renderToString(<LogoMark tone="dark" />);
    expect(forced).toContain('stroke="#16161A"');
    expect(forced).not.toContain("logo-ink");
  });
  it("a title gives an accessible name; otherwise the mark is decorative", () => {
    expect(renderToString(<LogoMark title="Dalolx" />)).toContain('aria-label="Dalolx"');
    expect(renderToString(<LogoMark />)).toContain('aria-hidden="true"');
  });
});
