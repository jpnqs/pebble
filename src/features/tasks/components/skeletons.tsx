import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const WIDTHS = ["w-3/5", "w-2/5", "w-4/5", "w-1/2", "w-2/3", "w-1/3"];

/** Calm placeholder rows while a list loads. */
export function TaskListSkeleton({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-0.5", className)} aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex min-h-11 items-center gap-1 md:min-h-10">
          <span className="grid size-11 place-items-center md:size-8">
            <Skeleton className="size-[18px] rounded-full" />
          </span>
          <Skeleton className={cn("h-3.5 rounded-full", WIDTHS[i % WIDTHS.length])} />
        </div>
      ))}
    </div>
  );
}

/** Page header + list placeholder. */
export function ViewSkeleton({ title, rows = 5 }: { title?: string; rows?: number }) {
  return (
    <>
      <header className="mb-8 space-y-2">
        {title ? (
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
        ) : (
          <Skeleton className="h-8 w-48" />
        )}
        <Skeleton className="h-4 w-32" />
      </header>
      <TaskListSkeleton rows={rows} />
    </>
  );
}
