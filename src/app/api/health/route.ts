import { NextResponse } from "next/server";

// Deployment smoke check target (.github/workflows/deploy.yml) — deliberately
// has no dependency on Supabase/R2 reachability so it distinguishes "the
// Worker itself is up" from "a downstream dependency is degraded"; add a
// separate /api/health/deep check later if that distinction becomes useful.
export async function GET() {
  return NextResponse.json({ status: "ok", timestamp: new Date().toISOString() });
}
