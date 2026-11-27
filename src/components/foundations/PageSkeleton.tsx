import { Skeleton } from "@/components/foundations/Skeleton";

/**
 * Loading shapes that match the page they stand in for, so nothing jumps when the real content arrives.
 * list: title, a row of figures, then rows. board: three columns of cards. form: stacked fields. detail: header and two columns.
 */
export function PageSkeleton({ variant = "list", figures = 3, rows = 5 }: { variant?: "list" | "board" | "form" | "detail"; figures?: number; rows?: number }) {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      {variant === "list" && (
        <>
          {figures > 0 && (
            <div className="grid gap-3 sm:grid-cols-3">
              {Array.from({ length: figures }).map((_, i) => <Skeleton key={i} className="h-24" />)}
            </div>
          )}
          <div className="flex flex-col gap-3">
            {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-16" />)}
          </div>
        </>
      )}
      {variant === "board" && (
        <div className="grid gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, c) => (
            <div key={c} className="flex flex-col gap-3">
              <Skeleton className="h-6 w-24" />
              {Array.from({ length: 3 - (c % 2) }).map((_, i) => <Skeleton key={i} className="h-28" />)}
            </div>
          ))}
        </div>
      )}
      {variant === "form" && (
        <div className="flex max-w-2xl flex-col gap-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className={i === 3 ? "h-32" : "h-12"} />
            </div>
          ))}
          <Skeleton className="h-12 w-40 rounded-full" />
        </div>
      )}
      {variant === "detail" && (
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <div className="flex flex-col gap-4"><Skeleton className="h-40" /><Skeleton className="h-56" /></div>
          <div className="flex flex-col gap-4"><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
        </div>
      )}
      <span className="sr-only">Loading</span>
    </div>
  );
}
