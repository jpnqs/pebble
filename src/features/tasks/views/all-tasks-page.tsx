/**
 * Server entry point for /tasks (All tasks). The header renders at once; the filters (from the URL)
 * and the first page of tasks stream in inside <Suspense> (session + searchParams are request-time).
 */
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { parseFilters, pruneUnknownIds, serializeFilters } from "@/lib/tasks/filters";
import { normalizeSavedViews } from "@/lib/tasks/saved-views";
import { getUserContext } from "@/server/context";
import { browseTasks, getTaskFilterOptions } from "@/server/tasks/browse";
import { TaskListSkeleton } from "../components/skeletons";
import { AllTasksView } from "./all-tasks-view";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function AllTasksPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("tasks.all");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <Suspense fallback={<AllTasksSkeleton />}>
        <AllTasksData searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function AllTasksData({ searchParams }: { searchParams: SearchParams }) {
  const [ctx, params] = await Promise.all([getUserContext(), searchParams]);
  const options = await getTaskFilterOptions(ctx);
  const filters = pruneUnknownIds(parseFilters(params), options);
  const page = await browseTasks(ctx, filters);
  return (
    <AllTasksView
      filters={filters}
      query={serializeFilters(filters).toString()}
      page={page}
      options={options}
      savedViews={normalizeSavedViews(ctx.settings.savedViews)}
      ctx={{ today: ctx.today, weekStartsOn: ctx.weekStartsOn }}
      timeZone={ctx.settings.timezone}
    />
  );
}

function AllTasksSkeleton() {
  return (
    <div aria-hidden>
      <Skeleton className="mb-3 h-10 w-full rounded-xl" />
      <div className="mb-6 flex flex-wrap gap-2">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-24 rounded-lg" />
        ))}
      </div>
      <TaskListSkeleton rows={8} />
    </div>
  );
}
