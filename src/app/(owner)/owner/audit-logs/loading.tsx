import { PageSkeleton } from "@/components/foundations/PageSkeleton";

export default function AuditLogsLoading() {
  return <PageSkeleton variant="list" figures={0} rows={8} />;
}
