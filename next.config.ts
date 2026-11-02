import type { NextConfig } from "next";

// Deployment target is LOCKED to Cloudflare Workers via OpenNext — 01_SYSTEM_ARCHITECTURE.md §2.
// Do not add static export or a different adapter without an explicit, documented architecture decision.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Blocker 6 / DALOLX_SECURITY_HTTP_HARDENING_ARCHITECTURE.md §1: removes
  // the "X-Powered-By: Next.js" header — free information-disclosure
  // reduction with no functional cost.
  poweredByHeader: false,
  images: {
    // R2-served images (portfolio_public) — remotePatterns filled in once the R2 public
    // hostname / custom domain is finalized (Master Spec §21: never hard-code a domain).
    remotePatterns: [],
  },
  experimental: {
    // Server Actions are NOT used for privileged mutations in this app — every state-changing
    // operation goes through app/api/**/route.ts so it has one uniform auth->authz->validate
    // contract shape (03_API_CONTRACTS.md). Server Actions are fine for pure UI convenience only.
  },
};

export default nextConfig;
