/**
 * Pure helpers for the public site — no I/O, so they are unit-tested directly.
 */

export type ServiceStatus = "available" | "company_capability" | "coming_soon";

/** 10_PUBLIC_SITE §3: the three states must read as DISTINCT to a visitor, in words (never colour alone). */
export const SERVICE_STATUS_META: Record<ServiceStatus, { label: string; blurb: string }> = {
  available: { label: "Available now", blurb: "Delivered by our team today." },
  company_capability: { label: "Company capability", blurb: "Delivered through the Dalolx company; scoped case by case." },
  coming_soon: { label: "Coming soon", blurb: "On the roadmap — not yet accepting projects." },
};

export function isServiceStatus(value: unknown): value is ServiceStatus {
  return value === "available" || value === "company_capability" || value === "coming_soon";
}

/**
 * 10_PUBLIC_SITE §5: any security-testing offering must be framed around client
 * authorization and a written scope. We detect it from the catalogue text so the
 * framing follows the service wherever it is renamed or recategorised.
 */
export function isSecurityService(input: { name?: string | null; slug?: string | null; categoryName?: string | null }): boolean {
  const hay = `${input.name ?? ""} ${input.slug ?? ""} ${input.categoryName ?? ""}`.toLowerCase();
  return /(cyber|security|pentest|penetration|vulnerab|red[- ]team)/.test(hay);
}

/** Legal documents (Master Spec §21). `key` is the site_content.key the owner publishes under. */
export const LEGAL_DOCS = [
  { slug: "terms", key: "terms_of_service", title: "Terms of Service" },
  { slug: "privacy", key: "privacy_policy", title: "Privacy Policy" },
  { slug: "service-agreement", key: "service_agreement", title: "Service Agreement" },
  { slug: "payment-terms", key: "payment_terms", title: "Payment Terms" },
  { slug: "refunds", key: "refund_cancellation_policy", title: "Refund & Cancellation Policy" },
  { slug: "scope-changes", key: "scope_change_policy", title: "Scope Change Policy" },
  { slug: "ip-ownership", key: "ip_ownership_terms", title: "IP Ownership Terms" },
  { slug: "acceptable-use", key: "acceptable_use_policy", title: "Acceptable Use Policy" },
  { slug: "security-testing", key: "cybersecurity_testing_terms", title: "Cybersecurity Testing Terms" },
  { slug: "managed-services", key: "managed_service_terms", title: "Managed Service Terms" },
] as const;

export type LegalDoc = (typeof LEGAL_DOCS)[number];

export function findLegalDoc(slug: string): LegalDoc | undefined {
  return LEGAL_DOCS.find((d) => d.slug === slug);
}

/** Trim to a meta-description length on a word boundary. */
export function metaDescription(text: string | null | undefined, fallback: string, max = 158): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return fallback;
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 80 ? cut.lastIndexOf(" ") : cut.length)}…`;
}

/** Split legal/case-study body text into paragraphs (plain text only; rendered as text nodes, never HTML). */
export function toParagraphs(text: string | null | undefined): string[] {
  return (text ?? "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Brief handed from the floating panel to /contact via ?brief= — bounded and stripped of control chars. */
export function sanitizeBrief(raw: string | null | undefined, max = 600): string {
  return (raw ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
}
