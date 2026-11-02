import { Skeleton } from "@/components/foundations/Skeleton";

export default function NewProjectLoading() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-96" />
    </div>
  );
}
