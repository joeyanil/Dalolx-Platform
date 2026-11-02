/**
 * Domain-agnostic site identity (Master Spec §21 — the production domain is
 * still [PENDING — BUSINESS]). Everything canonical/OG/sitemap derives from
 * NEXT_PUBLIC_APP_URL (already the variable the email sender uses), so the
 * domain settling later is an env change, not a code change.
 */
export const SITE_NAME = "Dalolx";
export { SITE_DESCRIPTION } from "@/content/copy";

/**
 * Public contact addresses. The production domain is still [PENDING — BUSINESS] (Master Spec §21),
 * so these are founder-supplied inboxes, overridable by env when a domain mailbox exists.
 * The SECOND address is a reserved slot: set NEXT_PUBLIC_CONTACT_EMAIL_SECONDARY (or fill the
 * default below) and it appears on the Contact page and footer with no further code change.
 */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "dve.lumora@gmail.com";
export const CONTACT_EMAIL_SECONDARY = process.env.NEXT_PUBLIC_CONTACT_EMAIL_SECONDARY || "";

/** Primary first; the secondary only when one has been provided. Never duplicates. */
export function getContactEmails(): string[] {
  return [CONTACT_EMAIL, CONTACT_EMAIL_SECONDARY].filter((e, i, all) => e && all.indexOf(e) === i);
}

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL || "https://dalolx.com";
  return raw.replace(/\/+$/, "");
}

export function absoluteUrl(path = "/"): string {
  return `${getSiteUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Every route that is allowed to be indexed. sitemap.ts and its test both read this. */
export const PUBLIC_STATIC_ROUTES = ["/", "/services", "/portfolio", "/about", "/contact", "/legal"] as const;

/** Prefixes robots.txt must disallow (blueprint Phase 9 "Tests required"). */
export const PRIVATE_ROUTE_PREFIXES = ["/dashboard", "/team", "/owner", "/api", "/login", "/register", "/reset-password", "/verify-email", "/invite"] as const;
