import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LEGAL_DOCS } from "@/lib/public-content";
import { createPublicSupabaseClient } from "@/server/supabase/public-client";

/** Documents every account must accept (Master Spec §15.2): the Terms of Service and the Privacy Policy. Must match
 *  `required` in fn_pending_legal_acceptances (migration 0048); a unit test pins the two together. */
export const ACCOUNT_LEGAL_KEYS = ["terms_of_service", "privacy_policy"] as const;

export interface LegalDocRef { documentKey: string; version: number; title: string; slug: string }

function toRef(documentKey: string, version: number): LegalDocRef | null {
  const doc = LEGAL_DOCS.find((d) => d.key === documentKey);
  return doc ? { documentKey, version, title: doc.title, slug: doc.slug } : null;
}

/** The newest PUBLISHED version of each account-level document, for the sign-up checkbox. An unpublished placeholder
 *  is simply absent: there is nothing to accept yet, so sign-up is not blocked on it. */
export async function getPublishedAccountLegalDocs(): Promise<LegalDocRef[]> {
  const db = createPublicSupabaseClient();
  if (!db) return [];
  const { data, error } = await db
    .from("site_content").select("key, version").in("key", [...ACCOUNT_LEGAL_KEYS]).not("published_at", "is", null);
  if (error) {
    // Failing OPEN here (nothing required) would let sign-ups through unrecorded; the dashboard gate still catches them
    // at first login, and the error is logged so an outage is not mistaken for "no documents".
    console.error("legal: could not read published documents", error);
    return [];
  }
  const latest = new Map<string, number>();
  for (const row of data ?? []) latest.set(row.key as string, Math.max(latest.get(row.key as string) ?? 0, row.version as number));
  return ACCOUNT_LEGAL_KEYS.flatMap((k) => (latest.has(k) ? [toRef(k, latest.get(k)!)!] : []));
}

/** What this signed-in user still has to accept (new document, or a material change since they last accepted). */
export async function getPendingLegalAcceptances(admin: SupabaseClient, userId: string): Promise<LegalDocRef[]> {
  const { data, error } = await admin.rpc("fn_pending_legal_acceptances", { p_user_id: userId });
  if (error) {
    console.error("legal: could not read pending acceptances", error);
    return [];
  }
  return ((data ?? []) as { document_key: string; document_version: number }[])
    .flatMap((r) => { const ref = toRef(r.document_key, r.document_version); return ref ? [ref] : []; });
}

export type AcceptanceInput = { documentKey: string; version: number };

/** Record acceptances for account-level documents. The event is decided HERE, not by the caller: a first-ever acceptance of a
 *  document by an existing user is `first_acceptance`; after a material change it is `reacceptance`; at registration `signup`. */
export async function recordAccountAcceptances(
  admin: SupabaseClient, userId: string, items: AcceptanceInput[], atSignup: boolean,
): Promise<{ recorded: number; rejected: string[] }> {
  let recorded = 0;
  const rejected: string[] = [];
  for (const item of items) {
    if (!(ACCOUNT_LEGAL_KEYS as readonly string[]).includes(item.documentKey)) { rejected.push(item.documentKey); continue; }
    let event: "signup" | "first_acceptance" | "reacceptance" = "signup";
    if (!atSignup) {
      const { count } = await admin.from("legal_acceptances").select("id", { count: "exact", head: true })
        .eq("user_id", userId).eq("document_key", item.documentKey).is("project_id", null);
      event = (count ?? 0) > 0 ? "reacceptance" : "first_acceptance";
    }
    const { data, error } = await admin.rpc("fn_record_legal_acceptance", {
      p_user_id: userId, p_document_key: item.documentKey, p_document_version: item.version, p_event: event, p_project_id: null,
    });
    if (error) { rejected.push(item.documentKey); continue; }
    if (data) recorded++;
  }
  return { recorded, rejected };
}
