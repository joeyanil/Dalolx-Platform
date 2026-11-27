/**
 * Real-browser check of the sign-in screens: layout on phone and desktop, show/hide password, the live password checklist,
 * the error message, and that a failed sign-in leaves the page usable.
 *   BASE_URL=http://127.0.0.1:3100 CHROME=/path/to/chrome node tests/browser/auth-check.mjs
 */
import { chromium } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const CHROME = process.env.CHROME ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const ARGS = (process.env.CHROME_ARGS ?? "").split(" ").filter(Boolean);
const failures = [];
const check = (ok, what) => { console.log(`${ok ? "PASS" : "FAIL"}  ${what}`); if (!ok) failures.push(what); };
// SCENARIOS=phone,desktop,reduced limits the run (handy on a slow machine); default is all three.
const SCENARIOS = (process.env.SCENARIOS ?? "phone,desktop,reduced").split(",");
const browser = await chromium.launch({ executablePath: CHROME, args: ARGS, headless: true });

for (const [name, opts] of [["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }], ["desktop", { viewport: { width: 1440, height: 900 } }]].filter(([n]) => SCENARIOS.includes(n))) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(String(e)));

  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  const email = page.getByLabel("Email", { exact: true });
  const password = page.getByLabel("Password", { exact: true });
  await email.waitFor();
  check(await email.evaluate((el) => el === document.activeElement), `${name}: the email field is ready to type in`);
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), `${name}: login does not scroll sideways`);
  check((await page.locator(".pub-bnav").count()) === 0, `${name}: no site navigation bars on a sign-in screen`);

  // show / hide password
  await password.fill("Secret-Passphrase-1");
  check((await password.getAttribute("type")) === "password", `${name}: password starts hidden`);
  await page.getByRole("button", { name: "Show password" }).click();
  check((await password.getAttribute("type")) === "text", `${name}: Show password reveals it`);
  await page.getByRole("button", { name: "Hide password" }).click();
  check((await password.getAttribute("type")) === "password", `${name}: Hide password covers it again`);

  // a failed sign-in shows a readable, announced error and keeps what was typed
  await email.fill("nobody@example.com");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const alert = page.locator('p[role="alert"]');
  await alert.waitFor({ timeout: 15000 });
  const text = (await alert.innerText()).trim();
  check(/^[A-Z].*[.!?]$/.test(text), `${name}: the error reads as a sentence ("${text}")`);
  check((await email.inputValue()) === "nobody@example.com", `${name}: what was typed is kept`);
  check(await page.getByRole("button", { name: "Sign in", exact: true }).isEnabled(), `${name}: the button works again after a failure`);

  // register: checklist ticks as the password gets stronger
  await page.goto(`${BASE}/register`, { waitUntil: "domcontentloaded" });
  const pw = page.getByLabel("Password", { exact: true });
  await pw.waitFor();
  // Text typed before the page has finished loading its scripts is discarded by the page (true of any such form), so wait first.
  await page.waitForLoadState("load");
  await page.waitForTimeout(900);
  // Typing updates the list a moment later: wait for the expected number instead of reading it instantly.
  const done = async (expected) => {
    const sel = 'ul[aria-label="Password requirements"] li:has-text("Done:")';
    for (let i = 0; i < 20; i++) { const n = await page.locator(sel).count(); if (n === expected) return n; await page.waitForTimeout(100); }
    return page.locator(sel).count();
  };
  check((await done(0)) === 0, `${name}: nothing is ticked before typing`);
  await pw.fill("abcdefghijkl");
  check((await done(2)) === 2, `${name}: 12 lowercase letters tick two requirements`);
  await pw.fill("Abcdefghijk1");
  check((await done(4)) === 4, `${name}: a full password ticks all four`);

  await page.goto(`${BASE}/reset-password`, { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email", { exact: true }).fill("someone@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await page.getByRole("heading", { name: "Check your email" }).waitFor({ timeout: 15000 });
  check(true, `${name}: reset shows the "Check your email" screen`);

  check(pageErrors.length === 0, `${name}: no script errors${pageErrors.length ? " — " + pageErrors[0] : ""}`);
  await ctx.close();
}

// reduced motion: error does not shake
if (SCENARIOS.includes("reduced")) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email", { exact: true }).fill("a@b.co");
  await page.getByLabel("Password", { exact: true }).fill("x");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const a = page.locator('p[role="alert"]');
  await a.waitFor({ timeout: 15000 });
  check((await a.evaluate((el) => getComputedStyle(el).animationName)) === "none", "reduced motion: the error does not shake");
  await ctx.close();
}

await browser.close();
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1); }
console.log("\nAll sign-in checks passed");
