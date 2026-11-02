import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { getSiteUrl, PRIVATE_ROUTE_PREFIXES } from "@/lib/site";

const PROTECTED = ["/dashboard", "/team", "/owner"];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED.some((p) => pathname.startsWith(p));
  // DALOLX_SECURITY_HTTP_HARDENING_ARCHITECTURE.md §1/§10: "every /api/**
  // response that returns user data" needs Cache-Control: private, no-store,
  // independent of whether the route also happens to require a session
  // (register/login are unauthenticated but still must never be cached).
  // Deliberately NOT folded into `isProtected` itself — that flag also
  // drives the login-redirect below, and an unauthenticated API call must
  // still get a JSON 401 from the route handler, never an HTML redirect.
  const isApi = pathname.startsWith("/api/");

  // Session refresh via Supabase SSR — degrades gracefully when env vars
  // are absent (e.g. tests, local without .env.local) so the middleware
  // never throws; every route handler re-checks auth independently anyway.
  // Phase 10 / founder decision (see buildCsp): which CSP flavour this request gets, and — for
  // the strict flavour — the per-request nonce. Next.js only stamps that nonce onto its own
  // inline scripts if it can READ the policy from the *request* headers, so the strict policy is
  // forwarded there (previously it was set on the response only, so Next never saw a nonce).
  const strict = isStrictCspPath(pathname);
  const nonce = strict ? generateNonce() : "";
  const csp = buildCsp({ strict, nonce, pathname, strictFraming: isProtected || isApi });

  // CSRF defence-in-depth (security doc §4, on top of SameSite=Lax): a BROWSER write to /api/** that
  // declares a foreign Origin is refused outright. No Origin header = not a browser form/fetch (server-
  // to-server, webhook, curl), which carries no ambient session cookie to abuse, so it passes.
  if (isCrossSiteApiWrite(request, pathname)) {
    const refused = NextResponse.json({ error: "cross-origin request refused" }, { status: 403 });
    applySecurityHeaders(refused, isProtected, isApi, csp, nonce);
    return refused;
  }
  const requestHeaders = new Headers(request.headers);
  if (strict) {
    requestHeaders.set("Content-Security-Policy", csp);
    requestHeaders.set("x-nonce", nonce);
  }

  let response = NextResponse.next({ request: { headers: requestHeaders } });
  let userId: string | null = null;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Only routes that can have a signed-in user need the session refresh. The public marketing
  // pages are cached and identical for everyone, so they skip the Supabase round-trip entirely
  // (faster, and a Supabase outage can no longer affect them).
  if (url && anon && strict) {
    try {
      const supabase = createServerClient(url, anon, {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll: (cookiesToSet: { name: string; value: string; options: CookieOptions }[]) => {
            const res = NextResponse.next({ request: { headers: requestHeaders } });
            cookiesToSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
            response = res;
          },
        },
      });
      const { data: { user } } = await supabase.auth.getUser();
      userId = user?.id ?? null;
    } catch {
      // Auth backend unreachable: treat as "no session". Protected paths then redirect to /login
      // (fail closed); everything else still serves with its security headers.
      userId = null;
    }
  }

  if (isProtected && !userId) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    const redirectResponse = NextResponse.redirect(loginUrl);
    applySecurityHeaders(redirectResponse, isProtected, isApi, csp, nonce);
    return redirectResponse;
  }

  // Case-study images (D-2.1) are deliberately public and cacheable: the route itself sets Cache-Control, and this
  // one narrow exception (GET only, this one prefix) stops the blanket /api no-store below from overriding it.
  const cacheablePublicMedia = request.method === "GET" && pathname.startsWith("/api/public-media/");
  applySecurityHeaders(response, isProtected, isApi, csp, nonce, cacheablePublicMedia);
  return response;
}

function applySecurityHeaders(response: NextResponse, isProtected: boolean, isApi: boolean, csp: string, nonce: string, keepRouteCacheControl = false) {
  // A JSON API response is never a legitimate frame target either —
  // fold it into the same strict bucket as authenticated pages.
  const strictFraming = isProtected || isApi;

  response.headers.set("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()");
  response.headers.set("X-Frame-Options", strictFraming ? "DENY" : "SAMEORIGIN");
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  response.headers.set("Cross-Origin-Resource-Policy", "same-origin");

  response.headers.set("Content-Security-Policy", csp);
  if (nonce) response.headers.set("x-nonce", nonce);
  // Every /api/** response is private, no-store, full stop — not just the
  // ones under a route-group that happens to also gate on session. See the
  // comment on `isApi` above for why this can't just be `isProtected`.
  if ((isProtected || isApi) && !keepRouteCacheControl) response.headers.set("Cache-Control", "private, no-store");
}

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function isCrossSiteApiWrite(request: NextRequest, pathname: string): boolean {
  if (!pathname.startsWith("/api/") || !UNSAFE_METHODS.has(request.method)) return false;
  const origin = request.headers.get("origin");
  if (origin) return ![request.nextUrl.origin, getSiteUrl()].includes(origin);
  return request.headers.get("sec-fetch-site") === "cross-site";
}

/** Paths that handle accounts, money or private data keep the STRICT nonce policy. */
function isStrictCspPath(pathname: string): boolean {
  return PRIVATE_ROUTE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

/**
 * FOUNDER DECISION (Phase 10, recorded in DALOLX_SECURITY_HTTP_HARDENING_ARCHITECTURE.md §3):
 * the public marketing pages are pre-built and cached for speed. A pre-built page cannot carry a
 * fresh per-visitor nonce, so on those pages — and ONLY those — `script-src` allows inline scripts
 * (`'unsafe-inline'`) instead. Everything else in the policy stays tight: no eval, no wildcard, no
 * third-party script hosts (except Cloudflare's human check, and only on /contact), inline STYLES
 * still blocked, framing limited to same-origin. Login, registration, password reset, invites, all
 * dashboards and every API route keep the strict nonce policy.
 *
 * Note `'strict-dynamic'` is deliberately absent from the lenient policy: browsers ignore
 * `'unsafe-inline'` whenever `'strict-dynamic'` is present.
 */
function buildCsp({ strict, nonce, pathname, strictFraming }: { strict: boolean; nonce: string; pathname: string; strictFraming: boolean }): string {
  const sb = getSbOrigins();
  const needsTurnstile = !strict && (pathname === "/contact" || pathname.startsWith("/contact/"));
  // `next dev` (React's dev build) needs eval for stack reconstruction and hot reload; production never does.
  const devEval = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  const scriptSrc = strict
    ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${devEval}`
    : `script-src 'self' 'unsafe-inline'${devEval}${needsTurnstile ? ` ${TURNSTILE_ORIGIN}` : ""}`;
  const styleSrc = strict ? `style-src 'self' 'nonce-${nonce}'` : `style-src 'self'`;
  // File uploads: the browser PUTs straight to a presigned R2 URL (useFileUpload.ts, 07_FILE_STORAGE_SPEC §1).
  // Without this, connect-src would silently refuse every upload. Exact hosts only — never a wildcard,
  // which would let injected script ship data to ANY R2 bucket. Dashboards (strict routes) only.
  const r2Hosts = strict ? getR2Origins() : [];

  return [
    `default-src 'self'`,
    scriptSrc,
    styleSrc,
    `img-src 'self' data:`,
    `font-src 'self'`,
    `connect-src 'self'${sb.length ? ` ${sb.join(" ")}` : ""}${r2Hosts.length ? ` ${r2Hosts.join(" ")}` : ""}`,
    `frame-src ${needsTurnstile ? TURNSTILE_ORIGIN : "'none'"}`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors ${strictFraming ? "'none'" : "'self'"}`,
    `worker-src 'self'`,
    `manifest-src 'self'`,
    `upgrade-insecure-requests`,
  ].join("; ");
}

function generateNonce(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b));
}

/** The two forms the S3 presigner can produce: path-style and bucket-as-subdomain. */
function getR2Origins(): string[] {
  const raw = process.env.B2_ENDPOINT;
  if (!raw) return [];
  let base: string;
  try { base = new URL(raw).hostname; } catch { return []; }
  const bucket = process.env.B2_BUCKET_NAME;
  return [`https://${base}`, ...(bucket ? [`https://${bucket}.${base}`] : [])];
}

function getSbOrigins(): string[] {
  try {
    const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!raw) return [];
    const u = new URL(raw);
    const secure = u.protocol === "https:";
    return [`${secure ? "https" : "http"}://${u.host}`, `${secure ? "wss" : "ws"}://${u.host}`];
  } catch {
    return [];
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
