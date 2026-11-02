import { Skeleton } from "@/components/foundations/Skeleton";

// 09_DASHBOARD_UI_SPEC.md §2: Payments → "Skeleton rows".
export default function PaymentsLoading() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-8 w-32" />
      <div className="flex flex-col gap-3">
        {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14" />)}
      </div>
    </div>
  );
}
