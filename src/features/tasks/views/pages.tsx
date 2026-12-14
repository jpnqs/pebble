/**
 * Server entry points for the Inbox, Today and Someday routes. Each page renders a static
 * header/skeleton and streams the user's data inside <Suspense> (session-dependent).
 */
import { Cloud, Inbox } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { EmptyState, PageHeader } from "@/components/page-header";
import { IncomingRequests } from "@/features/connections/incoming-requests";
import { QuickAddViewDefaults } from "@/features/quick-add/view-defaults";
import { TodayMoodCard } from "@/features/mood/today-card";
import { TodayRoutineCard } from "@/features/routines/today-card";
import { hasAiKey } from "@/server/ai/config";
import { getUserContext } from "@/server/context";
import { getCompletedOn, getInboxTasks, getSomedayTasks, getTodayTasks } from "@/server/tasks/queries";
import { TaskListSkeleton, ViewSkeleton } from "../components/skeletons";
import { InboxTriage } from "../components/inbox-triage";
import { TaskList } from "../components/task-list";
import { SomedayList } from "./someday-list";
import { TodayView } from "./today-view";

function listCtx(ctx: { today: string; weekStartsOn: number }) {
  return { today: ctx.today, weekStartsOn: ctx.weekStartsOn };
}

// ── Inbox ────────────────────────────────────────────────────────────────────

export async function InboxPage() {
  const t = await getTranslations("tasks.inbox");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <Suspense fallback={<TaskListSkeleton />}>
        <InboxData />
      </Suspense>
    </>
  );
}

async function InboxData() {
  const t = await getTranslations("tasks.inbox");
  const ctx = await getUserContext();
  const [tasks, ai] = await Promise.all([getInboxTasks(ctx), hasAiKey(ctx.userId)]);
  return (
    <>
      <Suspense fallback={null}>
        <IncomingRequests className="mb-6" />
      </Suspense>
      {ai && <InboxTriage tasks={tasks} ctx={listCtx(ctx)} className="mb-4" />}
      <TaskList
        id="inbox"
        tasks={tasks}
        ctx={listCtx(ctx)}
        addPlacement={{ kind: "inbox" }}
        aria-label={t("title")}
        emptyState={<EmptyState icon={Inbox}>{t("empty")}</EmptyState>}
      />
    </>
  );
}

// ── Someday ──────────────────────────────────────────────────────────────────

export async function SomedayPage() {
  const t = await getTranslations("tasks.someday");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <QuickAddViewDefaults defaults={{ placement: { kind: "someday" } }} />
      <Suspense fallback={<TaskListSkeleton />}>
        <SomedayData />
      </Suspense>
    </>
  );
}

async function SomedayData() {
  const t = await getTranslations("tasks.someday");
  const ctx = await getUserContext();
  const tasks = await getSomedayTasks(ctx);
  return (
    <SomedayList
      tasks={tasks}
      ctx={listCtx(ctx)}
      emptyState={<EmptyState icon={Cloud}>{t("empty")}</EmptyState>}
    />
  );
}

// ── Today ────────────────────────────────────────────────────────────────────

export function TodayPage() {
  return (
    <>
      <QuickAddViewDefaults defaults={{ placement: { kind: "today" } }} />
      <Suspense fallback={<ViewSkeleton rows={6} />}>
        <TodayData />
      </Suspense>
    </>
  );
}

async function TodayData() {
  const ctx = await getUserContext();
  const [{ today, leftovers }, done] = await Promise.all([getTodayTasks(ctx), getCompletedOn(ctx)]);
  return (
    <TodayView
      today={today}
      leftovers={leftovers}
      done={done}
      ctx={listCtx(ctx)}
      capacityMin={ctx.settings.dailyCapacityMin}
      timeZone={ctx.settings.timezone}
      routineCard={
        <>
          <Suspense fallback={null}>
            <TodayRoutineCard />
          </Suspense>
          <Suspense fallback={null}>
            <TodayMoodCard />
          </Suspense>
        </>
      }
    />
  );
}
