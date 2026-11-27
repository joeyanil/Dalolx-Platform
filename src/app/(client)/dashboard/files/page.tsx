import Link from "next/link";
import { File as FileIcon, FileImage, FileText, Folder } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/foundations/EmptyState";
import { FileDownloadLink } from "@/components/dashboard/FileDownloadLink";
import { Reveal } from "@/components/dashboard/ui/Reveal";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/project-status";

const CATEGORY_LABEL: Record<string, string> = {
  contract_legal: "Contract",
  payment_evidence: "Payment evidence",
  milestone_deliverable: "Deliverable",
  final_deliverable: "Final deliverable",
  message_attachment: "Message attachment",
  portfolio_public: "Portfolio",
};

const size = (bytes: number | null) => (!bytes ? "" : bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
function Icon({ mime }: { mime: string | null }) {
  const cls = "h-5 w-5";
  if (mime?.startsWith("image/")) return <FileImage className={cls} aria-hidden="true" />;
  if (mime === "application/pdf" || mime?.startsWith("text/")) return <FileText className={cls} aria-hidden="true" />;
  return <FileIcon className={cls} aria-hidden="true" />;
}

// What a client wants here: "where is the thing they sent me". Filter by kind, newest first, the project it belongs to, one button to get it.
export default async function ClientFilesPage({ searchParams }: { searchParams?: Promise<{ kind?: string }> } = {}) {
  const supabase = await createServerSupabaseClient();
  // files RLS already scopes this to the caller's own organization/project relationship — no additional filtering needed here.
  const { data: files, error } = await supabase
    .from("files")
    .select("id, category, mime_type, size_bytes, created_at, projects(title)")
    .eq("lifecycle_state", "active")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load your files.");

  const all = files ?? [];
  const kinds = [...new Set(all.map((f) => f.category))];
  const requested = (await searchParams)?.kind;
  const kind = requested && kinds.includes(requested) ? requested : "all";
  const shown = kind === "all" ? all : all.filter((f) => f.category === kind);
  const rowsWithProject = shown.map((f) => {
    const p = Array.isArray(f.projects) ? f.projects[0] : f.projects;
    return { ...f, project: (p as { title?: string } | null | undefined)?.title ?? null };
  });
  const byProject = new Map<string, typeof rowsWithProject>();
  for (const r of rowsWithProject) byProject.set(r.project ?? "Not tied to a project", [...(byProject.get(r.project ?? "Not tied to a project") ?? []), r]);
  const groups = [...byProject.entries()];
  const tab = (key: string, label: string, count: number) => (
    <Link key={key} href={key === "all" ? "/dashboard/files" : `/dashboard/files?kind=${key}`} aria-current={kind === key ? "page" : undefined}
      className={cn("inline-flex min-h-[40px] items-center gap-2 rounded-full px-4 text-body-sm font-semibold transition-colors", kind === key ? "clay-accent" : "text-dash-text-2 hover:text-dash-text")}>
      {label}<span className={cn("rounded-full px-2 text-caption tabular-nums", kind === key ? "bg-black/15" : "bg-dash-soft")}>{count}</span>
    </Link>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Files" description={all.length === 0 ? "Everything we share with you, in one place." : `${all.length} ${all.length === 1 ? "file" : "files"} across your projects. Newest first, grouped by project.`} />

      {all.length === 0 ? (
        <EmptyState icon={<Folder className="h-6 w-6" />} title="No files yet" description="When we deliver a milestone or send your contract, the files land here. You can download them any time, and they stay for as long as your project does." />
      ) : (
        <>
          {kinds.length > 1 && (
            <nav aria-label="Filter files" className="clay-well flex w-fit max-w-full flex-wrap gap-1 p-1.5">
              {tab("all", "Everything", all.length)}
              {kinds.map((k) => tab(k, CATEGORY_LABEL[k] ?? k.replace(/_/g, " "), all.filter((f) => f.category === k).length))}
            </nav>
          )}
          {shown.length === 0 && <p className="clay-well p-6 text-center text-body-sm text-dash-text-2">No files of this kind yet.</p>}
          {groups.map(([title, rows], gi) => (
            <Reveal key={title} delay={gi === 0 ? 0 : 40}>
              <section aria-label={title}>
                {groups.length > 1 && <h2 className="mb-3 flex min-h-[32px] items-baseline gap-2 text-h4 font-semibold text-dash-text">{title}<span className="text-caption font-normal tabular-nums text-dash-text-3">{rows.length}</span></h2>}
                <ul className="clay-stagger grid gap-3 sm:grid-cols-2">
                  {rows.map((f) => (
                    <li key={f.id} className="clay clay-lift flex items-center gap-4 p-4">
                      <span aria-hidden="true" className="clay-well grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-dash-accent"><Icon mime={f.mime_type} /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-body-sm font-semibold text-dash-text">{CATEGORY_LABEL[f.category] ?? f.category.replace(/_/g, " ")}</p>
                        <p className="truncate text-caption text-dash-text-3">{formatDate(f.created_at)}{f.size_bytes ? `, ${size(f.size_bytes)}` : ""}{groups.length === 1 && f.project ? `, ${f.project}` : ""}</p>
                      </div>
                      <FileDownloadLink fileId={f.id}>Download</FileDownloadLink>
                    </li>
                  ))}
                </ul>
              </section>
            </Reveal>
          ))}
        </>
      )}
    </div>
  );
}
