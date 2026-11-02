import { Skeleton } from "@/components/foundations/Skeleton";

export default function RolesLoading() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-8 w-24" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
      </div>
    </div>
  );
}
