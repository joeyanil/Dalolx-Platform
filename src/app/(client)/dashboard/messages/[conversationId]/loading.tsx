import { Skeleton } from "@/components/foundations/Skeleton";

export default function ConversationLoading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-8 w-48" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="ml-auto h-12 w-1/2" />
        <Skeleton className="h-12 w-3/5" />
        <Skeleton className="ml-auto h-12 w-2/5" />
      </div>
    </div>
  );
}
