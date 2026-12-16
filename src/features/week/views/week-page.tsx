/**
 * Server entry point for /week. The static shell renders immediately; the user's week streams in
 * inside <Suspense> (session + searchParams are request-time).
 */
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { TaskListSkeleton } from "@/features/tasks";
import { addDaysISO } from "@/lib/dates";
import { getUserContext } from "@/server/context";
import { getInboxTasks, getTasksBetween } from "@/server/tasks/queries";
import { WeekView } from "../components/week-view";
import { resolveWeekStart } from "../lib/week";
import { getLastWeek } from "../queries";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export function WeekPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<WeekSkeleton />}>
      <WeekData searchParams={searchParams} />
    </Suspense>
  );
}

async function WeekData({ searchParams }: { searchParams: SearchParams }) {
  const [ctx, params] = await Promise.all([getUserContext(), searchParams]);
  const weekStart = resolveWeekStart(params.week, ctx.today, ctx.weekStartsOn);
  const [tasks, inbox, lastWeek] = await Promise.all([
    getTasksBetween(ctx, weekStart, addDaysISO(weekStart, 6)),
    getInboxTasks(ctx),
    weekStart === ctx.weekStart ? getLastWeek(ctx) : null,
  ]);
  return (
    <WeekView
      weekStart={weekStart}
      thisWeekStart={ctx.weekStart}
      tasks={tasks}
      inbox={inbox}
      lastWeek={lastWeek}
      ctx={{ today: ctx.today, weekStartsOn: ctx.weekStartsOn }}
      capacityMin={ctx.settings.dailyCapacityMin}
    />
  );
}

function WeekSkeleton() {
  return (
    <div aria-hidden>
      <header className="mb-6 space-y-2">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-40" />
      </header>
      <Skeleton className="mb-6 h-16 w-full rounded-2xl" />
      <TaskListSkeleton rows={6} />
    </div>
  );
}
