import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DalolxIntro } from "@/components/intro/DalolxIntro";
import { INTRO_HTML, SPRITE_HTML } from "@/components/intro/markup";

describe("the dalolx intro", () => {
  it("server-renders the overlay and the shared gradient sprite, with no inline styles (CSP)", () => {
    const html = renderToString(<DalolxIntro />);
    expect(html).toContain('id="dx-intro"');
    expect(html).toContain('class="dx-defs"');
    expect(html).not.toMatch(/\sstyle=/);
  });
  it("is recoloured to the ember palette: none of the old cyan/magenta/violet remain", () => {
    for (const s of [INTRO_HTML, SPRITE_HTML, readFileSync("src/components/intro/dalolx-intro.css", "utf8"), readFileSync("src/components/intro/dalolx-intro.js", "utf8")]) {
      expect(s).not.toMatch(/5CE3FC|EE48BB|A78BFA|8B4BFA|6B7CFF/i);
    }
  });
  it("plays on the public landing page only, and never inside a portal", () => {
    expect(readFileSync("src/app/(public)/page.tsx", "utf8")).toContain("<DalolxIntro />");
    expect(readFileSync("src/app/(public)/layout.tsx", "utf8")).not.toContain("DalolxIntro");
    expect(readFileSync("src/app/layout.tsx", "utf8")).not.toContain("DalolxIntro");
  });
  it("a stylesheet timer hides the overlay if the script never starts", () => {
    expect(readFileSync("src/components/intro/dalolx-intro.css", "utf8")).toMatch(/html:not\(\.dx-started\) #dx-intro/);
  });
});
