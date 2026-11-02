import { Skeleton } from "@/components/foundations/Skeleton";

// 09_DASHBOARD_UI_SPEC.md §2: Files → "Skeleton grid".
export default function FilesLoading() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-8 w-24" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
      </div>
    </div>
  );
}
