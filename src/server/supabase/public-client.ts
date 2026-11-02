import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * COOKIE-LESS anon client for the public marketing site (10_PUBLIC_SITE §2:
 * "no per-user or authenticated data is ever rendered on a publicly-cacheable
 * route"). Unlike server-client.ts it never touches next/headers cookies(),
 * so a public page built on it cannot accidentally render — or be cached
 * with — one visitor's session. RLS still applies as the `anon` role; the
 * public_read policies (migration 0013) are the actual gate, this client
 * just makes "wrong session leaked into a cached page" structurally
 * impossible instead of merely unlikely.
 */
export function createPublicSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
