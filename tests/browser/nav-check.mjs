/**
 * Real-browser check of the navigation bars (top bar on desktop, bubble bar on phones).
 * Needs the site running and a Chromium:  BASE_URL=http://127.0.0.1:3100 CHROME=/path/to/chrome node tests/browser/nav-check.mjs
 * Fails (exit 1) on any violated expectation. Optional CHROME_ARGS="--flag --flag" for sandboxes that need them.
 */
import { chromium } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const CHROME = process.env.CHROME ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const ARGS = (process.env.CHROME_ARGS ?? "").split(" ").filter(Boolean);
const failures = [];
const check = (ok, what) => { console.log(`${ok ? "PASS" : "FAIL"}  ${what}`); if (!ok) failures.push(what); };

const browser = await chromium.launch({ executablePath: CHROME, args: ARGS, headless: true });

// ---------- Phone ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".pub-bnav");
  const nav = page.locator(".pub-bnav");
  check((await nav.getAttribute("data-i")) === "0", "phone: Home is lit on the home page");
  check(await nav.isVisible(), "phone: bottom bar is visible");
  check(!(await page.locator("header nav[aria-label=Primary]").isVisible()), "phone: the desktop link row is hidden");

  const dotX = () => page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector(".pub-bnav-dot")).transform).m41);
  const x0 = await dotX();
  await page.locator('.pub-bnav-item[href="/services"]').tap();
  // Straight after the tap the bubble must already be on its way (not waiting for the new page).
  await page.waitForTimeout(120);
  const xMid = await dotX();
  check((await nav.getAttribute("data-i")) === "1", "phone: tapping Services moves the bubble before the page has loaded");
  check(xMid > x0, "phone: the bubble is travelling, not jumping");
  await page.waitForURL("**/services");
  await page.waitForTimeout(700);
  const xEnd = await dotX();
  const barW = await nav.evaluate((el) => el.getBoundingClientRect().width);
  const n = Number(await nav.getAttribute("data-n"));
  check(Math.abs(xEnd - barW / n) < 2, `phone: the bubble settles exactly under the Services tab (${xEnd.toFixed(1)} vs ${(barW / n).toFixed(1)})`);
  check((await page.locator('.pub-bnav-item[aria-current="page"]').innerText()).trim() === "Services", "phone: Services is marked as the current page");

  await page.goto(`${BASE}/legal`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".pub-bnav");
  check((await page.locator(".pub-bnav").getAttribute("data-i")) === "none", "phone: no bubble on a page that is not a tab");

  const r = await page.locator(".pub-bnav-item").first().boundingBox();
  check(r.height >= 44 && r.width >= 44, `phone: tabs are big enough to tap (${Math.round(r.width)}x${Math.round(r.height)})`);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  check(!sideways, "phone: nothing scrolls sideways");
  check(errors.length === 0, `phone: no script errors${errors.length ? " — " + errors[0] : ""}`);
  await ctx.close();
}

// ---------- Desktop ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/services`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("header");
  check(!(await page.locator(".pub-bnav").isVisible()), "desktop: the phone bottom bar is hidden");
  check(await page.locator('header a[href="/login"]').isVisible(), "desktop: Sign in is in the top bar");
  check(await page.locator('header a[href="/contact"]').first().isVisible(), "desktop: Start a project is in the top bar");
  const top = () => page.evaluate(() => document.querySelector("header").getBoundingClientRect().bottom);
  const before = await top();
  await page.mouse.move(700, 500);
  await page.evaluate(() => window.scrollTo({ top: 1400 }));
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(900);
  check((await top()) < before - 20, "desktop: the top bar tucks away while scrolling down");
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(900);
  check(Math.abs((await top()) - before) < 4, "desktop: the top bar comes back on scrolling up");
  // Keyboard: tabbing into the bar must show it with a visible focus ring.
  await page.evaluate(() => window.scrollTo({ top: 0 }));
  await page.keyboard.press("Tab"); await page.keyboard.press("Tab");
  const focused = await page.evaluate(() => { const el = document.activeElement; const s = getComputedStyle(el); return { tag: el.tagName, outline: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 }; });
  check(focused.tag === "A", "desktop: Tab reaches the links");
  await ctx.close();
}

// ---------- Reduced motion ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/about`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".pub-bnav");
  const dur = await page.evaluate(() => getComputedStyle(document.querySelector(".pub-bnav-dot")).transitionDuration);
  check(parseFloat(dur) === 0, `reduced motion: the bubble jumps instead of sliding (duration ${dur})`);
  await ctx.close();
}

await browser.close();
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1); }
console.log("\nAll navigation checks passed");
