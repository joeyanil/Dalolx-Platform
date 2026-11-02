import { Skeleton } from "@/components/foundations/Skeleton";

// 09_DASHBOARD_UI_SPEC.md §2: Project detail → "Skeleton sections".
export default function ProjectDetailLoading() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-24" />
      <Skeleton className="h-32" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-32" />
        {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16" />)}
      </div>
    </div>
  );
}
