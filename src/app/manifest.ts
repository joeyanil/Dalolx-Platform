import type { MetadataRoute } from "next";

// 09_DASHBOARD_UI_SPEC.md §5 (PWA). Colors mirror the design-system tokens
// (16_DESIGN_SYSTEM.md §1.2): background #0B0E17, brand gold #5CE3FC.
// start_url is /dashboard — the (client)/(team)/(owner) layouts already
// redirect each role to its own home, and middleware sends signed-out
// launches to /login?next=/dashboard.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Dalolx",
    short_name: "Dalolx",
    description: "Your Dalolx projects, milestones, payments and messages.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0B0E17",
    theme_color: "#0B0E17",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
