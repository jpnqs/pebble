/**
 * Server entry points for /projects and /projects/[id]. Static header/skeleton first; the user's data
 * (session-dependent) streams inside <Suspense>.
 */
import { and, eq } from "drizzle-orm";
import { FolderX } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { tasks } from "@/db/schema";
import { ProjectMeetings } from "@/features/meetings/project-meetings";
import { ProjectWaitingOn } from "@/features/people/project-waiting";
import { QuickAddViewDefaults } from "@/features/quick-add/view-defaults";
import { TaskListSkeleton } from "@/features/tasks";
import { getUserContext } from "@/server/context";
import { listTasks } from "@/server/tasks/queries";
import { ProjectOptionsSeed } from "../lib/options-store";
import { getDecisions, getProject, getProjectSummaries, getTimeline, listBoardColumns } from "../queries";
import { DecisionsLog } from "./decisions-log";
import { ProjectsOverview } from "./overview";
import { ProjectHeader } from "./project-header";
import { ProjectNotes } from "./project-notes";
import { ProjectTabs } from "./project-tabs";
import { ProjectPageWidth, ProjectTasksSwitch, ProjectViewToggle } from "./project-tasks-switch";
import { ProjectTimeline } from "./timeline/project-timeline";

/** How many finished tasks the collapsed Done section shows. */
const DONE_LIMIT = 50;

// ── Overview ─────────────────────────────────────────────────────────────────

export async function ProjectsPage() {
  const t = await getTranslations("projects");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <Suspense fallback={<OverviewSkeleton />}>
        <ProjectsData />
      </Suspense>
    </>
  );
}

async function ProjectsData() {
  const ctx = await getUserContext();
  const projects = await getProjectSummaries(ctx);
  return (
    <>
      <ProjectOptionsSeed options={projects.map(({ id, name, color, status }) => ({ id, name, color, status }))} />
      <ProjectsOverview projects={projects} />
    </>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-2" aria-hidden>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-[66px] rounded-xl" />
      ))}
    </div>
  );
}

// ── Project page ─────────────────────────────────────────────────────────────

export function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<ProjectSkeleton />}>
      <ProjectData params={params} />
    </Suspense>
  );
}

async function ProjectData({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getUserContext();
  const project = await getProject(ctx, id);
  if (!project) return <ProjectNotFound />;

  const [open, done, decisions, columns, timeline] = await Promise.all([
    listTasks(ctx, eq(tasks.projectId, project.id)),
    listTasks(ctx, and(eq(tasks.projectId, project.id), eq(tasks.status, "done")), {
      includeDone: true,
      orderBy: "completedAt",
    }),
    getDecisions(ctx, project.id),
    listBoardColumns(ctx, project.id),
    getTimeline(ctx, project.id),
  ]);
  const listCtx = { today: ctx.today, weekStartsOn: ctx.weekStartsOn };
  const option = { id: project.id, name: project.name, color: project.color, status: project.status };

  return (
    <>
      <QuickAddViewDefaults
        defaults={{ placement: { kind: "anytime" }, projectId: project.id, projectName: project.name }}
      />
      <ProjectPageWidth projectId={project.id} timeline={timeline.phases.length > 0 || timeline.milestones.length > 0} />
      <ProjectHeader project={option} />
      <ProjectTabs
        decisionCount={decisions.length}
        taskActions={<ProjectViewToggle projectId={project.id} />}
        tasks={
          <ProjectTasksSwitch
            projectId={project.id}
            projectName={project.name}
            list={open.filter((t) => !t.people.some((p) => p.role === "waiting_on"))}
            all={open}
            done={done.slice(0, DONE_LIMIT)}
            doneTotal={done.length}
            columns={columns}
            ctx={listCtx}
          >
            <Suspense fallback={null}>
              <ProjectWaitingOn projectId={project.id} />
            </Suspense>
            <Suspense fallback={null}>
              <ProjectMeetings projectId={project.id} />
            </Suspense>
          </ProjectTasksSwitch>
        }
        notes={
          <ProjectNotes
            projectId={project.id}
            notes={project.notes}
            summary={project.summary}
            summaryNotesHash={project.summaryNotesHash}
            today={ctx.today}
          />
        }
        decisions={<DecisionsLog projectId={project.id} decisions={decisions} today={ctx.today} />}
        timeline={
          <ProjectTimeline projectId={project.id} projectName={project.name} data={timeline} today={ctx.today} weekStartsOn={ctx.weekStartsOn} />
        }
      />
    </>
  );
}

async function ProjectNotFound() {
  const t = await getTranslations("projects.page");
  return (
    <div className="space-y-4">
      <EmptyState icon={FolderX}>{t("notFound")}</EmptyState>
      <div className="text-center">
        <Button variant="ghost" asChild>
          <Link href="/projects">{t("backToProjects")}</Link>
        </Button>
      </div>
    </div>
  );
}

function ProjectSkeleton() {
  return (
    <div aria-hidden>
      <div className="mb-6 space-y-3">
        <Skeleton className="h-7 w-24" />
        <Skeleton className="h-9 w-64" />
      </div>
      <Skeleton className="mb-6 h-9 w-72 rounded-lg" />
      <TaskListSkeleton rows={5} />
    </div>
  );
}
