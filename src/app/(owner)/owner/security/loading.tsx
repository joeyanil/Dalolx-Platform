import { Skeleton } from "@/components/foundations/Skeleton";

export default function SecurityLoading() {
  return (
    <div className="flex flex-col gap-10">
      <Skeleton className="h-8 w-24" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-40" />
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-40" />
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
      </div>
    </div>
  );
}
