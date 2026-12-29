"use client";

import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import type { MenuContent } from "@/components/item-menu/menu";
import { useItemMenu } from "@/components/item-menu/use-item-menu";
import { ListSection, projectColor, useTaskDetail, useTaskMenu, type TaskListCtx } from "@/features/tasks";
import { cn } from "@/lib/utils";
import type { TaskView } from "@/server/tasks/queries";
import { layoutTimeline, minutesToTime, visibleRange } from "./lib/timeline";

/** Pixels per hour on the timeline. */
const HOUR_PX = 44;
/** How far outside the planned hours the timeline still stretches to show the "now" line. */
const NOW_REACH_MIN = 180;

/**
 * Minutes since midnight in the given timezone (the user's setting; device clock when absent),
 * ticking every minute; null until mounted.
 */
function useNowMinutes(timeZone?: string) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const fmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
    const read = () => {
      const parts = fmt.formatToParts(new Date());
      const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
      setNow(get("hour") * 60 + get("minute"));
    };
    read();
    const id = setInterval(read, 60_000);
    return () => clearInterval(id);
  }, [timeZone]);
  return now;
}

/**
 * Slim timeline of today's tasks that have a start time. Owned by the week feature;
 * rendered by the Today view (receives the same tasks the list shows).
 */
export function TodayTimeline({ tasks, ctx, timeZone }: { tasks: TaskView[]; ctx: TaskListCtx; timeZone?: string }) {
  const t = useTranslations("week.timeline");
  const detail = useTaskDetail();
  const taskMenu = useTaskMenu(ctx);
  const now = useNowMinutes(timeZone);
  // `tasks` are already resolved by the Today view (optimistic edits included). Don't register
  // them in the page pool again: that array changes with every optimistic update.
  const byId = useMemo(() => new Map(tasks.map((x) => [x.id, x])), [tasks]);
  const blocks = useMemo(() => layoutTimeline(tasks.filter((x) => x.status === "open")), [tasks]);
  const base = visibleRange(blocks);
  if (!base) return null;
  // Stretch to include "now" when it is close to the planned part of the day.
  const nearNow = now !== null && now >= base.from - NOW_REACH_MIN && now <= base.to + NOW_REACH_MIN;
  const range = nearNow ? visibleRange([...blocks, { start: now, end: now }])! : base;

  const height = ((range.to - range.from) / 60) * HOUR_PX;
  const y = (min: number) => ((min - range.from) / 60) * HOUR_PX;
  const hours = Array.from({ length: (range.to - range.from) / 60 + 1 }, (_, i) => range.from + i * 60);
  const showNow = now !== null && now >= range.from && now <= range.to;

  return (
    <ListSection title={t("title")} icon={<Clock className="size-3.5" />}>
      <div className="relative ml-1" style={{ height }} role="list" aria-label={t("title")}>
        {hours.map((h) => (
          <div key={h} className="absolute inset-x-0 flex items-center gap-2" style={{ top: y(h) }} aria-hidden>
            <span className="w-10 -translate-y-1/2 text-right text-[11px] text-muted-foreground/80 tabular-nums">
              {minutesToTime(h)}
            </span>
            <span className="h-px flex-1 bg-border/60" />
          </div>
        ))}

        <div className="absolute inset-y-0 right-0 left-12">
          {blocks.map((b) => {
            const task = byId.get(b.id);
            if (!task) return null;
            const top = y(b.start);
            const h = Math.max(y(b.end) - top, 22);
            const color = task.project ? projectColor(task.project.color) : "var(--primary)";
            return (
              <Block
                key={b.id}
                menu={() => taskMenu(task)}
                role="listitem"
                onClick={() => detail.open(task.id)}
                className={cn(
                  "absolute flex items-start gap-2 overflow-hidden rounded-lg border-l-[3px] bg-accent/60 px-2 py-1 text-left text-xs transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                  b.guessed && "bg-muted/60 hover:bg-muted",
                )}
                style={{
                  top: top + 1,
                  height: h - 2,
                  left: `calc(${(b.lane / b.lanes) * 100}% + 2px)`,
                  width: `calc(${100 / b.lanes}% - 4px)`,
                  borderLeftColor: color,
                }}
                title={b.guessed ? `${task.title} · ${t("noEstimate")}` : task.title}
              >
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {b.guessed ? minutesToTime(b.start) : t("untilTime", { start: minutesToTime(b.start), end: minutesToTime(b.end) })}
                </span>
                <span className="min-w-0 truncate font-medium">{task.title}</span>
              </Block>
            );
          })}
        </div>

        {showNow && (
          <div className="pointer-events-none absolute right-0 left-10 flex items-center" style={{ top: y(now) }} aria-label={t("now")}>
            <span className="size-2 -translate-x-1/2 rounded-full bg-primary" />
            <span className="h-px flex-1 bg-primary/70" />
          </div>
        )}
      </div>
    </ListSection>
  );
}

/** One task on the timeline: opens its details, with the task's menu on right-click or hold. */
function Block({ menu, ...props }: React.ComponentProps<"button"> & { menu: () => MenuContent }) {
  const itemMenu = useItemMenu(menu);
  return <button type="button" {...props} {...itemMenu.props} />;
}
