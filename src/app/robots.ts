import type { MetadataRoute } from "next";
import { absoluteUrl, PRIVATE_ROUTE_PREFIXES } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: PRIVATE_ROUTE_PREFIXES.map((p) => `${p}`) }],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
