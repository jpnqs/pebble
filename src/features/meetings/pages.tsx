/**
 * Server entry points for /meetings and /meetings/[id]. Static header/skeleton, user data streamed
 * inside <Suspense> (session- and param-dependent).
 */
import { eq } from "drizzle-orm";
import { NotebookPen } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { tasks as tasksTable } from "@/db/schema";
import { TaskListSkeleton } from "@/features/tasks";
import { getUserContext } from "@/server/context";
import { listTasks } from "@/server/tasks/queries";
import { MeetingView } from "./components/meeting-view";
import { MeetingsList } from "./components/meetings-list";
import { groupOneOnOnes } from "./lib/one-on-one";
import { getAttachedTasks, getAttendeeTasks, getMeeting, listMeetings } from "./queries";

/** Attendees the 1:1 panel looks at (a big meeting is not a 1:1). */
const MAX_ONE_ON_ONES = 8;

// ── List ─────────────────────────────────────────────────────────────────────

export async function MeetingsPage() {
  const t = await getTranslations("meetings");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <Suspense fallback={<TaskListSkeleton rows={5} />}>
        <MeetingsData />
      </Suspense>
    </>
  );
}

async function MeetingsData() {
  const ctx = await getUserContext();
  const meetings = await listMeetings(ctx);
  return <MeetingsList meetings={meetings} today={ctx.today} weekStartsOn={ctx.weekStartsOn} />;
}

// ── Detail ───────────────────────────────────────────────────────────────────

export function MeetingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string | string[] }> }) {
  return (
    <Suspense fallback={<MeetingSkeleton />}>
      <MeetingData params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function MeetingData({ params, searchParams }: Parameters<typeof MeetingPage>[0]) {
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const ctx = await getUserContext();
  const meeting = await getMeeting(ctx, id);
  if (!meeting) {
    const t = await getTranslations("meetings");
    return (
      <div className="space-y-4">
        <EmptyState icon={NotebookPen}>{t("notFound")}</EmptyState>
        <div className="text-center">
          <Button variant="ghost" asChild>
            <Link href="/meetings">{t("back")}</Link>
          </Button>
        </div>
      </div>
    );
  }
  const [tasks, attached, attendeeTasks] = await Promise.all([
    listTasks(ctx, eq(tasksTable.meetingId, meeting.id), { includeDone: true }),
    getAttachedTasks(ctx, meeting.id),
    getAttendeeTasks(ctx, meeting.attendees.slice(0, MAX_ONE_ON_ONES).map((a) => a.id)),
  ]);
  return (
    <MeetingView
      key={meeting.id}
      meeting={meeting}
      tasks={tasks.filter((t) => t.status !== "cancelled")}
      attached={attached.filter((t) => t.status !== "cancelled")}
      oneOnOnes={groupOneOnOnes(meeting.attendees.slice(0, MAX_ONE_ON_ONES), attendeeTasks, meeting.id)}
      ctx={{ today: ctx.today, weekStartsOn: ctx.weekStartsOn }}
      isNew={search.new === "1"}
    />
  );
}

function MeetingSkeleton() {
  return (
    <div aria-hidden className="space-y-4">
      <Skeleton className="h-6 w-28 rounded-lg" />
      <Skeleton className="h-9 w-2/3 rounded-lg" />
      <div className="flex gap-2">
        <Skeleton className="h-8 w-32 rounded-xl" />
        <Skeleton className="h-8 w-28 rounded-xl" />
      </div>
      <Skeleton className="mt-6 h-[45vh] w-full rounded-xl" />
    </div>
  );
}
