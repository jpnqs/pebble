/** Server entry for /waiting: static header, data streamed inside <Suspense>. */
import { Hourglass } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { EmptyState, PageHeader } from "@/components/page-header";
import { StaleRequests } from "@/features/connections/stale-requests";
import { TaskListSkeleton } from "@/features/tasks";
import { getUserContext } from "@/server/context";
import { WaitingBoard } from "../components/waiting-board";
import { listWaitingTasks, peopleMetaFor, waitingSince } from "../queries";

export async function WaitingPage() {
  const t = await getTranslations("people.waiting");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <Suspense fallback={null}>
        <StaleRequests />
      </Suspense>
      <Suspense fallback={<TaskListSkeleton rows={5} />}>
        <WaitingData />
      </Suspense>
    </>
  );
}

async function WaitingData() {
  const t = await getTranslations("people.waiting");
  const ctx = await getUserContext();
  const tasks = await listWaitingTasks(ctx);
  const meta = await peopleMetaFor(ctx, tasks);
  return (
    <WaitingBoard
      mode="board"
      idPrefix="waiting"
      tasks={tasks}
      since={waitingSince(tasks, ctx.settings.timezone)}
      meta={meta}
      ctx={{ today: ctx.today, weekStartsOn: ctx.weekStartsOn }}
      showKeysHint
      emptyState={<EmptyState icon={Hourglass}>{t.rich("empty", { key: (key) => <span className="max-md:hidden">{key}</span> })}</EmptyState>}
    />
  );
}
