# Dalolx public site — copy brief

**Purpose:** everything you need to rewrite the site's words and make them stronger, without breaking anything true or legal.
**How to apply your rewrite:** replace the text in `src/content/copy.ts` (same keys, same structure). Nothing else changes. If you give me the new text, I'll drop it in and run the checks.

---

## 1. What Dalolx is — facts you may rely on

- Dalolx is a **small software studio** that designs and builds software **end to end**.
- It has **two founders**: Adonis Gedion (COO) and J. Anley (CTO). Both are presented equally: same card, same size, no one is "the boss" on the site. Their responsibilities differ, their standing does not.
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
- Form labels and error messages (functional text), founder bios (your own words, in `src/content/founders.ts`), and project descriptions (entered in the dashboard).

---

## 6. Every text block

### `site.description`
- **Where it appears:** Google search snippet for the home page, link previews (WhatsApp, LinkedIn, X), and the fallback description for every page.
- **Its job:** Tells a stranger in one breath what Dalolx is.
- **Limits / must stay true:** Max ~155 characters to avoid being cut off. Must match what is true.
- **Current text:**
> Dalolx designs and builds software end to end — from the first conversation, through a signed contract, milestone by milestone, to something your team actually uses.

### `brand.tagline`
- **Where it appears:** Brand line (reserved; currently used as SEO/brand reference).
- **Its job:** Short descriptor of the business.
- **Limits / must stay true:** ≤ 5 words.
- **Current text:**
> Software design & development

### `brand.footerBlurb`
- **Where it appears:** Footer, bottom of every public page.
- **Its job:** A calm 1–2 sentence reminder of what Dalolx is.
- **Limits / must stay true:** ≤ 30 words.
- **Current text:**
> Software design and development — from the first conversation, through a signed contract, to something your team actually uses.

### `home.seoTitle`
- **Where it appears:** Browser tab and Google headline for the home page.
- **Its job:** First impression in search results.
- **Limits / must stay true:** ≤ 60 characters.
- **Current text:**
> Dalolx — software design & development

### `home.hero.eyebrow`
- **Where it appears:** Small gold label above the giant 3D "Dalolx" logo.
- **Its job:** Says the category in 3 words.
- **Limits / must stay true:** ≤ 5 words.
- **Current text:**
> Software design & development

### `home.hero.srSuffix`
- **Where it appears:** INVISIBLE. Read by screen readers and Google after the logo, so the page's main heading reads "Dalolx — software design and development".
- **Its job:** Accessibility + SEO.
- **Limits / must stay true:** Keep it a plain descriptor, starting with a dash.
- **Current text:**
>  — software design and development

### `home.hero.statement`
- **Where it appears:** The first sentence people read, directly under the 3D logo. Largest text on the page.
- **Its job:** The core promise: what you do and what makes you different.
- **Limits / must stay true:** ≤ 20 words. Must be something Dalolx genuinely does. No numbers or awards unless real.
- **Current text:**
> We build the software your business runs on, and we stay in the room while it ships.

### `home.hero.offerPrefix`
- **Where it appears:** The words BEFORE the typing animation. The animation then types real service names from your catalogue, e.g. "We offer Web Development".
- **Its job:** Introduces the rotating service names.
- **Limits / must stay true:** Must read naturally with ANY service name after it. Keep the trailing space.
- **Current text:**
> We offer 

### `home.hero.support`
- **Where it appears:** Paragraph under the typing line in the hero.
- **Its job:** Explains how working with Dalolx feels in practice.
- **Limits / must stay true:** ≤ 40 words. Describes the real process (brief → contract → milestones → one place to track).
- **Current text:**
> From a first conversation through a signed contract, milestone by milestone, to something your team actually uses. One thread of messages, one place to see where things stand.

### `home.hero.primaryCta`
- **Where it appears:** Gold button in the hero.
- **Its job:** The main action: start a project.
- **Limits / must stay true:** 2–4 words, starts with a verb.
- **Current text:**
> Start a project

### `home.hero.secondaryCta`
- **Where it appears:** Text link next to the gold button.
- **Its job:** Softer option for people not ready to start.
- **Limits / must stay true:** 2–4 words.
- **Current text:**
> See recent work

### `home.services.eyebrow`
- **Where it appears:** Small label above the 3D service ring section.
- **Its job:** Names the section.
- **Limits / must stay true:** ≤ 3 words.
- **Current text:**
> What we do

### `home.services.heading`
- **Where it appears:** Big heading above the 3D rotating service ring (animated line-by-line).
- **Its job:** Frames the services.
- **Limits / must stay true:** ≤ 8 words (it is animated).
- **Current text:**
> Built end to end, by one team.

### `home.services.blurb`
- **Where it appears:** Line under that heading.
- **Its job:** Reassures that the list is real and honest about availability.
- **Limits / must stay true:** 1 sentence. Services shown can be Available / Company capability / Coming soon — don't contradict that.
- **Current text:**
> Every service below is a real offering, with its current status stated plainly.

### `home.services.browseAll`
- **Where it appears:** Link under the 3D ring.
- **Its job:** Leads to the full services page.
- **Limits / must stay true:** 2–4 words.
- **Current text:**
> Browse all services

### `home.process.heading`
- **Where it appears:** Heading of the plain (phone / reduced-motion) version of the process section.
- **Its job:** Names the process.
- **Limits / must stay true:** ≤ 5 words.
- **Current text:**
> How a project runs

### `home.process.startText`
- **Where it appears:** Small hint on desktop BEFORE the scroll animation begins.
- **Its job:** Tells people to keep scrolling.
- **Limits / must stay true:** ≤ 6 words.
- **Current text:**
> How a project runs — scroll

### `home.process.endText`
- **Where it appears:** Line that appears at the END of the desktop scroll animation.
- **Its job:** A satisfying closing line.
- **Limits / must stay true:** ≤ 12 words.
- **Current text:**
> From first conversation to a product your team uses.

### `home.process.steps`
- **Where it appears:** Three cards: front shows the step name, flips (desktop scroll) to show the description. On phones they are three plain cards.
- **Its job:** Explains how a project actually runs.
- **Limits / must stay true:** EXACTLY 3 steps, in this real order: send a brief → quote & contract → build in milestones. Title ≤ 4 words, description ≤ 25 words (cards are small). Don't promise timelines, prices or guarantees.
- **Current text:**
> 1. **Tell us the idea** — Send a short brief. A person at Dalolx reads it and comes back to talk it through — no forms disappearing into a void.
> 2. **Agree the plan** — You get a quote and a contract to review and sign before any work starts, so scope and price are settled up front.
> 3. **Build in milestones** — Work is delivered milestone by milestone, with messages, files and status in one place you can check any time.

### `home.work.heading`
- **Where it appears:** Heading of the Recent work section (only appears when there is at least one public project).
- **Its job:** Introduces portfolio.
- **Limits / must stay true:** ≤ 3 words.
- **Current text:**
> Recent work

### `home.work.viewAll`
- **Where it appears:** Link beside that heading.
- **Its job:** Leads to all work.
- **Limits / must stay true:** ≤ 3 words.
- **Current text:**
> View all

### `cta.heading`
- **Where it appears:** Big banner near the bottom of most pages.
- **Its job:** Final nudge to get in touch.
- **Limits / must stay true:** ≤ 8 words.
- **Current text:**
> Have a project in mind?

### `cta.body`
- **Where it appears:** Line under the banner heading.
- **Its job:** Lowers the barrier to starting.
- **Limits / must stay true:** 1 sentence. "A person reads every brief" must stay true.
- **Current text:**
> Tell us what you want to build. A person reads every brief.

### `cta.button`
- **Where it appears:** Gold button in that banner.
- **Its job:** Action.
- **Limits / must stay true:** 2–5 words.
- **Current text:**
> Tell us about it

### `services.seoTitle`
- **Where it appears:** Tab/Google title of the Services page.
- **Its job:** SEO.
- **Limits / must stay true:** ≤ 60 chars.
- **Current text:**
> Services

### `services.seoDescription`
- **Where it appears:** Google snippet for the Services page.
- **Its job:** SEO.
- **Limits / must stay true:** ≤ 155 chars.
- **Current text:**
> What Dalolx builds — every service with its current availability stated plainly.

### `services.hero`
- **Where it appears:** Dark header on the Services page (eyebrow, title, lead).
- **Its job:** Explains that each service shows its real availability.
- **Limits / must stay true:** Title ≤ 12 words. Keep the promise about plain availability.
- **Current text:**
> **eyebrow:** Services
>
> **title:** What we build, and where each service stands.
>
> **lead:** Available now, delivered through the company, or coming soon — we say which, so you never have to guess.

### `services.empty`
- **Where it appears:** Shown ONLY if the services list is empty (e.g. before launch content is added).
- **Its job:** Keeps the page useful with no services.
- **Limits / must stay true:** Honest: don't imply services that don't exist.
- **Current text:**
> **heading:** Our catalogue is being prepared
>
> **body:** In the meantime, tell us what you need to build and we'll tell you honestly whether we're the right fit.
>
> **button:** Start a conversation

### `services.cta`
- **Where it appears:** Banner at the bottom of the Services page.
- **Its job:** Helps undecided visitors.
- **Limits / must stay true:** Heading ≤ 8 words.
- **Current text:**
> **heading:** Not sure which fits?
>
> **body:** Describe the problem — we'll point you to the right service, or tell you plainly if it isn't us.

### `services.detail.fallbackEyebrow`
- **Where it appears:** Small label on a service page if the service has no category.
- **Its job:** Fallback.
- **Limits / must stay true:** 1 word.
- **Current text:**
> Service

### `services.detail.technologiesHeading`
- **Where it appears:** Heading above the technology tags on a service page.
- **Its job:** Label.
- **Limits / must stay true:** 1–2 words.
- **Current text:**
> Technologies

### `services.detail.noDescription`
- **Where it appears:** Shown on a service page whose description is empty.
- **Its job:** Fallback.
- **Limits / must stay true:** 1 sentence.
- **Current text:**
> Tell us what you need and we'll scope it with you.

### `services.detail.comingSoonNote`
- **Where it appears:** Box on a service marked "Coming soon".
- **Its job:** Sets honest expectations.
- **Limits / must stay true:** Must stay clear that it isn't accepting projects yet.
- **Current text:**
> This service isn't accepting projects yet. You can still describe what you need and we'll tell you what we can do today.

### `services.detail.comingSoonCta`
- **Where it appears:** Button on a Coming-soon service.
- **Its job:** Action.
- **Limits / must stay true:** 2–5 words.
- **Current text:**
> Tell us what you need

### `services.detail.startCta`
- **Where it appears:** Button on a service page. {name} is replaced with the service name.
- **Its job:** Action.
- **Limits / must stay true:** Keep {name}.
- **Current text:**
> Start a {name} project

### `services.detail.briefPrefill`
- **Where it appears:** Pre-typed text in the contact form when someone clicks the button above. {name} = service name.
- **Its job:** Saves typing.
- **Limits / must stay true:** Keep {name}; end with a space.
- **Current text:**
> I'm interested in: {name}. 

### `services.detail.securityNotice`
- **Where it appears:** Shown automatically on ANY service whose name/category mentions security, cyber, pentest, etc.
- **Its job:** LEGAL/ETHICAL SAFEGUARD: states security work is only done with authorisation and written scope.
- **Limits / must stay true:** Do NOT weaken the meaning (authorised assets only, written scope, no third-party systems). Have a lawyer review the final wording.
- **Current text:**
> **title:** Authorised engagements only
>
> **body:** Security work is performed only against systems and assets you own or are explicitly authorised to test, within a written scope agreed with us before anything starts. We do not test third-party systems, and we do not accept engagements without documented authorisation from the asset owner.

### `portfolio.seoTitle`
- **Where it appears:** Tab/Google title for Work page.
- **Its job:** SEO.
- **Limits / must stay true:** ≤ 60 chars.
- **Current text:**
> Work

### `portfolio.seoDescription`
- **Where it appears:** Google snippet for Work page.
- **Its job:** SEO.
- **Limits / must stay true:** ≤ 155 chars.
- **Current text:**
> Selected projects delivered by Dalolx — only work our clients have agreed can be shown.

### `portfolio.hero`
- **Where it appears:** Dark header on the Work page.
- **Its job:** Introduces the portfolio.
- **Limits / must stay true:** Must keep the idea that only client-approved work is shown.
- **Current text:**
> **eyebrow:** Work
>
> **title:** Projects we've delivered.
>
> **lead:** Only work our clients have agreed can be shown appears here.

### `portfolio.empty`
- **Where it appears:** Shown ONLY when there are no public projects yet.
- **Its job:** Keeps the page honest and useful.
- **Limits / must stay true:** Don't imply existing clients/projects.
- **Current text:**
> **heading:** Case studies are on their way
>
> **body:** We publish a project only once the client has agreed. Until then, we're happy to talk through relevant experience directly.
>
> **button:** Talk to us

### `portfolio.detail`
- **Where it appears:** Labels on each case-study page (eyebrow, back link, banner).
- **Its job:** Navigation + CTA.
- **Limits / must stay true:** Short.
- **Current text:**
> **eyebrow:** Case study
>
> **backLink:** All work
>
> **ctaHeading:** Want something like this?
>
> **ctaBody:** Tell us what you're building.

### `about.seoTitle`
- **Where it appears:** Tab/Google title for About.
- **Its job:** SEO.
- **Limits / must stay true:** ≤ 60 chars.
- **Current text:**
> About

### `about.seoDescription`
- **Where it appears:** Google snippet for About.
- **Its job:** SEO.
- **Limits / must stay true:** ≤ 155 chars.
- **Current text:**
> Dalolx is a small studio that designs and builds software end to end, and keeps clients in the loop the whole way.

### `about.hero`
- **Where it appears:** Dark header on About page.
- **Its job:** Who Dalolx is.
- **Limits / must stay true:** Don't claim size, years or client counts unless true.
- **Current text:**
> **eyebrow:** About
>
> **title:** A small studio that stays in the room.
>
> **lead:** We design and build software end to end — from the first scoping conversation through delivery — and we keep you in the loop without status calls to schedule.

### `about.principles`
- **Where it appears:** Three cards on About page.
- **Its job:** What working with Dalolx is like.
- **Limits / must stay true:** EXACTLY 3. Each must describe something the platform really does (single dashboard, quote & contract up front, milestone delivery). Title ≤ 5 words, body ≤ 30 words.
- **Current text:**
> 1. **One place for everything** — Every project runs through the same dashboard our clients use to track it — messages, files, milestones and status in one thread.
> 2. **Scope agreed up front** — You see a quote and a contract before work starts, so price and deliverables are settled before anyone writes code.
> 3. **Milestone by milestone** — Work ships in stages you can review, so you're never waiting for a big reveal at the end.

### `about.teamHeading`
- **Where it appears:** Heading above the three founder cards.
- **Its job:** Label.
- **Limits / must stay true:** 1–3 words.
- **Current text:**
> The team

### `contact.seoTitle`
- **Where it appears:** Tab/Google title for Contact.
- **Its job:** SEO.
- **Limits / must stay true:** ≤ 60 chars.
- **Current text:**
> Contact

### `contact.seoDescription`
- **Where it appears:** Google snippet for Contact.
- **Its job:** SEO.
- **Limits / must stay true:** ≤ 155 chars.
- **Current text:**
> Send Dalolx a project brief. A person reads every one and replies with next steps.

### `contact.hero`
- **Where it appears:** Dark header on Contact page.
- **Its job:** Invites a brief.
- **Limits / must stay true:** Keep "no account needed" true.
- **Current text:**
> **eyebrow:** Contact
>
> **title:** Tell us what you want to build.
>
> **lead:** No account needed to start. Send a brief and we'll take it from there.

### `contact.nextStepsHeading`
- **Where it appears:** Heading of the 3-step list beside the form.
- **Its job:** Label.
- **Limits / must stay true:** ≤ 4 words.
- **Current text:**
> What happens next

### `contact.nextSteps`
- **Where it appears:** Numbered list beside the contact form.
- **Its job:** Tells people what happens after they submit.
- **Limits / must stay true:** EXACTLY 3, matching the real process. 1 sentence each. Don't promise reply times unless you will keep them.
- **Current text:**
> 1. We read your brief and reply to talk it through.
> 2. If it's a fit, you receive a quote and contract to review.
> 3. Once signed, work starts and you track it in your dashboard.

### `contact.emailPrompt`
- **Where it appears:** Small line above your email address(es).
- **Its job:** Offers an alternative to the form.
- **Limits / must stay true:** ≤ 4 words.
- **Current text:**
> Prefer email?

### `legal.seoTitle`
- **Where it appears:** Tab/Google title for Legal.
- **Its job:** SEO.
- **Limits / must stay true:** ≤ 60 chars.
- **Current text:**
> Legal

### `legal.seoDescription`
- **Where it appears:** Google snippet for Legal.
- **Its job:** SEO.
- **Limits / must stay true:** ≤ 155 chars.
- **Current text:**
> Dalolx terms, policies and agreements.

### `legal.hero`
- **Where it appears:** Dark header on Legal page.
- **Its job:** Introduces the documents.
- **Limits / must stay true:** Short.
- **Current text:**
> **eyebrow:** Legal
>
> **title:** Terms & policies.
>
> **lead:** The documents that govern working with Dalolx.

### `legal.notPublished`
- **Where it appears:** Shown on a legal page whose text hasn't been published from the owner dashboard yet.
- **Its job:** Honest placeholder.
- **Limits / must stay true:** Don't promise a date unless you'll keep it.
- **Current text:**
> This document is being finalized and will be published here before launch. In the meantime, contact us with any questions.

### `notFound.heading`
- **Where it appears:** 404 page headline.
- **Its job:** Friendly dead-end.
- **Limits / must stay true:** ≤ 8 words.
- **Current text:**
> We can't find that page.

### `notFound.body`
- **Where it appears:** 404 page text.
- **Its job:** Helps the visitor recover.
- **Limits / must stay true:** 1–2 sentences.
- **Current text:**
> It may have moved, or the link may be wrong. Here are a few good places to go instead.

---

## 7. Prompt you can paste into your AI writer

> You are a senior brand copywriter. Rewrite the text blocks below for **Dalolx**, a small software studio with three founders that designs and builds software end to end (brief → quote & contract → milestone delivery → one dashboard). Keep it confident, plain and human; no hype words; no invented numbers, clients, awards or guarantees. Respect each block's word limits and the "must stay true" notes. Return the result in the same structure, key by key. Give two alternatives for the hero statement.
>
> [paste sections 1, 2 and 6 of this file]
