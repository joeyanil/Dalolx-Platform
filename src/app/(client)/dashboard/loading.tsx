import { Skeleton } from "@/components/foundations/Skeleton";

// 09_DASHBOARD_UI_SPEC.md §2: Dashboard (home) → "Skeleton cards". Also the
// inherited fallback for any nested /dashboard/** route without its own
// more specific loading.tsx.
export default function DashboardLoading() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-8 w-48" />
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20" />)}
      </div>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16" />)}
      </div>
    </div>
  );
}
