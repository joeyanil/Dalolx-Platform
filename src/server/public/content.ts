import "server-only";
import { createPublicSupabaseClient } from "@/server/supabase/public-client";
import { isServiceStatus, type ServiceStatus } from "@/lib/public-content";

/**
 * Read-side data access for the public marketing site. Cookie-less anon client
 * (see public-client.ts); RLS `*_public_read` policies are the real gate. Every
 * function degrades to an empty result on error — a public visitor must never
 * see a stack trace — but logs, so an outage is not silently "no content".
 */

export interface PublicCategory { id: string; name: string; slug: string; description: string | null }
export interface PublicTechnology { id: string; name: string }
export interface PublicService {
  id: string; name: string; slug: string; description: string | null; status: ServiceStatus;
  categoryId: string; categoryName: string | null; technologies: PublicTechnology[];
}
/** A case-study image. `src` is our own same-origin route (never an R2 URL or key); `alt` is the founder-written description. */
export interface PublicPortfolioMedia { id: string; alt: string; src: string }
/** `media` is ordered; the first image is the cover. */
export interface PublicPortfolioProject { id: string; title: string; slug: string; summary: string | null; description: string | null; updatedAt: string; media: PublicPortfolioMedia[] }

const PORTFOLIO_SELECT = "id, title, slug, summary, description, updated_at, portfolio_media(id, alt_text, sort_order)";
type PortfolioRow = {
  id: string; title: string; slug: string; summary: string | null; description: string | null; updated_at: string;
  portfolio_media: { id: string; alt_text: string; sort_order: number }[] | null;
};

export function mapPortfolioRow(r: PortfolioRow): PublicPortfolioProject {
  const media = [...(r.portfolio_media ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((m) => ({ id: m.id, alt: m.alt_text, src: `/api/public-media/${m.id}` }));
  return { id: r.id, title: r.title, slug: r.slug, summary: r.summary, description: r.description, updatedAt: r.updated_at, media };
}
export interface PublicTestimonial { id: string; quote: string; authorName: string; authorTitle: string | null }
export interface PublicTeamMember { id: string; name: string; title: string | null; bio: string | null; photo?: string; department?: string; leads?: string[]; icon?: "code" | "network" }

function fail(scope: string, error: unknown): never[] {
  console.error(`[public-site] ${scope} failed`, error);
  return [];
}

export async function getServiceCategories(): Promise<PublicCategory[]> {
  const db = createPublicSupabaseClient();
  if (!db) return [];
  const { data, error } = await db.from("service_categories").select("id, name, slug, description").order("sort_order");
  if (error) return fail("service_categories", error);
  return (data ?? []) as PublicCategory[];
}

type ServiceRow = {
  id: string; name: string; slug: string; description: string | null; status: string; category_id: string;
  service_categories: { name: string } | { name: string }[] | null;
  service_technologies: { technologies: { id: string; name: string } | { id: string; name: string }[] | null }[] | null;
};

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

function mapService(row: ServiceRow): PublicService | null {
  if (!isServiceStatus(row.status)) return null;
  const technologies = (row.service_technologies ?? [])
    .map((st) => one(st.technologies))
    .filter((t): t is PublicTechnology => !!t);
  return {
    id: row.id, name: row.name, slug: row.slug, description: row.description, status: row.status,
    categoryId: row.category_id, categoryName: one(row.service_categories)?.name ?? null, technologies,
  };
}

const SERVICE_SELECT =
  "id, name, slug, description, status, category_id, service_categories(name), service_technologies(technologies(id, name))";

/** All services regardless of status — the three states are shown distinctly, not hidden. */
export async function getServices(): Promise<PublicService[]> {
  const db = createPublicSupabaseClient();
  if (!db) return [];
  const { data, error } = await db.from("services").select(SERVICE_SELECT).order("name");
  if (error) return fail("services", error);
  return ((data ?? []) as unknown as ServiceRow[]).map(mapService).filter((s): s is PublicService => !!s);
}

export async function getServiceBySlug(slug: string): Promise<PublicService | null> {
  const db = createPublicSupabaseClient();
  if (!db) return null;
  const { data, error } = await db.from("services").select(SERVICE_SELECT).eq("slug", slug).maybeSingle();
  if (error) { fail("service_by_slug", error); return null; }
  return data ? mapService(data as unknown as ServiceRow) : null;
}

export async function getPortfolio(limit?: number): Promise<PublicPortfolioProject[]> {
  const db = createPublicSupabaseClient();
  if (!db) return [];
  let q = db.from("portfolio_projects").select(PORTFOLIO_SELECT).eq("visibility", "public").order("created_at", { ascending: false });
  if (limit) q = q.limit(limit);
  const { data, error } = await q;
  if (error) return fail("portfolio_projects", error);
  return ((data ?? []) as unknown as PortfolioRow[]).map(mapPortfolioRow);
}

/** Is there at least one public project? Drives whether "Work" earns a place in the main navigation. */
export async function hasPublicWork(): Promise<boolean> {
  return (await getPortfolio(1)).length > 0;
}

export async function getPortfolioBySlug(slug: string): Promise<PublicPortfolioProject | null> {
  const db = createPublicSupabaseClient();
  if (!db) return null;
  const { data, error } = await db.from("portfolio_projects").select(PORTFOLIO_SELECT).eq("slug", slug).eq("visibility", "public").maybeSingle();
  if (error) { fail("portfolio_by_slug", error); return null; }
  return data ? mapPortfolioRow(data as unknown as PortfolioRow) : null;
}

/** RLS only checks visibility; the client-consent gate (spec §5) is enforced here. */
export async function getTestimonials(limit = 3): Promise<PublicTestimonial[]> {
  const db = createPublicSupabaseClient();
  if (!db) return [];
  const { data, error } = await db.from("testimonials").select("id, quote, author_name, author_title").eq("visibility", "public").eq("client_consent_given", true).order("created_at", { ascending: false }).limit(limit);
  if (error) return fail("testimonials", error);
  return (data ?? []).map((r) => ({ id: r.id, quote: r.quote, authorName: r.author_name, authorTitle: r.author_title }));
}

export async function getTeam(): Promise<PublicTeamMember[]> {
  const db = createPublicSupabaseClient();
  if (!db) return [];
  const { data, error } = await db.from("team_members").select("id, name, title, bio").eq("is_public", true).order("sort_order");
  if (error) return fail("team_members", error);
  return (data ?? []) as PublicTeamMember[];
}

/** Latest PUBLISHED version of a site_content key, or null. */
export async function getPublishedContent(key: string): Promise<{ content: string; version: number; publishedAt: string } | null> {
  const db = createPublicSupabaseClient();
  if (!db) return null;
  const { data, error } = await db.from("site_content").select("content, version, published_at").eq("key", key).not("published_at", "is", null).order("version", { ascending: false }).limit(1).maybeSingle();
  if (error) { fail("site_content", error); return null; }
  return data ? { content: data.content, version: data.version, publishedAt: data.published_at as string } : null;
}

export async function getPublishedLegalKeys(): Promise<Set<string>> {
  const db = createPublicSupabaseClient();
  if (!db) return new Set();
  const { data, error } = await db.from("site_content").select("key").not("published_at", "is", null);
  if (error) { fail("site_content_keys", error); return new Set(); }
  return new Set((data ?? []).map((r) => r.key));
}
