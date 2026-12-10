import { projectColor } from "@/features/tasks";
import { cn } from "@/lib/utils";

/** The small round project color marker. */
export function ColorDot({ color, className }: { color: string | null | undefined; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2.5 shrink-0 rounded-full", className)}
      style={{ backgroundColor: projectColor(color) }}
    />
  );
}
