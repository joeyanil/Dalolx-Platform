"use client";
import { createBrowserClient } from "@supabase/ssr";

// The one legitimate client-side Supabase instance in the codebase — never
// the service-role key (that's admin-client.ts, src/server/** only, CI-
// enforced). This uses the public anon key, same as any browser-side
// Supabase usage; RLS is what actually protects data, not key secrecy here.
export function createSupabaseBrowserClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
