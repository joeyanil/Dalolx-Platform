# Dalolx — Browser/HTTP Security Hardening Architecture

**Status:** documentation and gap analysis only. Nothing in this document has been implemented — no header, no config, no code. Every recommendation here is new relative to the 24-document spec package and `DALOLX_IMPLEMENTATION_BLUEPRINT.md`; where the spec package already said something relevant (e.g., caching, secrets, CSP wasn't mentioned at all), that's cited, not re-derived from nothing.
**Relationship to the existing architecture:** Master Spec, `01_SYSTEM_ARCHITECTURE.md`, and `04_AUTH_SECURITY_SPEC.md` cover authentication, authorization, RLS, tenant isolation, server-only secrets, and rate limiting in real depth. None of the 24 documents defines an HTTP response-header policy, a CSP, explicit cookie attributes, a CORS policy, or a browser-facing vulnerability defense matrix — this document is net-new, not a restatement.
**Goal A vs. Goal B (kept separate throughout, per the request):** Goal A is the external HTTP/browser posture a scanner measures. Goal B is application security (no IDOR, no SQLi, no tenant escape, etc.) — already substantially covered by the RLS/RBAC architecture in the blueprint. **An A+ header score does not imply Goal B is met, and a hardened Goal B does not imply Goal A is met.** Both are audited independently below, and §18 explicitly cross-checks whether the *architecture* — not just this document — actually defines both.

---

## 1. HTTP security-header policy

| Header | Classification | Value | Applies to | Why |
|---|---|---|---|---|
| `Strict-Transport-Security` | **[REQUIRED]** | `max-age=63072000; includeSubDomains; preload` | every response | Cloudflare terminates TLS for every request regardless — HSTS just tells the browser to never *try* HTTP again. Two-year max-age + preload is standard practice once the domain is finalized (Master Spec §24 item 5); until then, ship a shorter `max-age` (e.g., 6 months) and raise it once the domain is stable — submitting to the HSTS preload list is effectively permanent. |
| `Content-Security-Policy` | **[REQUIRED]** | see §3 | every HTML response | The single highest-leverage header against XSS. Not meaningfully applicable to JSON API responses (no script execution context), but see the `frame-ancestors`/`base-uri` note below — those directives still matter even on non-HTML responses that could theoretically be framed or navigated to. |
| `X-Content-Type-Options` | **[REQUIRED]** | `nosniff` | every response, HTML and API alike | Zero downside, stops MIME-sniffing-based XSS on responses that shouldn't be interpreted as HTML (this matters most for `/api/**` responses and any user-uploaded content served with a wrong/missing content-type). |
| `Referrer-Policy` | **[REQUIRED]** | `strict-origin-when-cross-origin` | every response | Default-safe, avoids leaking full authenticated URLs (which could contain, e.g., a project ID) to external referrers, while still allowing normal same-origin/analytics-free operation. |
| `X-Frame-Options` | **[RECOMMENDED]** | `DENY` (or `SAMEORIGIN` if an embed use case ever appears) | every HTML response | Legacy header, superseded by CSP `frame-ancestors` for modern browsers, but costs nothing and covers the handful of older browsers that don't honor `frame-ancestors`. Belt-and-suspenders, not redundant enough to skip. |
| CSP `frame-ancestors` | **[REQUIRED]** | `'none'` on `(client)`/`(team)`/`(owner)`; `'self'` on `(public)` | see above | The actual modern clickjacking defense. Public marketing pages get `'self'` in case Dalolx ever wants to embed its own portfolio pages in a future iframe context; every authenticated surface gets `'none'` — there is no legitimate reason a dashboard page is ever framed. |
| `Cross-Origin-Opener-Policy` | **[RECOMMENDED]** | `same-origin` | every HTML response | Isolates the browsing context group, blocking `window.opener`-based cross-window attacks (tab-napping). **[CONTEXT-DEPENDENT]** if Google OAuth (`04` §1, still `[NEEDS DECISION]`) is implemented as a popup rather than a redirect flow, this may need `same-origin-allow-popups` on the login page specifically — decide the OAuth flow shape before finalizing this value. |
| `Cross-Origin-Resource-Policy` | **[RECOMMENDED]** | `same-origin` by default; `cross-origin` explicitly on the R2-served `portfolio_public` category only | resource responses | Portfolio images are meant to be shareable/embeddable (case studies referenced elsewhere) — deliberately looser there. Everything else (private files, API JSON) defaults to `same-origin`, which is the actually-relevant Invariant-8-adjacent control at the browser layer. |
| `Cross-Origin-Embedder-Policy` | **[NOT APPROPRIATE]** | — | — | Only earns its cost (requiring CORP on every cross-origin resource, including fonts) if the app needs `SharedArrayBuffer`/high-resolution timers — nothing in the spec package suggests Dalolx ever will. Do not add this speculatively. |
| `Permissions-Policy` | **[RECOMMENDED]** | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()` at minimum | every HTML response | Dalolx has no legitimate use for any of these browser capabilities anywhere in the spec — deny by default. Revisit only if a specific future feature (never mentioned in the package) needs one. |
| `Cache-Control` on authenticated responses | **[REQUIRED]** | `private, no-store` on every `(client)/(team)/(owner)` page and every `/api/**` response that returns user data | authenticated routes | This is the header-level enforcement of the caching boundary the architecture already asserts in prose (`01` §9) — see §10 below for why this needs explicit verification, not just a stated intention. |
| `Server` / `X-Powered-By` | **[REQUIRED — remove/minimize]** | strip `X-Powered-By: Next.js` (`poweredByHeader: false` in `next.config.ts`); Cloudflare's own `Server` header is outside application control (see §12) | every response | Free information-disclosure reduction — doesn't stop a determined attacker (framework fingerprinting has other signals) but removes the laziest one. |

---

## 2. Security-scanner acceptance suite

An **A+/excellent** result is the *target*, not the *definition*, of done — §16/§17 make this explicit as a permanent caveat in the DoD, not a one-time disclaimer.

| Scanner class | What it actually checks | Controlled by |
|---|---|---|
| SecurityHeaders-style header grading | presence + correctness of the headers in §1 | **application** (Next.js `middleware.ts`/`next.config.ts`) |
| Mozilla HTTP Observatory-style checks | headers above + CSP quality scoring (penalizes `unsafe-inline`/broad allowlists) + cookie flags + subresource integrity | **application**, mostly — CSP quality specifically depends on §3's design discipline |
| HTTPS/TLS configuration (protocol versions, cipher suites, cert chain) | TLS 1.2+/1.3, no weak ciphers, valid chain | **Cloudflare** — Dalolx's application code has zero control over TLS termination; see §12 |
| Redirect checks (HTTP→HTTPS, canonical host) | a single-hop, correct redirect chain | **Cloudflare edge rule + DNS**, not application code (§12) |
| Cookie security checks | `Secure`/`HttpOnly`/`SameSite` on every cookie | **application** (Supabase Auth cookie config via `@supabase/ssr`, §4) |
| Mixed-content checks | no `http://` sub-resources on an `https://` page | **application** — every asset reference (fonts, R2 images) must be protocol-relative or explicitly `https://` |
| Exposed-information checks | no leaked stack traces, source maps, `.env`, `.git` | **application** for error handling (§8); **Cloudflare/build config** for whether source maps are publicly served (they should not be, or should be uploaded to an error tracker instead of shipped — [NEEDS DECISION] once an error-tracking vendor is chosen, not specified anywhere in the package) |
| Unexpected server/framework headers | `Server`, `X-Powered-By`, version strings | **mixed** — see §1's last row |

**Not applicable to Dalolx:** anything scanner-specific to server-rendered PHP/legacy stacks (e.g., PHP session-cookie-name checks) — noted so a future implementer doesn't chase a scanner category that doesn't map to this stack.

---

## 3. Content Security Policy

**Design principle applied:** every directive starts at the tightest value that doesn't break a real, named requirement; nothing is loosened for developer convenience (explicitly required by the prompt, and good practice regardless).

**Third-party origin inventory — every one Dalolx's browser code could legitimately talk to:**

| Origin | Purpose | Needed on | Removable? |
|---|---|---|---|
| `https://<project>.supabase.co` | Auth, Postgres via PostgREST, Realtime (`wss://`) | every authenticated page | No — this is the database/auth backend, not optional |
| `https://<r2-public-domain>` (final domain **[PENDING — BUSINESS]**, Master §24) | `portfolio_public` images/media | public portfolio pages | No, but scope narrowly — only the bucket's public-media path, never the whole R2 account |
| Google Fonts (`fonts.googleapis.com`/`fonts.gstatic.com`) | Inter / JetBrains Mono / Noto Sans Ethiopic (`16_DESIGN_SYSTEM.md` §2) | every page | **[NEEDS DECISION, RECOMMENDATION: remove it]** — self-host the three font families as static assets served from Dalolx's own origin. This is strictly better for CSP (one fewer external origin, no `font-src`/`style-src` exception needed for Google's stylesheet-injection loading pattern), for privacy (no font-request telemetry to Google), and for performance (no extra DNS/TLS handshake) — there is no requirement anywhere in the spec that pins this to Google Fonts specifically. |
| Any analytics/chat/support widget | — | — | **Not currently specified anywhere in the 24-document package.** If one is added later (the roadmap section doesn't name one), it must come with an explicit CSP amendment in the same change, never silently. Flagged here so "add analytics" doesn't become an unreviewed CSP hole later. |
| Google OAuth (`accounts.google.com`) | optional sign-in provider | login page only | **[CONTEXT-DEPENDENT]** — only if `04` §1's `[NEEDS DECISION]` on OAuth resolves to "yes." If added, scope the exception to the login route only, not site-wide. |

**Directive-by-directive:**

| Directive | Value | Reasoning |
|---|---|---|
| `default-src` | `'self'` | Deny-by-default baseline; every other directive is an explicit, justified exception to this. |
| `script-src` | `'self' 'nonce-{per-request}' 'strict-dynamic'` — **strict routes only; public marketing routes differ, see Addendum A** | **[RECOMMENDATION]** nonce-based, generated fresh per request in `middleware.ts` and threaded through to Next.js via its built-in nonce support, rather than a static hash list (which breaks on every deploy that changes a bundle) or `'unsafe-inline'` (which defeats the point of having a CSP at all — never used, full stop). `strict-dynamic` lets Next's own dynamically-injected chunk-loading scripts run without allowlisting every hash. |
| `style-src` | `'self' 'nonce-{per-request}'` | Tailwind compiles to static CSS files under `'self'` already; the nonce covers any framework-injected `<style>` tag (React 19/Next may inject a small number for streaming). No `'unsafe-inline'`. |
| `img-src` | `'self' data: https://<r2-public-domain>` | `data:` is needed for small inlined SVG icons (`lucide-react` icons render as inline SVG, not `<img>`, so this is actually for any base64 placeholder/blur-up images, not the icon set itself — verify at implementation time whether it's needed at all before including it). |
| `font-src` | `'self'` | Assumes the self-hosting decision above; if Google Fonts is kept instead, add `fonts.gstatic.com` here and `fonts.googleapis.com` to `style-src`. |
| `connect-src` | `'self' https://<project>.supabase.co wss://<project>.supabase.co` | REST/RPC calls and the Realtime WebSocket — both required, neither optional. |
| `frame-src` | `'none'` | Dalolx embeds nothing. If Google OAuth uses an iframe-based flow rather than full redirect, this needs a narrow exception — verify the exact flow shape before finalizing. |
| `object-src` | `'none'` | No Flash/plugin content anywhere, ever — zero cost to lock this down completely. |
| `base-uri` | `'self'` | Blocks a classic XSS-to-full-page-hijack technique (attacker-injected `<base>` tag rewriting all relative URLs) even if a script injection somehow occurred elsewhere. |
| `form-action` | `'self'` | All Dalolx forms submit to Dalolx's own API routes; add the OAuth provider's origin only if/when implemented. |
| `worker-src` | `'self'` | Covers any Web Worker Next.js's build tooling introduces; no third-party workers. |
| `manifest-src` | `'self'` | For the PWA manifest referenced in `09_DASHBOARD_UI_SPEC.md` §5. |
| `media-src` | `'self' https://<r2-public-domain>` | Only relevant if portfolio media ever includes video — included pre-emptively since `portfolio_media` doesn't restrict to images in the schema. |
| `upgrade-insecure-requests` | included | Belt-and-suspenders alongside HSTS — free. |

**Where this actually lives:** `middleware.ts` (nonce generation + header injection, since it needs to run per-request and Next.js's own nonce propagation expects this pattern) is the primary candidate. **[NEEDS DECISION/VERIFICATION]** whether `next.config.ts`'s static `headers()` function survives the OpenNext-for-Cloudflare build step unchanged — adapter-specific header handling should be verified empirically once Phase 0 has a real deploy, not assumed from Next.js's vanilla-Node behavior. Until verified, `middleware.ts` is the safer implementation point since it's part of the Worker's own request pipeline regardless of adapter internals.

---

## 4. Cookie and session hardening

| Attribute | Value | Reasoning |
|---|---|---|
| `Secure` | always | Non-negotiable, zero cost — Cloudflare terminates TLS for every real request. |
| `HttpOnly` | always, on the Supabase session/refresh cookies | Prevents any XSS that does occur from directly exfiltrating the session token — a second layer behind CSP, not a replacement for it. |
| `SameSite` | `Lax` | `Strict` would break the "click an email link → land logged in" pattern that invitation-accept and password-reset flows rely on (`03_API_CONTRACTS.md` §1); `Lax` still blocks the classic cross-site POST-based CSRF pattern for state-changing requests, which is the actual threat model here — see the CSRF note below for why `Lax` is sufficient given this stack's request shape. |
| Cookie domain | the exact production hostname, never a wildcard parent domain | No subdomain currently needs to share the session (no separate `app.` vs `www.` split in the architecture) — scope as narrowly as the deployment shape allows. |
| Cookie path | `/` (Supabase's default) | No narrower path is meaningful here since the whole app is one Next.js deployment. |
| Session lifetime | governed by Supabase Auth's own access/refresh token expiry, not reinvented | `04_AUTH_SECURITY_SPEC.md` doesn't specify exact durations — **[NEEDS DECISION]**, same category as the rate-limit defaults already flagged in the blueprint (§9/§13 finding #9 there). |
| Refresh-token handling | rotated on use, revocable server-side | Already implied by "a suspended account's existing session dies immediately" (blueprint §9) — the mechanism *is* refresh-token revocation; worth stating explicitly here as the concrete technique. |
| Session revocation on suspend/logout/password-reset | required | `04` covers this at the auth-flow level; this document adds only the cookie-layer consequence: revocation must actually invalidate the *cookie's* backing session server-side, not just stop the client from sending it. |
| Reauthentication / step-up | short-lived, separate token, not a cookie-attribute change | Already specified in `04` §6 — noted here only to confirm it doesn't need any *additional* cookie hardening beyond what's already listed; it's a separate credential, not a cookie flag. |

**CSRF, explicitly:** this stack's mutations go through `fetch()` calls from the app's own JavaScript to same-origin `/api/**` routes, not classic `<form action="cross-site">` submissions — combined with `SameSite=Lax` (which already blocks cross-site simple-form POSTs) and the fact that every mutating route requires a real Supabase session cookie that a cross-origin page cannot read or forge, the baseline is reasonably solid. **[RECOMMENDATION]** still add an explicit double-submit or origin-check pattern (verifying the `Origin`/`Referer` header matches the expected host on every state-changing `/api/**` request) as defense-in-depth on top of `SameSite`, consistent with Invariant 0 — don't rely on one cookie attribute alone for a whole threat class. **Fixation resistance:** Supabase issues a fresh session on login rather than reusing a pre-auth session identifier, which is the standard mitigation — verify this is actually true of the specific `@supabase/ssr` flow used, rather than assuming, once Phase 2 is implemented.

---

## 5. Input and output security model

| Input class | Schema validation | Size limit | Normalization | Output encoding / storage rule |
|---|---|---|---|---|
| JSON bodies | zod, `src/validation/*.ts` (already the pattern — `submitPaymentSchema` etc.) | **[NEEDS DECISION]** no request-size cap specified anywhere; add a `Content-Length` ceiling per route class (small for most, larger only for the few that legitimately need it) | zod's own coercion only — no silent type-widening | React's default JSX escaping handles rendering; never `dangerouslySetInnerHTML` on any user-supplied field anywhere in the codebase (message bodies, project descriptions, quote text, contract text, portfolio content, notification content) |
| Query/path params | zod `.uuid()`/`.enum()` etc. on every dynamic segment, per the pattern already shown in `payments/[id]/verify/route.ts` | trivial (short strings) | — | never interpolated into a raw SQL string anywhere — every DB access in this codebase goes through the Supabase client's parameterized query builder or an RPC call with typed args, never string concatenation |
| Uploaded filenames | never trusted as a storage path — `files.storage_key` is server-generated and opaque (Invariant 8), the user-supplied filename is stored only as display metadata | R2/`system_settings.rate_limit.file_upload_per_hour` | strip path separators from the *display* filename before storing it as metadata, even though it's never used as a path | display filename is rendered as text, never as a link target or executed |
| MIME type / file metadata | validated server-side against `file_category`'s allowed types (`07_FILE_STORAGE_SPEC.md`), **never trusted from the client's `Content-Type` alone** | — | — | see §6 "file security" below for the fuller threat list (polyglots, extension spoofing) |
| Message content | zod length cap (`system_settings.rate_limit.messages_per_minute` governs rate, but a per-message length cap is a separate, currently unspecified value — **[NEEDS DECISION]**) | per above | trim, but preserve user formatting — no HTML sanitization needed if rendering stays in React's escaped-by-default model and no rich-text/HTML input is ever accepted (confirm this stays true before adding a rich-text editor later) | rendered as plain text/markdown-if-ever-added, never raw HTML |
| Project/quote/contract/portfolio/notification text | same pattern as messages | field-specific caps, **[NEEDS DECISION]** on exact numbers | — | same |
| Redirect targets (e.g., post-login return URL) | **[ARCHITECTURE GAP]** not mentioned anywhere in the package, but any "return to where you were" flow needs one | — | must be validated as a same-origin relative path, never an absolute/external URL — this is the concrete open-redirect defense, see §6 |
| Sort/filter/pagination params | zod `.enum()` against an explicit allowlist of sortable columns, never a raw column name passed through to the query | — | — | prevents both injection and information disclosure about schema internals via error messages |
| CSV/report export params | same allowlist pattern | **[ARCHITECTURE GAP]** `reports/[report]` endpoint exists in the blueprint's API inventory but has no defined size/row-count ceiling — add one before Phase 8 builds the reports UI, since an unbounded export is also an availability risk (§6) |
| Webhook payloads | **none currently exist in the architecture** — no third-party payment processor, no external webhook source anywhere in the 24-document package (payments are manually verified from screenshots, per `08_PAYMENT_COMMERCIAL_SPEC.md`) | n/a | n/a | noted so this doesn't get silently assumed necessary; if a payment gateway is ever added, it needs its own signature-verification design, not covered here |

**Zod is necessary, not sufficient** — it enforces shape and type, not the business-logic and injection concerns above; every row's "output encoding / storage rule" column is the part zod alone doesn't cover, and where the actual XSS/injection defense lives.

---

## 6. Web vulnerability defense matrix (Dalolx-specific)

| Category | Threat | Dalolx-specific defense | Status |
|---|---|---|---|
| **Injection** | SQL injection | 100% of DB access via Supabase's parameterized client or typed RPC calls — no raw string-built SQL anywhere in the scaffold (confirmed by inspection during the reconciliation audit, see that document) | architecture sound, must stay this way as more routes are written |
| | Command/shell injection | No route ever shells out to a subprocess with user input — nothing in the architecture needs to (no image processing, no ffmpeg, no PDF generation from user content mentioned) | n/a by design — flag if this assumption ever changes |
| | Template injection (SSTI) | No server-side template engine renders user-controlled strings as template source (React/JSX isn't vulnerable to classic SSTI the way Jinja2/Twig are) | n/a by design |
| | Header/log injection | Any user-supplied string written into a log line or response header must be validated/escaped first — **[ARCHITECTURE GAP]**, not explicitly called out anywhere; add as an explicit rule in `src/server/audit/log.ts`'s and any future logger's contract | needs an explicit rule, cheap to add |
| | LDAP/NoSQL injection | n/a — Postgres only, no LDAP anywhere | n/a |
| **Browser attacks** | Reflected/stored/DOM XSS | CSP (§3) + React's default escaping + the "never `dangerouslySetInnerHTML` on user content" rule (§5) | three independent layers, consistent with Invariant 0 |
| | Clickjacking | `frame-ancestors` + `X-Frame-Options` (§1) | covered |
| | CSRF | `SameSite=Lax` + same-origin fetch pattern + recommended Origin-check (§4) | covered, with one recommended addition |
| | Cross-origin data leakage | CORS policy (§9) + CORP (§1) | covered |
| | Unsafe `postMessage` | **not currently used anywhere in the architecture** (no iframe/popup communication specified) — if ever added (e.g., an OAuth popup flow), every `postMessage` listener must validate `event.origin` explicitly | n/a today, flag for future |
| | Open redirects | see §5's redirect-target validation rule | needs the explicit allowlist rule added at implementation time |
| **Access control** | IDOR / BOLA | This is what the RLS architecture in the blueprint (§5 invariant map) is *for* — every resource lookup is scoped through `fn_is_org_member`/`fn_is_project_accessible`, never a bare `WHERE id = $1` | architecture sound; the reconciliation audit checks whether it's actually applied everywhere it needs to be |
| | Horizontal/vertical privilege escalation | RBAC (`fn_has_permission`) + RLS, two independent layers per Invariant 0 | covered |
| | Organization/project/conversation/file-scope escape | Invariants 3/7/8 respectively | covered |
| | Owner-only action bypass | Invariant 1 — function-gated, no direct write path | covered |
| **Server-side attacks** | SSRF | **[ARCHITECTURE GAP]** — no route currently fetches a URL supplied by the client (no "import from URL" feature anywhere in the spec), so there's no SSRF surface *today*. This is a "stay this way" item: if any future feature fetches a user-supplied URL server-side (e.g., a link-preview feature), it needs an explicit allowlist/deny-private-IP-ranges design before it ships — not covered because nothing currently needs it, not because it was overlooked. |
| | Path traversal / LFI | `files.storage_key` is server-generated (Invariant 8) — no user input ever becomes a filesystem or R2 object path | covered by design |
| | Request smuggling / host-header attacks | Cloudflare-terminated, single well-known origin — application code should still avoid trusting the `Host` header for anything security-sensitive (e.g., building absolute URLs) and use a config value instead | **[RECOMMENDATION]** — audit any `request.headers.get("host")` usage once real routes exist |
| | Cache poisoning/deception | see §10 | covered there |
| | HTTP parameter pollution | zod schemas parse named, typed fields — a duplicated query param doesn't have an ambiguous "which one wins" path the way loose `req.query.x` access can | low risk by the framework's own request-parsing model, verify at implementation time |
| **File security** | Unrestricted upload / malicious MIME / extension spoofing / polyglot files | Presigned upload with server-side `complete` verification (`07_FILE_STORAGE_SPEC.md` §1) checks the *actual* object after upload, not just a client-asserted content-type — **[RECOMMENDATION]** add real magic-byte/content sniffing at the `complete` step, not just trusting R2's stored content-type, which itself can be client-set at PUT time | partially covered by architecture, needs the magic-byte check added explicitly |
| | Oversized uploads / archive bombs | size limit enforceable via the presigned URL's policy conditions (R2/S3-compatible presigned POST supports this) — **[NEEDS DECISION]** exact per-category size ceilings aren't specified anywhere | needs concrete numbers |
| | Public-vs-private exposure / object enumeration | non-guessable `storage_key`, `file_access` grant table, presigned GET (Invariant 8) | covered |
| | Presigned URL abuse | short expiry (already specified), and — **[RECOMMENDATION]** — scope each presigned URL to exactly one object, never a prefix, so a leaked URL can't be walked to enumerate siblings | mostly covered, one addition |
| | Metadata leakage (EXIF, etc.) | **[ARCHITECTURE GAP]** — not addressed anywhere; portfolio images uploaded by the team could carry EXIF geolocation data. Recommend stripping EXIF on any image entering the `portfolio_public` category specifically (privacy, not a security vuln per se, but worth a line in the file pipeline) | new finding, add to Phase 5/9 |
| **Auth attacks** | Credential stuffing / brute force | rate limiting (`04` §7, values still `[NEEDS DECISION]`) | architecture sound, values pending |
| | Account enumeration | password-reset-request "never reveals whether the email exists" is already explicit in `03_API_CONTRACTS.md` §1 — the *same* discipline needs to apply to the registration endpoint's error message (a distinct "email already registered" error is a classic enumeration leak) — **[RECOMMENDATION]**, worth deciding deliberately rather than defaulting to the more helpful-sounding error message | needs an explicit decision at Phase 2 |
| | Session fixation | see §4 | covered |
| | Invitation-token / password-reset-token abuse | single-use, expiring tokens — implied by the existing flows but the exact expiry windows are `[NEEDS DECISION]` alongside the rate-limit defaults | covered in shape, values pending |
| | Race conditions | payment verification is idempotent and the RLS/trigger layer makes a double-verify a safe no-op (proven in the reconciliation audit's DB re-verification) — the same discipline needs deliberate attention on any other "only one person should win" action (e.g., two founders verifying the same payment simultaneously — the DB-level `for update` row lock in `fn_verify_payment` already handles this correctly) | verified sound for payments specifically; worth a deliberate pass over milestone-approval and refund-approval for the same race shape |
| **Availability/abuse** | Expensive-query / pagination / export abuse | `system_settings` rate-limit keys exist for messages/uploads/registration; **no rate-limit key exists yet for reports/export or for general read-heavy list endpoints** — **[ARCHITECTURE GAP]**, add `rate_limit.export_per_hour` and consider a max-page-size ceiling on every paginated endpoint | new finding |
| | Job-runner abuse | jobs run on a schedule, not a user-triggerable endpoint — no direct abuse surface as designed | covered by design |
| **Supply chain** | Vulnerable/malicious dependencies | `npm audit`/Dependabot or equivalent in CI — **not currently in `ci.yml`** (the reconciliation audit flags this as a gap in that document; noted here as the security-relevant consequence) | gap, cross-referenced |
| | Lockfile integrity | **no `package-lock.json` currently committed** (confirmed during the reconciliation audit — `npm install` hasn't successfully completed even once against the real `package.json`) | gap, cross-referenced, see that document for the concrete evidence |
| | Dangerous postinstall scripts | `npm ci --ignore-scripts` in CI where feasible, or an explicit allowlist review of which dependencies need install scripts | **[RECOMMENDATION]**, not yet in `ci.yml` |
| | Secret leakage via build output | already covered by the blueprint's deploy-smoke "grep the client bundle for the service-role key" step — extend that same grep to check for *any* `SUPABASE_SERVICE_ROLE_KEY`-shaped or `R2_SECRET_ACCESS_KEY`-shaped string, not just the literal env var name, since a leaked value wouldn't necessarily be labeled | **[RECOMMENDATION]**, strengthens an already-planned check |

OWASP Top 10:2025 categories not given their own row above (e.g., a dedicated "Insecure Design" or "Security Misconfiguration" bucket) are addressed distributed across the rows here and across the blueprint's invariant-enforcement map — not omitted, just not force-fit into a category-by-category retelling where the concrete finding fits better under a specific technique.

---

## 7. API security model

Every route in the architecture should follow this pipeline; deviations are what "insecure design" looks like concretely for this app, not an abstract category.

```
REQUEST → transport validation → authentication → authorization → tenant/scope derivation
        → schema validation → business-rule validation → domain operation
        → DB/RLS enforcement → side effects → audit/logging → safe response
```

| Pipeline stage | Concrete Dalolx mechanism | Where |
|---|---|---|
| Transport validation | HTTPS-only (Cloudflare), method allowlist (Next.js route handlers only export the methods they support — an unsupported method is a 405 by the framework, not a app-level check) | Cloudflare + Next.js routing |
| Authentication | `createServerSupabaseClient().auth.getUser()` | every route handler, per the pattern in `payments/[id]/verify/route.ts` |
| Authorization | `fn_has_permission` (RBAC) | route handler, before the mutation |
| Tenant/scope derivation | derived from the session + a DB lookup, never trusted from a client-supplied `organization_id`/`project_id` alone | route handler + RLS as the backstop |
| Schema validation | zod, `src/validation/*.ts` | route handler, before touching the DB |
| Business-rule validation | domain functions (`src/domain/**`) or DB functions (`fn_transition_project_status` etc.) | both — deliberately two layers per Invariant 0 |
| Domain operation | the actual mutation, via a narrow, named function, never a raw table write for anything sensitive | `src/server/**` / DB `SECURITY DEFINER` functions |
| DB/RLS enforcement | every table, every role, per `02_DATABASE_SPEC.md` §14 and migration `0013` | Postgres |
| Side effects | notification events, audit writes | `src/server/notifications/*`, `src/server/audit/log.ts` |
| Audit/logging | `writeAuditEvent()` | same call site as the mutation, same transaction where possible |
| Safe response | no stack traces, no internal IDs beyond what the client legitimately needs, correct status code | route handler — see §8 |

**Per-endpoint properties every route needs (not yet formalized as a checklist anywhere in the package):** max request size, allowed `Content-Type` (reject anything but `application/json` on JSON endpoints — don't silently accept `multipart/form-data` on a route that isn't expecting a file), rate limit bucket, idempotency behavior (already specified per-endpoint in the blueprint's §7 API inventory), and an explicit error-message policy (§8). **Endpoints most dangerous if the UI is bypassed and the route is called directly** — worth naming explicitly rather than leaving implicit: `payments/:id/verify`, `payments/:id/reject`, `refunds`, `system-owners/transfer`, `contracts/:id/accept`, `milestones/:id/approve`. Every one of these already has a DB-level backstop per the blueprint's invariant map (§5 there) — named here specifically because "the UI prevents it" must never be the *only* reason one of these is considered safe.

---

## 8. Error handling and information disclosure

| Category | Definition | Goes to browser? | Goes to logs? |
|---|---|---|---|
| **PUBLIC ERROR** | A safe, generic message + the right HTTP status (`"forbidden"`, `"payment already verified"`, `"invalid input"`) | Yes | Yes, with full context attached server-side |
| **SAFE LOG** | Structured operational detail (request ID, route, timing, non-sensitive params) | No | Yes |
| **SECURITY EVENT** | Auth failures, authorization denials, suspicious patterns — written to `security_events`, not just a text log | No (generic error only) | Yes, structurally (the DB table itself, not just a log line) |
| **INTERNAL DEBUG INFORMATION** | Stack traces, SQL error text, file paths, dependency versions, service-role-adjacent detail | **Never**, in any environment — there is no "dev mode is more permissive" exception once real user/client data can reach the system, and given the single-environment model (blueprint §11), there's no separate staging where looser rules would even be safe to practice with | Yes, to the error tracker/logs only |

**Concretely:** every route handler's catch-all error path returns a generic message + status code (the pattern already shown in `payments/[id]/verify/route.ts`, which maps specific known error substrings to specific status codes rather than ever forwarding `error.message` verbatim when the message could originate from Postgres). **[RECOMMENDATION]** formalize this as a shared `toSafeApiError()` helper in `src/lib/` so every route handler uses the same mapping logic instead of each one reinventing it — the alternative (each route hand-rolling its own try/catch) is exactly the kind of duplicated logic §9 of the reconciliation audit is asked to watch for.

---

## 9. CORS and cross-origin policy

Dalolx's `/api/**` routes are called **only** from Dalolx's own front-end, same-origin, via `fetch()` — there is no public, third-party-consumable API in the architecture (no partner integrations, no public developer API mentioned anywhere in the 24 documents; the future external-developer marketplace is `[ROADMAP]` and explicitly out of scope).

| Question | Answer |
|---|---|
| Trusted origins | the production origin only — no wildcard, ever |
| Credentialed requests | same-origin only; there is no cross-origin caller that should ever receive a `Access-Control-Allow-Credentials: true` response |
| Do public endpoints need CORS at all | No — even the public marketing/portfolio pages are consumed as normal page loads, not as a cross-origin API by some other site. **[RECOMMENDATION]** the default posture should be **no CORS headers at all** (same-origin-only, browser default) rather than an permissive-then-restricted `Access-Control-Allow-Origin` — don't add a CORS policy where the honest answer is "nothing cross-origin should be calling this." |
| Preflight behavior | irrelevant under the above — if this ever changes (e.g., a future public API), preflight handling needs its own explicit design, not a copy-paste of a permissive default |

**[ARCHITECTURE GAP]** worth naming precisely: nothing in the 24-document package says "there is no public API," it's simply never mentioned as existing — this document is choosing the restrictive interpretation deliberately, consistent with the prompt's instruction to prefer restriction, and flags it as a decision rather than silently assuming.

---

## 10. Caching security

The architecture already states the boundary in prose (`01_SYSTEM_ARCHITECTURE.md` §9: public pages cacheable, authenticated dashboard data never edge-cached) — this section is what has to be *true in practice* for that sentence to hold, which is a materially different, stronger claim than the sentence existing.

| Risk | Concrete Dalolx mechanism |
|---|---|
| An authenticated response gets cached at Cloudflare's edge and served to a different user | Every `(client)/(team)/(owner)` route and every `/api/**` response carrying user data sets `Cache-Control: private, no-store` explicitly (§1) — Cloudflare's default caching behavior for dynamic/authenticated responses should already respect this, but **the header must actually be present on every such response**, not assumed from route-group placement alone. **[RECOMMENDATION]** add an automated check (part of §14's gates) that fails CI if any `(client)/(team)/(owner)` response is missing this header. |
| Cache-key confusion (e.g., a response varying by `Authorization`/cookie gets cached without `Vary` accounting for that) | Since authenticated routes are `no-store`, this mostly can't occur for them; for the small set of *public* pages that vary by something (none currently identified — there's no locale-switching or A/B mechanism in the spec), no `Vary` complexity exists yet. Flag if one is added later. |
| Cache poisoning via an unkeyed input (e.g., a header that influences the response but isn't part of the cache key) | Public pages are server-rendered from DB content only, not from request headers — low surface. Verify at implementation time that no public route ever reflects a request header into cacheable output. |
| Cache deception (attacker crafts a URL that looks static to the cache but is actually dynamic/authenticated) | Classic pattern is a URL like `/dashboard/settings/nonexistent.css` being cached as if static. Cloudflare's cache rules should key on the actual route, not a naive extension-based heuristic — **[NEEDS DECISION/VERIFICATION]** confirm the actual Cloudflare cache configuration doesn't use an extension-based "cache everything that looks like a static asset" rule, which is exactly what enables this attack class. |
| Sensitive API responses stored in a shared cache | `no-store` (§1) is the direct defense; also ensure no CDN-level "cache API responses for N seconds" rule is ever applied blindly to `/api/**` as a performance shortcut. |

---

## 11. Third-party resource inventory

| Origin | Purpose | Trust level | On authenticated pages? | Removable? | Failure behavior |
|---|---|---|---|---|---|
| `*.supabase.co` | Auth/DB/Realtime backend | Full (it's the backend, not a third party in the security-boundary sense) | Yes, everywhere | No | App is non-functional if unreachable — this is a genuine dependency, not an optional enhancement |
| R2 public domain | portfolio images/media | Medium (Dalolx-controlled bucket, but served from a CDN-fronted domain distinct from the main app origin) | Public pages only | No, but scope the CSP exception to the media path, not the whole domain if the platform allows path-scoped CSP sources (it generally doesn't — CSP is origin-level, not path-level — so scope by using a dedicated subdomain for public media if tighter isolation is ever wanted) | Broken images, non-fatal |
| Fonts | typography | **[RECOMMENDATION: eliminate by self-hosting]**, see §3 | if kept: everywhere | Yes — recommended removal | Fallback system font, non-fatal |
| Google OAuth | optional login method | Medium, well-known provider | login page only | Yes — it's still `[NEEDS DECISION]` whether this ships at all | Email/password login remains available |
| Analytics/chat/support widgets | — | n/a | n/a | **Not present in the architecture today** | n/a |

**Standing rule for anything added later, not just what's listed above:** every new third-party origin requires, in the same change, an entry in this table, a CSP amendment (§3), and an explicit answer to "does this belong on authenticated pages" — the default answer to that last question is no unless there's a specific, named reason.

---

## 12. HTTPS / TLS / domain hardening

| Control | Application-controlled? | Cloudflare-controlled? |
|---|---|---|
| HTTPS-only, HTTP→HTTPS redirect | No | Yes — Cloudflare's "Always Use HTTPS" setting |
| HSTS header | **Yes** — this is an application response header (§1), even though Cloudflare could also inject it at the edge; keeping it in application code (`middleware.ts`) means it's version-controlled and reviewable rather than a dashboard toggle someone could change unreviewed | Cloudflare *can* also set this at the edge — pick one source of truth, don't set it in both places where they could drift |
| HSTS preload submission | n/a (external process, submitted to hstspreload.org once the domain and `max-age`/`includeSubDomains` are stable) | — |
| TLS protocol/cipher configuration | No | Yes, entirely — Cloudflare's edge TLS termination; application code has no visibility into or control over this |
| Certificate issuance/renewal | No | Yes — Cloudflare-managed (or a custom cert if the founders choose one; not specified anywhere in the package, default to Cloudflare-managed) |
| Canonical hostname redirect (e.g., `www.` → apex or vice versa) | No | Yes — Cloudflare redirect rule / page rule; **[NEEDS DECISION]** which is canonical, not specified anywhere (Master §24 item 5 only says the domain itself is pending) |
| Mixed-content prevention | **Yes** — every asset/API reference in application code must be `https://` or protocol-relative, never a hard-coded `http://` | Cloudflare doesn't rewrite this for you reliably; this is genuinely an application-code discipline item |
| Deprecated protocol/cipher avoidance (TLS 1.0/1.1, weak ciphers) | No | Yes — Cloudflare's minimum-TLS-version setting; **[RECOMMENDATION]** set it to TLS 1.2 minimum (1.3-only is arguably stricter than needed and could exclude some legitimate older clients Dalolx's actual client base might use — a business judgment, not a pure security one) |

The consistent pattern: **everything at or below TLS termination is Cloudflare's; everything at or above the HTTP response is application code's** — worth stating this plainly since it's easy to assume "Cloudflare handles security" covers more than it actually does (it covers Goal A's transport layer, essentially none of Goal B, and only part of Goal A's header layer).

---

## 13. Security testing toolchain

| Tool class | Purpose | Where it fits |
|---|---|---|
| SAST (static analysis) | catch injection/XSS-shaped code patterns before merge | **[ARCHITECTURE GAP]** not in `ci.yml` today — add as a CI step (e.g., Semgrep's default JS/TS ruleset, or `eslint-plugin-security`) |
| Dependency/SCA scanning | known-CVE dependencies | **[ARCHITECTURE GAP]** — `npm audit` (or Dependabot/Snyk) not currently in `ci.yml`; especially relevant given the reconciliation audit found `npm install` currently fails outright, which means dependency health hasn't been checkable at all yet |
| Secret scanning | catch a committed key before it ships | **[ARCHITECTURE GAP]** — `deploy.yml` greps the *built bundle* for the service-role key (already planned), but nothing scans *commits/PRs* for an accidentally-committed secret before that point — add a pre-commit or CI-level scan (e.g., gitleaks/trufflehog-style) as an earlier, cheaper catch |
| DAST (dynamic scanning, e.g., OWASP ZAP) | exercises the running app for XSS/injection/misconfig | **[RECOMMENDATION]** run against the deployed Worker post-deploy, non-blocking initially (see §14 — this is a "warning," not a hard gate, until it's been tuned enough to avoid false-positive noise) |
| Manual/Burp-style testing | business-logic flaws automated tools miss (e.g., a race condition, a scope-boundary edge case) | **[RECOMMENDATION]** a manual pass specifically over the endpoints named in §7 ("most dangerous if bypassed") before each major release, not a one-time Phase-10 event only |
| Header/scanner checks (SecurityHeaders, Observatory) | Goal A verification | automatable as a CI/post-deploy smoke check (§14) |
| TLS scanners (e.g., testssl.sh, Qualys SSL Labs) | Goal A's transport layer | run against the live domain once launched — not something CI can meaningfully check pre-deploy since it's Cloudflare-side |
| CSP evaluation | catches an overly-permissive CSP even if "present" | Google's CSP Evaluator or equivalent, run against the actual emitted header post-deploy |
| Automated security regression tests | catches a previously-fixed issue reappearing | the RLS test suite (blueprint §10) already covers the authorization dimension of this; extend with explicit tests for the header/CSP/cookie dimensions once implemented |
| Production smoke-security checks | confirms headers/cookies are actually present on the live deploy, not just intended | extend the existing deploy-smoke step (blueprint §11) with header assertions |

**No tool here "proves no vulnerabilities" — each catches a different, overlapping slice; the actual guarantee is the sum of independent layers (Invariant 0's logic, applied to the testing strategy itself, not just the runtime architecture).**

---

## 14. Security regression gates (CI/CD)

| Finding | Gate |
|---|---|
| Leaked secret (commit or bundle) | **BLOCKING** |
| Critical/high dependency CVE with an available fix | **BLOCKING** |
| Missing a `[REQUIRED]` header from §1 | **BLOCKING** |
| CSP regression (a directive silently loosened, e.g., `'unsafe-inline'` introduced) | **BLOCKING** |
| Insecure cookie flags | **BLOCKING** |
| Service-role key or any admin-client import found outside `src/server/**` | **BLOCKING** — this is a build-time lint rule (already noted as a to-do in `eslint.config.js`'s comment), not just a manual review item |
| Failed RLS test | **BLOCKING** (already implied by the blueprint's own CI design) |
| Failed auth/authorization test | **BLOCKING** |
| Dangerous CORS change (e.g., a wildcard origin introduced) | **BLOCKING** |
| New/changed redirect that isn't same-origin-validated | **BLOCKING** |
| Unexpected new public endpoint (a route added without a corresponding entry in the API inventory / an auth check) | **BLOCKING** — enforceable as a CI check that diffs the route tree against a maintained allowlist |
| Debug mode / verbose errors enabled in a production build | **BLOCKING** |
| Production stack trace observed in a smoke-test response | **BLOCKING** |
| Forbidden dependency change (e.g., a new dependency with a known-bad postinstall pattern) | **BLOCKING**, pending the exact policy being defined — **[NEEDS DECISION]** |
| Medium/low-severity dependency CVE with no available fix yet | **WARNING** |
| DAST finding (until the scanner is tuned) | **WARNING**, promote specific rule classes to BLOCKING once false-positive rate is known |
| Header present but not yet at the ideal value (e.g., HSTS `max-age` shorter than the eventual target during the pre-preload period) | **WARNING** |
| Outdated (but not vulnerable) dependency | **INFORMATIONAL** |
| Scanner-grade dip that isn't tied to a specific finding above (e.g., a scoring-model change on the scanner's side) | **INFORMATIONAL** — investigate, don't auto-block on a third party's scoring changes |

Not every gate here is achievable on day one — several depend on tooling that isn't in `ci.yml` yet (§13). This table is the target state; the reconciliation audit's own CI findings determine what's actually enforced today versus merely designed.

---

## 15. Security control → code map

| Security control | Source requirement | Implementation layer | Exact file/config | Test |
|---|---|---|---|---|
| HSTS | this document §1 | HTTP (`middleware.ts`) | `middleware.ts` header injection | header-presence smoke test |
| CSP | this document §3 | HTTP (`middleware.ts`, nonce-based) | `middleware.ts` + Next's nonce propagation | CSP-presence + CSP-evaluator smoke test |
| XSS defense | this document §5/§6 | validation + React's default output encoding | `src/validation/*.ts` + no `dangerouslySetInnerHTML` rule (lint-enforced) | unit + DAST |
| SQLi defense | this document §6 | server/DB | Supabase client's parameterized queries / RPC calls, everywhere | code-review rule + SAST |
| CSRF defense | this document §4 | session/API | `SameSite=Lax` cookie config (Supabase Auth) + recommended Origin-check middleware | CSRF-specific integration test |
| IDOR/BOLA defense | Invariant 3/7/8, blueprint §5 | server/RLS | `fn_is_org_member`/`fn_is_project_accessible` + RLS policies, migration `0013` | RLS test matrix (blueprint §10) |
| SSRF defense | this document §6 | n/a today — no outbound-URL-fetching route exists | (none needed yet) | add when/if such a route is built |
| File upload defense | this document §6, `07_FILE_STORAGE_SPEC.md` | API + R2 | `app/api/files/**` (not yet implemented — see reconciliation audit), `src/server/files/*` | upload-abuse test (magic-byte check, size ceiling) |
| CORS | this document §9 | Worker/API | deliberately absent (no cross-origin caller) | CORS-absence test (asserts no `Access-Control-Allow-Origin` on `/api/**`) |
| Cookie hardening | this document §4 | browser/session | Supabase Auth client config (`@supabase/ssr` options) | cookie-flag smoke test |
| Rate limiting | `04_AUTH_SECURITY_SPEC.md` §7 + this document §6 | API/`src/server/rate-limit/*` (currently an empty directory — see reconciliation audit) | `src/server/rate-limit/limiter.ts` (not yet written) | rate-limit test per endpoint class |
| Error/info-disclosure handling | this document §8 | API | shared `toSafeApiError()` helper (recommended, not yet written) in `src/lib/` | production-error-shape smoke test |
| Cache-boundary enforcement | this document §10 | HTTP + Cloudflare | `Cache-Control` header per response, Cloudflare cache rules | automated `no-store`-presence check on every authenticated route |
| Security regression gates | this document §14 | CI | `.github/workflows/ci.yml` (several rows not yet added — see reconciliation audit) | the gates themselves are the test |

---

## 16. A+ security posture — added to the production Definition of Done

> The production Dalolx domain must expose a deliberately hardened HTTP/browser security posture and must pass the project's selected security-header and HTTPS/TLS scanner checks at the agreed target grade, ideally A+ where the scanner's model permits it, without weakening application functionality through unsafe blanket exceptions.
>
> A scanner grade is not a security guarantee. Production readiness requires both scanner-level HTTP hardening (Goal A) and application-level security verification against the vulnerability classes in §6 (Goal B). Neither substitutes for the other.

This belongs in the blueprint's Phase 10/11 DoD (`DALOLX_IMPLEMENTATION_BLUEPRINT.md` §2) as an explicit addition — noted here rather than silently edited into that file, per this task's own no-modification rule.

---

## 17. Goal A vs. Goal B — restated as the organizing principle of this whole document

Every section above sorts cleanly into one of these two buckets, and the mapping is deliberate: §1–3, 9–12 are almost entirely **Goal A** (the external, scanner-visible posture); §5–8, 13–14 are almost entirely **Goal B** (application-level security correctness, much of which is already handled by the RLS/RBAC architecture in the blueprint); §4 and §6 straddle both (a cookie flag is scanner-visible *and* functionally load-bearing against session theft). Treating them as one undifferentiated "security score" is exactly the failure mode this document is structured to avoid — an A+ header grade says nothing about whether `payments/:id/verify` has a race condition, and a flawless RLS policy set says nothing about whether the login page ships a permissive CSP.

---

## 18. Architecture completeness check (folded into the final consistency audit)

| # | Question | Answer |
|---|---|---|
| 1 | Does the architecture define a complete HTTP security-header policy? | **[ARCHITECTURE GAP]** — not before this document; now defined in §1. |
| 2 | Does it define a production CSP strategy? | **[ARCHITECTURE GAP]** — not before this document; now defined in §3. |
| 3 | Does it define cookie security attributes? | **[ARCHITECTURE GAP]** — not before this document; now defined in §4. |
| 4 | Does it define CORS behavior? | **[ARCHITECTURE GAP]** — not before this document; now defined in §9. |
| 5 | Does it define HTTPS/HSTS behavior? | **[PARTIAL GAP]** — `01_SYSTEM_ARCHITECTURE.md` assumes Cloudflare-terminated HTTPS implicitly (it's inherent to the deployment target) but never states HSTS or the redirect chain explicitly; now defined in §1/§12. |
| 6 | Does it define cross-origin isolation policies (COOP/CORP/COEP)? | **[ARCHITECTURE GAP]** — not before this document; now defined in §1. |
| 7 | Does it define secure error responses? | **[PARTIAL GAP]** — the blueprint's API inventory (§7 there) implies clean error *codes* per endpoint, but never addresses information-disclosure in error *bodies*; now defined in §8. |
| 8 | Does it define input/output security against XSS/injection? | **[PARTIAL GAP]** — validation is well-covered (zod, everywhere) but XSS/output-encoding specifically was implicit in "we use React" rather than stated as a deliberate control; now explicit in §5/§6. |
| 9 | Does it define SSRF protection? | **[ARCHITECTURE GAP]**, though currently low-relevance since no route fetches user-supplied URLs — now explicitly scoped in §6 as a "stay this way" item. |
| 10 | Does it define file-upload abuse protection? | **[PARTIAL GAP]** — `07_FILE_STORAGE_SPEC.md` covers authorization thoroughly (Invariant 8) but not malicious-content/magic-byte/size-abuse defense specifically; now defined in §6. |
| 11 | Does it define cache security? | **[PARTIAL GAP]** — the caching *boundary* is stated in prose (`01` §9); the concrete deception/poisoning/key-confusion risks were not; now defined in §10. |
| 12 | Does it define security regression gates? | **[ARCHITECTURE GAP]** — the blueprint's CI design (§11 there) covers functional/RLS tests, not security-specific gates; now defined in §14. |
| 13 | Does it define DAST/SAST/dependency scanning? | **[ARCHITECTURE GAP]** — not before this document; now defined in §13, and **currently not implemented in `ci.yml`** (see the reconciliation audit). |
| 14 | Does it define external security-scanner acceptance criteria? | **[ARCHITECTURE GAP]** — not before this document; now defined in §2/§16. |
| 15 | Does it map every security control to a concrete implementation location and test? | **[ARCHITECTURE GAP]** — not before this document; now defined in §15, though several mapped locations don't have real implementations yet (cross-referenced to the reconciliation audit throughout). |

**Nothing here was silently solved while pretending the architecture already specified it** — every row above states plainly that the control didn't exist in the 24-document package before this pass, distinguishing that from the (smaller) set of places where the architecture had partial, prose-level coverage that this document makes concrete and testable.

---

## Addendum A — Phase 10 founder decisions (supersedes the "never `'unsafe-inline'`" wording above, narrowly)

**Decision (founder, Phase 10):** the pre-built, cached public marketing pages may run inline scripts; the strict nonce policy stays everywhere that touches accounts, money or private data.

| Route class | Paths | `script-src` | `style-src` |
|---|---|---|---|
| **Strict** | `/login` `/register` `/reset-password` `/verify-email` `/invite/*` `/dashboard/*` `/team/*` `/owner/*` `/api/*` | `'self' 'nonce-…' 'strict-dynamic'` | `'self' 'nonce-…'` |
| **Public marketing** | everything else (`/`, `/services*`, `/portfolio*`, `/about`, `/contact`, `/legal*`, 404) | `'self' 'unsafe-inline'` (+ `https://challenges.cloudflare.com` on `/contact` only) | `'self'` (no inline) |

**Why:** a pre-built page cannot carry a fresh per-visitor nonce, so under the strict policy its own hydration scripts would be refused. Forcing every public page to render per request would give up edge caching for pages that contain nothing private. The residual risk is bounded: public pages render database text only as escaped text nodes, JSON-LD is `<`-escaped, there is no eval, no wildcard, no third-party script host (other than Cloudflare's human check on `/contact`), inline styles remain blocked, and `object-src`/`base-uri`/`form-action` stay locked.

**Found while implementing (all verified against a running `next start`, not assumed):**
1. `middleware.ts` sat at the project root while the app lives in `src/app`; Next.js ignores a root middleware when `src/` exists. **It never ran** — no security headers, no CSP, no edge login-redirect, no API `no-store` — through Phases 0–9. Moved to `src/middleware.ts`; guarded by `tests/unit/security/middleware-location.test.ts`.
2. Next.js only stamps its nonce on inline scripts if the policy is on the **request** headers; the old code set it on the response only. Now forwarded (strict routes). Verified live: every inline and external script on `/login`, `/register`, `/reset-password`, `/verify-email` carries the header's nonce.
3. The four auth pages were pre-built static HTML and could never carry a nonce; the `(auth)` layout is now `force-dynamic`.
4. The Supabase session refresh could throw and take the whole site down; it is now try/caught (fails closed on protected paths) and skipped entirely on public pages.
5. Because the CSP is now actually delivered, server-rendered `style=""` attributes are ignored by browsers. Layout-critical ones (toast layer, phone tab-bar and PWA-banner safe-area padding) were converted to classes. Remaining inline styles (`Button`/`Dialog`/`Fade`/`FadeSlide` transition timing) degrade harmlessly (lose a transition, not layout).

**Test pins:** `middleware-headers.test.ts` ("route-aware CSP") fails if the lenient policy reaches any strict route, if `strict-dynamic` appears alongside `unsafe-inline`, or if Cloudflare's origin appears anywhere but `/contact`.

