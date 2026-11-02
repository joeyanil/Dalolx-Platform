import { Skeleton } from "@/components/foundations/Skeleton";

export default function TeamProjectDetailLoading() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-24" />
      <Skeleton className="h-32" />
      <Skeleton className="h-40" />
    </div>
  );
}
