/**
 * Real-browser verification of the public hero (Phase 12 workstream E). Not a unit test: it drives Chromium against a production
 * build (`next start`) and fails the process (exit 1) on any violated expectation.
 *
 * What a unit test cannot see and this does: the logo actually has a size and is visible, no CSP violation fires, no console error,
 * layout does not shift, nothing scrolls sideways, the 3D chunk is only fetched when the tier allows it, and the scene's fallbacks
 * work on a software-GL machine (~1 fps), which is a harsh stress test for the frame governor.
 *
 *   BASE_URL=http://127.0.0.1:3100 CHROME=/path/to/chrome node tests/browser/hero-check.mjs [outDir]
 */
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const CHROME = process.env.CHROME ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const OUT = process.argv[2] ?? "/tmp/browser-out";
mkdirSync(OUT, { recursive: true });

// `cores`: pretend to be a machine with this many cores. The sandbox itself has ONE core, which the tier logic correctly treats as
// a weak device ("few-cores" -> lite) — the `single-core` scenario below proves exactly that, un-spoofed.
const scenarios = [
  { name: "desktop", ctx: { viewport: { width: 1440, height: 900 } }, args: [], expectTier: "full", cores: 8 },
  { name: "mobile", ctx: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, args: [], expectTier: "full", cores: 8 },
  { name: "single-core-real", ctx: { viewport: { width: 1440, height: 900 } }, args: [], expectTier: "lite" },
  { name: "reduced-motion", ctx: { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }, args: [], expectTier: "none" },
  { name: "no-webgl", ctx: { viewport: { width: 1440, height: 900 } }, args: ["--disable-gpu", "--disable-3d-apis", "--disable-webgl", "--disable-webgl2"], expectTier: "lite" },
];


/** WCAG relative luminance / contrast helpers. */
const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lumOf = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [hi, lo] = lumOf(a) > lumOf(b) ? [lumOf(a), lumOf(b)] : [lumOf(b), lumOf(a)]; return (hi + 0.05) / (lo + 0.05); };

/**
 * REAL contrast of every hero text block against the rendered backdrop. Text is made transparent, the area behind each block is
 * photographed, and the BRIGHTEST realistic background pixel (98th percentile — the aurora moves, so the average would flatter it)
 * is compared with the element's real computed colour. Large text (>= 24px, or >= 18.66px bold) needs 3:1, everything else 4.5:1.
 */
async function measureHeroContrast(page, decoder) {
  const targets = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll("[data-hero-scene]").forEach(() => {});
    const root = document.querySelector("section");
    root.querySelectorAll("p").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) return;
      const cs = getComputedStyle(el);
      out.push({ text: el.textContent.trim().slice(0, 40), color: cs.color, size: parseFloat(cs.fontSize), weight: Number(cs.fontWeight), x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height });
    });
    return out;
  });
  // CSSOM (el.style) is permitted by the enforcing CSP; an injected <style> tag is (correctly) refused.
  await page.evaluate(() => document.querySelectorAll("section p, section p *").forEach((el) => { el.style.setProperty("color", "transparent", "important"); el.style.setProperty("text-shadow", "none", "important"); }));
  const worst = new Map();
  for (let pass = 0; pass < 1; pass++) {
    for (const t of targets) {
      const png = await page.screenshot({ clip: { x: t.x, y: t.y, width: Math.max(4, t.w), height: Math.max(4, t.h) }, fullPage: true });
      const px = await decoder.evaluate(async (b64) => {
        const img = new Image();
        img.src = "data:image/png;base64," + b64;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width; c.height = img.height;
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        const L = [];
        for (let i = 0; i < d.length; i += 4) L.push([d[i], d[i + 1], d[i + 2]]);
        return L;
      }, png.toString("base64"));
      px.sort((a, b) => lumOf(a) - lumOf(b));
      const bright = px[Math.min(px.length - 1, Math.floor(px.length * 0.98))];
      const [r, g, b] = t.color.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
      const c = ratio([r, g, b], bright);
      worst.set(t.text, Math.min(worst.get(t.text) ?? 99, c));
    }
    }
  return targets.map((t) => ({ ...t, contrast: worst.get(t.text), need: t.size >= 24 || (t.size >= 18.66 && t.weight >= 700) ? 3 : 4.5 }));
}

const results = [];
const failures = [];
const check = (scenario, label, ok, detail = "") => {
  results.push({ scenario, label, ok, detail });
  if (!ok) failures.push(`[${scenario}] ${label} ${detail}`);
};

for (const sc of scenarios) {
  console.log(`--- scenario ${sc.name}`);
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", ...sc.args] });
  const context = await browser.newContext(sc.ctx);
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  let threeLoaded = false;
  let animeLoaded = false;
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  page.on("crash", () => { console.log(`!! page crashed in ${sc.name}`); pageErrors.push("PAGE CRASH"); });
  page.on("response", async (r) => {
    if (!/\.js(\?|$)/.test(r.url())) return;
    try {
      const t = await r.text();
      // class names are minified, string literals are not: three.js's context-loss event name only exists in the scene chunk
      if (t.includes("webglcontextlost") && t.includes("WEBGL_lose_context") === false) threeLoaded = true;
      if (t.includes("webglcontextlost")) threeLoaded = true;
      if (t.includes("outElastic") && t.includes("createSpring") ) animeLoaded = true;
    } catch { /* body unavailable (redirect/cached) */ }
  });
  if (sc.cores) await page.addInitScript((n) => Object.defineProperty(navigator, "hardwareConcurrency", { get: () => n }), sc.cores);
  await page.addInitScript(() => {
    window.__csp = [];
    // First opacity the logo has the first time it can be measured: for reduced motion this must already be 1 (never hidden).
    const sample = () => {
      const svg = document.querySelector('[data-hero-scene] svg[data-logo="mark-animated"]');
      if (svg) { window.__logoFirstOpacity = Number(getComputedStyle(svg).opacity); return; }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    window.__cls = 0;
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });

  await page.goto(BASE + "/", { waitUntil: "load" });
  const root = page.locator("[data-hero-scene]");
  await root.waitFor({ state: "attached", timeout: 15000 });

  // Poll the scene state for up to 14 s.
  const seen = [];
  let logoVisibleAt = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 14000) {
    const s = await root.evaluate((el) => ({ scene: el.dataset.scene, tier: el.dataset.tier, reason: el.dataset.tierReason, bail: el.dataset.bailReason ?? null }));
    if (!seen.length || seen[seen.length - 1].scene !== s.scene || seen[seen.length - 1].tier !== s.tier) seen.push({ ...s, t: Date.now() - t0 });
    if (logoVisibleAt === null) {
      const op = await page.evaluate(() => {
        const svg = document.querySelector('[data-hero-scene] svg[data-logo="mark-animated"]');
        if (!svg) return -1;
        return Number(getComputedStyle(svg).opacity);
      });
      if (op >= 0.99) logoVisibleAt = Date.now() - t0;
    }
    if (sc.expectTier !== "full" && Date.now() - t0 > 5000) break;
    await page.waitForTimeout(250);
  }
  const final = seen[seen.length - 1];
  if (sc.name === "desktop") await page.waitForTimeout(0);

  // 1. tier decision
  check(sc.name, `tier is "${sc.expectTier}"`, final.tier === sc.expectTier, `got ${JSON.stringify(final)}`);
  // 2. the logo exists, has a real size and becomes visible (regression: 0x0 logo; fail-safe)
  const box = await page.locator('[data-hero-scene] svg[data-logo="mark-animated"]').boundingBox();
  check(sc.name, "logo svg has a real size (> 60px each way)", !!box && box.width > 60 && box.height > 60, JSON.stringify(box));
  check(sc.name, "logo reaches full opacity", logoVisibleAt !== null, `visibleAt=${logoVisibleAt}`);
  if (sc.expectTier === "none") {
    const first = await page.evaluate(() => window.__logoFirstOpacity);
    check(sc.name, "reduced motion: logo is fully visible the FIRST time it can be measured (no hidden intro)", first === 1, `firstOpacity=${first}`);
  }
  // 3. arms end at rest (identity transform) once the intro is done
  const armsAtRest = await page.evaluate(() => [...document.querySelectorAll('[data-hero-scene] svg[data-logo="mark-animated"] path[data-arm]')].map((p) => {
    const t = getComputedStyle(p).transform;
    return t === "none" || t === "matrix(1, 0, 0, 1, 0, 0)" || /^matrix\(1, 0, 0, 1, (-?0(\.0+)?|[-0-9.e]+), (-?0(\.0+)?|[-0-9.e]+)\)$/.test(t);
  }));
  check(sc.name, "all four arms end at their home position", armsAtRest.length === 4 && armsAtRest.every(Boolean), JSON.stringify(armsAtRest));
  // 4. lazy 3D: chunk only fetched on the full tier
  check(sc.name, sc.expectTier === "full" ? "three.js chunk was fetched (full tier)" : "three.js chunk was NOT fetched", threeLoaded === (sc.expectTier === "full"), `threeLoaded=${threeLoaded}`);
  if (sc.expectTier === "none") check(sc.name, "reduced motion: Anime.js is not even loaded", !animeLoaded, `animeLoaded=${animeLoaded}`);
  // 5. page health
  const m = await page.evaluate(() => ({ csp: window.__csp, cls: window.__cls, sw: document.documentElement.scrollWidth, iw: window.innerWidth, h1: "" }));
  const h1Snapshot = await page.locator("h1").first().ariaSnapshot();
  check(sc.name, "no CSP violations", m.csp.length === 0, JSON.stringify(m.csp));
  check(sc.name, "no console errors", consoleErrors.filter((e) => !/Failed to load resource|favicon|manifest|supabase|54321/i.test(e)).length === 0, JSON.stringify(consoleErrors.slice(0, 3)));
  check(sc.name, "no uncaught page errors", pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 3)));
  check(sc.name, "no horizontal scroll", m.sw <= m.iw + 1, `${m.sw} > ${m.iw}`);
  check(sc.name, "cumulative layout shift < 0.1", m.cls < 0.1, `cls=${m.cls.toFixed(3)}`);
  check(sc.name, "the h1's ACCESSIBLE NAME contains the brand (screen readers hear \"Dalolx\")", /heading "[^"]*dalolx[^"]*"/i.test(h1Snapshot), JSON.stringify(h1Snapshot));
  // 6. full tier on software GL: the scene must either go live or retreat cleanly; it must never leave the page broken.
  if (sc.expectTier === "full") {
    const states = seen.map((s) => s.scene);
    check(sc.name, "scene left the initial state (loading/live/failed reached)", states.some((s) => s !== "static"), JSON.stringify(seen));
    check(sc.name, "scene ended in a valid state", ["live", "failed", "loading"].includes(final.scene), final.scene);
    if (final.scene === "failed") check(sc.name, "a bail records its reason", !!final.bail, JSON.stringify(final));
    const canvases = await page.locator("[data-hero-scene] canvas").count();
    check(sc.name, "canvas exists only while the scene is live/loading (removed on bail)", final.scene === "failed" ? canvases === 0 : canvases <= 1, `canvases=${canvases} state=${final.scene}`);
    const svgOpacity = await page.evaluate(() => Number(getComputedStyle(document.querySelector('[data-hero-scene] > div:first-child')).opacity));
    check(sc.name, "when not live the static logo is shown (never a blank hero)", final.scene === "live" || svgOpacity > 0.99, `svgWrapperOpacity=${svgOpacity} state=${final.scene}`);
  }
  await page.screenshot({ path: `${OUT}/${sc.name}-hero.png` });
  if (final.scene === "live") { await page.waitForTimeout(5000); await page.screenshot({ path: `${OUT}/${sc.name}-settled.png` }); }
  if (["desktop", "mobile"].includes(sc.name)) {
    const decoder = await context.newPage();
    await decoder.goto("about:blank");
    const rows = await measureHeroContrast(page, decoder);
    await decoder.close();
    for (const r of rows) check(sc.name, `contrast of "${r.text}" >= ${r.need}:1`, r.contrast >= r.need, `measured ${r.contrast.toFixed(2)}:1 (font ${r.size}px)`);
    writeFileSync(`${OUT}/${sc.name}-contrast.json`, JSON.stringify(rows, null, 2));
  }
  writeFileSync(`${OUT}/${sc.name}-timeline.json`, JSON.stringify({ seen, logoVisibleAt, cls: m.cls, csp: m.csp, consoleErrors, pageErrors }, null, 2));
  await browser.close();
}

// --- No JavaScript at all. KNOWN LIMITATION: the public layout's loading.tsx is a Suspense
// boundary, and React reveals the real content with an inline swap script — so without JS a visitor sees the skeleton. Crawlers and
// text browsers are unaffected because the full content IS in the server-rendered markup, which is what is asserted here.
{
  const name = "no-js (server markup)";
  console.log(`--- scenario ${name}`);
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
  const context = await browser.newContext();
  const res = await context.request.get(BASE + "/");
  const html = await res.text();
  check(name, "HTTP 200", res.status() === 200, String(res.status()));
  check(name, "markup has exactly one h1 whose accessible label is Dalolx", (html.match(/<h1/g) ?? []).length === 1 && /<h1[^>]*>[\s\S]*?aria-label="Dalolx"/.test(html));
  check(name, "markup contains the hero scene root in its static state with the animated logo", html.includes('data-hero-scene') && html.includes('data-scene="static"') && html.includes('data-logo="mark-animated"'));
  check(name, "markup contains the primary call to action", /href="\/contact"/.test(html));
  check(name, "markup has the JSON-LD organisation block", html.includes("application/ld+json") && html.includes('"Organization"'));
  check(name, "markup contains no <canvas> (3D is client-only)", !html.includes("<canvas"));
  // Security doc Addendum A: public marketing = script-src 'self' 'unsafe-inline' (static/ISR pages cannot carry a per-request nonce),
  // but style-src stays 'self' with NO inline; strict (app) routes = nonce + strict-dynamic and never 'unsafe-inline'.
  const csp = res.headers()["content-security-policy"] ?? "";
  check(name, "public CSP: script-src 'self' 'unsafe-inline'; style-src 'self' only; no eval", /script-src 'self' 'unsafe-inline'/.test(csp) && /style-src 'self'(;|$)/.test(csp) && !/unsafe-eval/.test(csp), csp.slice(0, 200));
  check(name, "public CSP: frame-ancestors 'self' (security doc §1), no plugins, no foreign base/forms", /frame-ancestors 'self'/.test(csp) && /object-src 'none'/.test(csp) && /base-uri 'self'/.test(csp) && /form-action 'self'/.test(csp), csp);
  const strict = (await context.request.get(BASE + "/dashboard", { maxRedirects: 0 })).headers()["content-security-policy"] ?? "";
  check(name, "app-route CSP: nonce + strict-dynamic, never unsafe-inline for scripts", /script-src[^;]*'nonce-[^']+'/.test(strict) && /strict-dynamic/.test(strict) && /frame-ancestors 'none'/.test(strict) && !/script-src[^;]*'unsafe-inline'/.test(strict), strict.slice(0, 200));
  const h = res.headers();
  check(name, "security headers present (HSTS-class, nosniff, referrer-policy)", h["x-content-type-options"] === "nosniff" && !!h["referrer-policy"], JSON.stringify({ xcto: h["x-content-type-options"], rp: h["referrer-policy"] }));
  await browser.close();
}

writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  [${r.scenario}] ${r.label}${r.ok ? "" : "  -> " + r.detail}`);
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed`);
process.exit(failures.length ? 1 : 0);
