import { Skeleton } from "@/components/foundations/Skeleton";

// 09_DASHBOARD_UI_SPEC.md §2: Milestones → "Skeleton rows".
export default function MilestonesLoading() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-6 w-24" />
      <Skeleton className="h-8 w-56" />
      <div className="flex flex-col gap-4">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20" />)}
      </div>
    </div>
  );
}
