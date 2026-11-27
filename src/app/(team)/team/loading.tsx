import { PageSkeleton } from "@/components/foundations/PageSkeleton";

export default function TeamLoading() {
  return <PageSkeleton variant="list" figures={3} rows={4} />;
}
