import { FileEdit } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { SiteContentEditor } from "@/components/dashboard/SiteContentEditor";
import { AddSiteContentKeyForm } from "@/components/dashboard/AddSiteContentKeyForm";

// Master Spec §8.3: "Content management | Site-wide content | `site_content`
// entries | Edit | Founder." Previously had no route or page at all — the
// only reader of site_content anywhere in the app was the public /legal
// page, and there was no writer/editor UI despite site_content_write RLS
// (0013) already permitting founder/owner writes.
export default async function OwnerContentManagementPage() {
  const supabase = await createServerSupabaseClient();
  const { data: entries, error } = await supabase
    .from("site_content")
    .select("key, version, content, published_at, created_at")
    .order("key", { ascending: true })
    .order("version", { ascending: false });

  if (error) throw new Error("Could not load site content.");

  // Latest version per key (entries are already version-desc within key).
  const latestByKey = new Map<string, (typeof entries)[number]>();
  for (const e of entries ?? []) {
    if (!latestByKey.has(e.key)) latestByKey.set(e.key, e);
  }
  const latest = [...latestByKey.values()];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Content management" description="Site-wide content entries, versioned on every edit." actions={<AddSiteContentKeyForm />} />

      {latest.length === 0 ? (
        <EmptyState icon={<FileEdit className="h-6 w-6" />} title="No content entries yet" description="Add a content key to get started." />
      ) : (
        <div className="flex flex-col gap-4">
          {latest.map((entry) => (
            <Card key={entry.key} className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-body-sm font-medium text-text-primary dark:text-text-primary-dark">{entry.key}</p>
                  <p className="text-caption text-text-tertiary">v{entry.version} · {new Date(entry.created_at).toLocaleDateString()}</p>
                </div>
                <StatusBadge label={entry.published_at ? "published" : "draft"} tone={entry.published_at ? "success" : "neutral"} />
              </div>
              <p className="line-clamp-3 whitespace-pre-wrap text-body-sm text-text-secondary dark:text-text-secondary-dark">{entry.content}</p>
              <div>
                <SiteContentEditor contentKey={entry.key} initialContent={entry.content} published={Boolean(entry.published_at)} />
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
