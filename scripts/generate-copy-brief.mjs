// Regenerates docs/design/22_PUBLIC_SITE_COPY_BRIEF.md from src/content/copy.ts so the "current text"
// column can never drift from what the site really says. Run: node scripts/generate-copy-brief.mjs
import ts from "typescript";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const src = readFileSync("src/content/copy.ts", "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", "require", js)(mod, mod.exports, createRequire(import.meta.url));
const { COPY, SITE_DESCRIPTION } = mod.exports;

/** key prefix -> [where it appears, its job, limits / must stay true] */
const CONTEXT = {
  "site.description": ["Google search snippet for the home page, link previews (WhatsApp, LinkedIn, X), and the fallback description for every page.", "Tells a stranger in one breath what Dalolx is.", "Max ~155 characters to avoid being cut off. Must match what is true."],
  "brand.tagline": ["Brand line (reserved; currently used as SEO/brand reference).", "Short descriptor of the business.", "≤ 5 words."],
  "brand.footerBlurb": ["Footer, bottom of every public page.", "A calm 1–2 sentence reminder of what Dalolx is.", "≤ 30 words."],
  "home.seoTitle": ["Browser tab and Google headline for the home page.", "First impression in search results.", "≤ 60 characters."],
  "home.hero.eyebrow": ["Small gold label above the giant 3D \"Dalolx\" logo.", "Says the category in 3 words.", "≤ 5 words."],
  "home.hero.srSuffix": ["INVISIBLE. Read by screen readers and Google after the logo, so the page's main heading reads \"Dalolx — software design and development\".", "Accessibility + SEO.", "Keep it a plain descriptor, starting with a dash."],
  "home.hero.statement": ["The first sentence people read, directly under the 3D logo. Largest text on the page.", "The core promise: what you do and what makes you different.", "≤ 20 words. Must be something Dalolx genuinely does. No numbers or awards unless real."],
  "home.hero.offerPrefix": ["The words BEFORE the typing animation. The animation then types real service names from your catalogue, e.g. \"We offer Web Development\".", "Introduces the rotating service names.", "Must read naturally with ANY service name after it. Keep the trailing space."],
  "home.hero.support": ["Paragraph under the typing line in the hero.", "Explains how working with Dalolx feels in practice.", "≤ 40 words. Describes the real process (brief → contract → milestones → one place to track)."],
  "home.hero.primaryCta": ["Gold button in the hero.", "The main action: start a project.", "2–4 words, starts with a verb."],
  "home.hero.secondaryCta": ["Text link next to the gold button.", "Softer option for people not ready to start.", "2–4 words."],
  "home.services.eyebrow": ["Small label above the 3D service ring section.", "Names the section.", "≤ 3 words."],
  "home.services.heading": ["Big heading above the 3D rotating service ring (animated line-by-line).", "Frames the services.", "≤ 8 words (it is animated)."],
  "home.services.blurb": ["Line under that heading.", "Reassures that the list is real and honest about availability.", "1 sentence. Services shown can be Available / Company capability / Coming soon — don't contradict that."],
  "home.services.browseAll": ["Link under the 3D ring.", "Leads to the full services page.", "2–4 words."],
  "home.process.heading": ["Heading of the plain (phone / reduced-motion) version of the process section.", "Names the process.", "≤ 5 words."],
  "home.process.startText": ["Small hint on desktop BEFORE the scroll animation begins.", "Tells people to keep scrolling.", "≤ 6 words."],
  "home.process.endText": ["Line that appears at the END of the desktop scroll animation.", "A satisfying closing line.", "≤ 12 words."],
  "home.process.steps": ["Three cards: front shows the step name, flips (desktop scroll) to show the description. On phones they are three plain cards.", "Explains how a project actually runs.", "EXACTLY 3 steps, in this real order: send a brief → quote & contract → build in milestones. Title ≤ 4 words, description ≤ 25 words (cards are small). Don't promise timelines, prices or guarantees."],
  "home.work.heading": ["Heading of the Recent work section (only appears when there is at least one public project).", "Introduces portfolio.", "≤ 3 words."],
  "home.work.viewAll": ["Link beside that heading.", "Leads to all work.", "≤ 3 words."],
  "cta.heading": ["Big banner near the bottom of most pages.", "Final nudge to get in touch.", "≤ 8 words."],
  "cta.body": ["Line under the banner heading.", "Lowers the barrier to starting.", "1 sentence. \"A person reads every brief\" must stay true."],
  "cta.button": ["Gold button in that banner.", "Action.", "2–5 words."],
  "services.seoTitle": ["Tab/Google title of the Services page.", "SEO.", "≤ 60 chars."],
  "services.seoDescription": ["Google snippet for the Services page.", "SEO.", "≤ 155 chars."],
  "services.hero": ["Dark header on the Services page (eyebrow, title, lead).", "Explains that each service shows its real availability.", "Title ≤ 12 words. Keep the promise about plain availability."],
  "services.empty": ["Shown ONLY if the services list is empty (e.g. before launch content is added).", "Keeps the page useful with no services.", "Honest: don't imply services that don't exist."],
  "services.cta": ["Banner at the bottom of the Services page.", "Helps undecided visitors.", "Heading ≤ 8 words."],
  "services.detail.fallbackEyebrow": ["Small label on a service page if the service has no category.", "Fallback.", "1 word."],
  "services.detail.technologiesHeading": ["Heading above the technology tags on a service page.", "Label.", "1–2 words."],
  "services.detail.noDescription": ["Shown on a service page whose description is empty.", "Fallback.", "1 sentence."],
  "services.detail.comingSoonNote": ["Box on a service marked \"Coming soon\".", "Sets honest expectations.", "Must stay clear that it isn't accepting projects yet."],
  "services.detail.comingSoonCta": ["Button on a Coming-soon service.", "Action.", "2–5 words."],
  "services.detail.startCta": ["Button on a service page. {name} is replaced with the service name.", "Action.", "Keep {name}."],
  "services.detail.briefPrefill": ["Pre-typed text in the contact form when someone clicks the button above. {name} = service name.", "Saves typing.", "Keep {name}; end with a space."],
  "services.detail.securityNotice": ["Shown automatically on ANY service whose name/category mentions security, cyber, pentest, etc.", "LEGAL/ETHICAL SAFEGUARD: states security work is only done with authorisation and written scope.", "Do NOT weaken the meaning (authorised assets only, written scope, no third-party systems). Have a lawyer review the final wording."],
  "portfolio.seoTitle": ["Tab/Google title for Work page.", "SEO.", "≤ 60 chars."],
  "portfolio.seoDescription": ["Google snippet for Work page.", "SEO.", "≤ 155 chars."],
  "portfolio.hero": ["Dark header on the Work page.", "Introduces the portfolio.", "Must keep the idea that only client-approved work is shown."],
  "portfolio.empty": ["Shown ONLY when there are no public projects yet.", "Keeps the page honest and useful.", "Don't imply existing clients/projects."],
  "portfolio.detail": ["Labels on each case-study page (eyebrow, back link, banner).", "Navigation + CTA.", "Short."],
  "about.seoTitle": ["Tab/Google title for About.", "SEO.", "≤ 60 chars."],
  "about.seoDescription": ["Google snippet for About.", "SEO.", "≤ 155 chars."],
  "about.hero": ["Dark header on About page.", "Who Dalolx is.", "Don't claim size, years or client counts unless true."],
  "about.principles": ["Three cards on About page.", "What working with Dalolx is like.", "EXACTLY 3. Each must describe something the platform really does (single dashboard, quote & contract up front, milestone delivery). Title ≤ 5 words, body ≤ 30 words."],
  "about.teamHeading": ["Heading above the three founder cards.", "Label.", "1–3 words."],
  "contact.seoTitle": ["Tab/Google title for Contact.", "SEO.", "≤ 60 chars."],
  "contact.seoDescription": ["Google snippet for Contact.", "SEO.", "≤ 155 chars."],
  "contact.hero": ["Dark header on Contact page.", "Invites a brief.", "Keep \"no account needed\" true."],
  "contact.nextStepsHeading": ["Heading of the 3-step list beside the form.", "Label.", "≤ 4 words."],
  "contact.nextSteps": ["Numbered list beside the contact form.", "Tells people what happens after they submit.", "EXACTLY 3, matching the real process. 1 sentence each. Don't promise reply times unless you will keep them."],
  "contact.emailPrompt": ["Small line above your email address(es).", "Offers an alternative to the form.", "≤ 4 words."],
  "legal.seoTitle": ["Tab/Google title for Legal.", "SEO.", "≤ 60 chars."],
  "legal.seoDescription": ["Google snippet for Legal.", "SEO.", "≤ 155 chars."],
  "legal.hero": ["Dark header on Legal page.", "Introduces the documents.", "Short."],
  "legal.notPublished": ["Shown on a legal page whose text hasn't been published from the owner dashboard yet.", "Honest placeholder.", "Don't promise a date unless you'll keep it."],
  "notFound.heading": ["404 page headline.", "Friendly dead-end.", "≤ 8 words."],
  "notFound.body": ["404 page text.", "Helps the visitor recover.", "1–2 sentences."],
};

function flatten(obj, prefix = "") {
  const rows = [];
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string" || Array.isArray(v) || (v && typeof v === "object" && CONTEXT[key])) rows.push([key, v]);
    else if (v && typeof v === "object") rows.push(...flatten(v, key));
  }
  return rows;
}
const render = (v) => {
  if (typeof v === "string") return `> ${v}`;
  if (Array.isArray(v)) return v.map((x, i) => typeof x === "string" ? `> ${i + 1}. ${x}` : `> ${i + 1}. **${x.title ?? x.n}** — ${x.description ?? x.body}`).join("\n");
  return Object.entries(v).map(([k, x]) => `> **${k}:** ${x}`).join("\n>\n");
};
const ctxFor = (key) => {
  if (CONTEXT[key]) return CONTEXT[key];
  const hit = Object.keys(CONTEXT).filter((p) => key.startsWith(p + ".")).sort((a, b) => b.length - a.length)[0];
  return hit ? CONTEXT[hit] : ["—", "—", "—"];
};

const rows = [["site.description", SITE_DESCRIPTION], ...flatten(COPY)];
let md = `# Dalolx public site — copy brief

**Purpose:** everything you need to rewrite the site's words and make them stronger, without breaking anything true or legal.
**How to apply your rewrite:** replace the text in \`src/content/copy.ts\` (same keys, same structure). Nothing else changes. If you give me the new text, I'll drop it in and run the checks.

---

## 1. What Dalolx is — facts you may rely on

- Dalolx is a **small software studio** that designs and builds software **end to end**.
- It has **three founders**. All three are presented equally — no one is "the boss" on the site.
- The real client journey, in order: **send a brief → a person reads it and replies → quote and contract to review and sign → work delivered milestone by milestone → one dashboard to see messages, files and status**.
- The catalogue shows each service as **Available now**, **Company capability** (delivered through the company, scoped case by case), or **Coming soon** (not yet accepting projects).
- **Security work is only done on assets the client owns or is authorised to test, within a written scope.**
- People can start **without creating an account** (the contact form).
- Public projects are shown **only with the client's agreement**.

## 2. What you must NOT claim (the site must never say these unless they become true and provable)

- Numbers: clients served, projects shipped, years of experience, team size, revenue, uptime.
- Awards, certifications, partnerships, press mentions, "trusted by" logos.
- Guaranteed prices, timelines, outcomes, response times, "24/7 support".
- Technologies or services that aren't in your catalogue.
- Named clients or testimonials without written consent.
- Any "100% secure / unhackable" language.

## 3. Current voice (change freely)

Confident, plain, human. Short sentences. Talks to the visitor as "you" and about the studio as "we". No jargon, no hype words ("revolutionary", "cutting-edge", "world-class").

## 4. Limits the design imposes

Headings that animate line-by-line should stay short (the 3D hero, section headings): **≤ 8 words**. The three process cards are small on phones: **titles ≤ 4 words, descriptions ≤ 25 words**. Buttons: **2–5 words**.

## 5. Not covered here

- **Legal documents** (Terms, Privacy, Refunds, etc.) are not written by this site's code; the owner publishes them from the dashboard. They must come from / be reviewed by a lawyer.
- Form labels and error messages (functional text), founder bios (your own words, in \`src/content/founders.ts\`), and project descriptions (entered in the dashboard).

---

## 6. Every text block

`;
for (const [key, val] of rows) {
  const [where, job, limits] = ctxFor(key);
  md += `### \`${key}\`\n- **Where it appears:** ${where}\n- **Its job:** ${job}\n- **Limits / must stay true:** ${limits}\n- **Current text:**\n${render(val)}\n\n`;
}
md += `---

## 7. Prompt you can paste into your AI writer

> You are a senior brand copywriter. Rewrite the text blocks below for **Dalolx**, a small software studio with three founders that designs and builds software end to end (brief → quote & contract → milestone delivery → one dashboard). Keep it confident, plain and human; no hype words; no invented numbers, clients, awards or guarantees. Respect each block's word limits and the "must stay true" notes. Return the result in the same structure, key by key. Give two alternatives for the hero statement.
>
> [paste sections 1, 2 and 6 of this file]
`;
writeFileSync("docs/design/22_PUBLIC_SITE_COPY_BRIEF.md", md);
console.log("brief written:", rows.length, "blocks,", md.length, "chars");
