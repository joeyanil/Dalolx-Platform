# 10 — Public Site, SEO & Portfolio Specification

Expands Master Spec §18/§19.

## 1. Public pages

Homepage · Service pages (one per `services` entry, distinguishing `available`/`company_capability`/`coming_soon` — never blurred, per Master Spec §2.3) · Portfolio index + individual case-study pages · About/Team (`team_members`, deliberately decoupled from internal role data — a client never sees "Adonis, Founder — RBAC role: founder, owner: false") · Contact/project-request intake flow · Legal pages (Terms, Privacy, Refund/Cancellation, etc. per Master Spec §15, versioned).

## 2. Public/private route boundary

Public pages are server-rendered and cacheable at the edge (`01_SYSTEM_ARCHITECTURE.md` §3/§9); no per-user or authenticated data is ever rendered on a publicly-cacheable route. The authenticated app is entirely excluded from crawling and caching.

## 3. SEO requirements

Semantic HTML structure (proper heading hierarchy, not div-based fake headings) · per-page metadata (title/description) · Open Graph tags for shareability · `sitemap.xml` covering only public/indexable routes · `robots.txt` explicitly disallowing all authenticated dashboard routes · canonical URLs (important once the production domain settles, per the domain-agnostic requirement in Master Spec §21) · structured data (Organization/Service schema where appropriate) · fast page loads (§`09_DASHBOARD_UI_SPEC.md` §7 performance budgets apply to public pages too, generally with stricter targets since these are the pages search engines and first-time visitors judge).

## 4. Portfolio architecture (restated with publishing workflow)

Each `portfolio_projects` entry: title, client type, problem, solution, services provided, technologies, screenshots, architecture highlights, results, timeline, team contribution, full case-study body, `visibility` (`public`/`confidential`).

**Publishing workflow:** draft → founder review → publish. **[CONFIRMED — inviolable, not a style preference]** No fabricated projects, results, clients, or expertise, ever. If there are too few publishable projects at launch, the section launches intentionally small/"coming soon" rather than backfilled with invented work — this rule applies regardless of how tempting it is for early marketing.

## 5. Testimonials on the public site

Only `testimonials.visibility = 'public'` entries render publicly, and only where `client_consent_given = true` (Master Spec §14). The public page never implies a testimonial exists if it's actually sitting in `internal` review.

## 6. Cybersecurity service page — specific framing requirement

Per Master Spec §2.3 and `08_PAYMENT_COMMERCIAL_SPEC.md` §11: the cybersecurity service page's copy must explicitly frame the offering around client authorization and legitimate engagement scope — never implying general-purpose "hacking" capability divorced from an authorized engagement.
