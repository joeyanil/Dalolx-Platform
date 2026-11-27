import { PageSkeleton } from "@/components/foundations/PageSkeleton";

export default function NotificationsLoading() {
  return <PageSkeleton variant="list" figures={0} rows={6} />;
}
