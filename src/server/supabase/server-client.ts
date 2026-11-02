import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
// NOTE: no `<Database>` generic — see admin-client.ts for why. Re-add once
// `npm run generate:types` produces real, literal generated types.

/**
 * Per-request Supabase client bound to the CALLING USER's session cookie.
 * Every query through this client is subject to RLS as that user — this is
 * the default choice for route handlers; reach for admin-client.ts only for
 * the specific cases documented there.
 */
export async function createServerSupabaseClient() {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet: { name: string; value: string; options: CookieOptions }[]) => {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component render — middleware.ts already
          // handles session refresh for that case; safe to ignore here.
        }
      },
    },
  });
}
