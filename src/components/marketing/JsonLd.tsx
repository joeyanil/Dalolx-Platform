/**
 * Structured data. `type="application/ld+json"` is a data block, not executable script,
 * so it is not subject to the CSP's script-src (no nonce needed). `<` is escaped so a
 * value containing "</script>" can never break out of the tag.
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
