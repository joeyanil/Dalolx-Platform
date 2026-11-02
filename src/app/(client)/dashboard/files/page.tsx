import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/foundations/EmptyState";
import { FileDownloadLink } from "@/components/dashboard/FileDownloadLink";
import { Folder } from "lucide-react";

const CATEGORY_LABEL: Record<string, string> = {
  contract_legal: "Contract",
  payment_evidence: "Payment evidence",
  milestone_deliverable: "Deliverable",
  final_deliverable: "Final deliverable",
  message_attachment: "Message attachment",
  portfolio_public: "Portfolio",
};

export default async function ClientFilesPage() {
  const supabase = await createServerSupabaseClient();
  // files RLS already scopes this to the caller's own organization/project
  // relationship — no additional filtering needed here.
  const { data: files, error } = await supabase
    .from("files")
    .select("id, category, mime_type, size_bytes, created_at, projects(title)")
    .eq("lifecycle_state", "active")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load your files.");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Files" />

      {!files || files.length === 0 ? (
        <EmptyState icon={<Folder className="h-6 w-6" />} title="No files yet" description="Deliverables, contracts, and other files shared with you will show up here." />
      ) : (
        <div className="divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
          {files.map((f) => {
            const project = Array.isArray(f.projects) ? f.projects[0] : f.projects;
            return (
              <div key={f.id} className="flex items-center justify-between py-4">
                <div>
                  <p className="text-body text-text-primary dark:text-text-primary-dark">{CATEGORY_LABEL[f.category] ?? f.category}</p>
                  <p className="text-caption text-text-tertiary">
                    {project?.title ?? "—"} · {new Date(f.created_at).toLocaleDateString()}
                    {f.size_bytes ? ` · ${(f.size_bytes / 1024).toFixed(0)} KB` : ""}
                  </p>
                </div>
                <FileDownloadLink fileId={f.id}>Download</FileDownloadLink>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
