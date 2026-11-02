import { Skeleton } from "@/components/foundations/Skeleton";

// Overview shape; also the inherited fallback for /owner/** routes without
// their own loading.tsx (roles, security).
export default function OwnerLoading() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-8 w-40" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20" />)}
      </div>
      <Skeleton className="h-40" />
    </div>
  );
}
