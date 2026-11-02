import type { MetadataRoute } from "next";
import { LEGAL_DOCS } from "@/lib/public-content";
import { absoluteUrl, PUBLIC_STATIC_ROUTES } from "@/lib/site";
import { getPortfolio, getPublishedLegalKeys, getServices } from "@/server/public/content";

export const revalidate = 3600;

/** Public, indexable routes only. Coming-soon services and unpublished legal docs are excluded on purpose. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [services, portfolio, legalKeys] = await Promise.all([getServices(), getPortfolio(), getPublishedLegalKeys()]);
  return [
    ...PUBLIC_STATIC_ROUTES.map((path) => ({ url: absoluteUrl(path), changeFrequency: "weekly" as const, priority: path === "/" ? 1 : 0.7 })),
    ...services.filter((s) => s.status !== "coming_soon").map((s) => ({ url: absoluteUrl(`/services/${s.slug}`), changeFrequency: "monthly" as const, priority: 0.6 })),
    ...portfolio.map((p) => ({ url: absoluteUrl(`/portfolio/${p.slug}`), lastModified: p.updatedAt, changeFrequency: "monthly" as const, priority: 0.6 })),
    ...LEGAL_DOCS.filter((d) => legalKeys.has(d.key)).map((d) => ({ url: absoluteUrl(`/legal/${d.slug}`), changeFrequency: "yearly" as const, priority: 0.3 })),
  ];
}
