import Link from "next/link";
import { LifeBuoy } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/foundations/EmptyState";
import { SupportQueue, type TeamSupportRow } from "@/components/dashboard/SupportQueue";
import { sortQueue, STATUS_LABEL } from "@/domain/support/labels";

const FILTERS = ["all", "open", "in_progress", "resolved", "closed"] as const;

export default async function TeamSupportPage({ searchParams }: { searchParams: Promise<{ status?: string; mine?: string }> }) {
  const { status, mine } = await searchParams;
  const filter = (FILTERS as readonly string[]).includes(status ?? "") ? (status as string) : "all";
  const onlyMine = mine === "1";

  const supabase = await createServerSupabaseClient();
  const [{ data: { user } }, { data: rows, error }, { data: hasPermission }, { data: founderTier }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("support_requests").select("id, subject, body, category, status, response, created_at, assigned_to, created_by, follows_request_id, organizations(name), projects(title)"),
    supabase.rpc("fn_has_permission", { p_key: "manage_projects" }),
    supabase.rpc("fn_is_founder_or_owner"),
  ]);
  if (error || !user) throw new Error("Could not load support requests.");

  const all = (rows ?? []) as unknown as TeamSupportRow[];
  const visible = sortQueue(all.filter((r) => (filter === "all" || r.status === filter) && (!onlyMine || r.assigned_to === user.id)));
  const ids = [...new Set(all.flatMap((r) => [r.created_by, r.assigned_to]).filter((x): x is string => Boolean(x)))];
  const names: Record<string, string> = {};
  if (ids.length) {
    const { data: profiles } = await supabase.from("profiles").select("id, full_name, display_name").in("id", ids);
    for (const p of profiles ?? []) names[p.id as string] = (p.display_name as string | null) || (p.full_name as string | null) || "Unnamed";
  }
  const href = (s: string, m: boolean) => `/team/support?${new URLSearchParams({ ...(s !== "all" ? { status: s } : {}), ...(m ? { mine: "1" } : {}) }).toString()}`;
  const chip = (active: boolean) => `rounded-full border px-3 py-1 text-caption ${active ? "border-accent bg-accent/10 text-accent-text dark:text-accent-text-dark" : "border-border-subtle text-text-secondary dark:border-border-subtle-dark dark:text-text-secondary-dark"}`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Support" />
      <nav aria-label="Filter requests" className="flex flex-wrap items-center gap-2">
        {FILTERS.map((s) => (
          <Link key={s} href={href(s, onlyMine)} className={chip(filter === s)} aria-current={filter === s ? "true" : undefined}>{s === "all" ? "All" : STATUS_LABEL[s]}</Link>
        ))}
        <Link href={href(filter, !onlyMine)} className={chip(onlyMine)} aria-current={onlyMine ? "true" : undefined}>Assigned to me</Link>
      </nav>
      {visible.length === 0 ? (
        <EmptyState icon={<LifeBuoy className="h-6 w-6" />} title="No requests here" description="Support requests from clients appear here." />
      ) : (
        <SupportQueue rows={visible} canHandle={hasPermission === true || founderTier === true} userId={user.id} names={names} />
      )}
    </div>
  );
}
