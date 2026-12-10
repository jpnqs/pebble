import { cn } from "@/lib/utils";

/** Quiet section heading above a task list ("Focus", "Leftovers from earlier", …). */
export function ListSection({
  title,
  icon,
  count,
  action,
  hint,
  children,
  className,
}: {
  title: React.ReactNode;
  icon?: React.ReactNode;
  count?: number;
  action?: React.ReactNode;
  hint?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("space-y-1", className)}>
      <div className="flex min-h-8 items-center gap-2 px-1">
        <h2 className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
          {icon}
          {title}
          {count !== undefined && count > 0 && <span className="text-xs font-normal tabular-nums">{count}</span>}
        </h2>
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {hint && <p className="px-1 text-xs text-muted-foreground/80">{hint}</p>}
      {children}
    </section>
  );
}
