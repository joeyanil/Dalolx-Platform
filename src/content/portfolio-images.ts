/**
 * Cover images for portfolio projects, keyed by the project's slug (the part after /portfolio/).
 * A project with no entry shows the gold monogram tile instead — nothing breaks.
 *
 * HOW TO ADD: put the file in /public/portfolio/ and add a line here. See /public/portfolio/README.md
 * for size and the prompt template.
 *
 * HONESTY RULE: if an image is AI-generated artwork rather than a real screenshot, set
 * `illustrative: true` — the page then labels it "Illustrative cover art". Never present
 * a generated picture as the client's real product.
 */
export interface PortfolioImage {
  /** Path under /public, e.g. "/portfolio/acme-portal.webp". */
  src: string;
  /** Describe what the picture shows, for screen readers. */
  alt: string;
  illustrative?: boolean;
}

export const PORTFOLIO_IMAGES: Record<string, PortfolioImage> = {
  // "acme-portal": { src: "/portfolio/acme-portal.webp", alt: "…", illustrative: true },
};

export function getPortfolioImage(slug: string): PortfolioImage | undefined {
  return Object.prototype.hasOwnProperty.call(PORTFOLIO_IMAGES, slug) ? PORTFOLIO_IMAGES[slug] : undefined;
}
