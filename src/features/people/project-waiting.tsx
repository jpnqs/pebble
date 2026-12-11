import { Hourglass } from "lucide-react";
import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { tasks } from "@/db/schema";
import { ListSection } from "@/features/tasks";
import { getUserContext } from "@/server/context";
import { WaitingBoard } from "./components/waiting-board";
import { listWaitingTasks, waitingSince } from "./queries";

/**
 * Waiting-on items of one project, shown on the project page. Owned by people; server component.
 * Renders nothing when nothing in the project is waiting on someone. Render inside <Suspense>.
 */
export async function ProjectWaitingOn({ projectId }: { projectId: string }) {
  const ctx = await getUserContext();
  const list = await listWaitingTasks(ctx, { where: eq(tasks.projectId, projectId) });
  if (list.length === 0) return null;
  const t = await getTranslations("people.project");
  return (
    <ListSection title={t("title")} icon={<Hourglass className="size-4" />} count={list.length}>
      <WaitingBoard
        mode="compact"
        showProject={false}
        idPrefix={`project:${projectId}:waiting`}
        tasks={list}
        since={waitingSince(list, ctx.settings.timezone)}
        ctx={{ today: ctx.today, weekStartsOn: ctx.weekStartsOn }}
      />
    </ListSection>
  );
}
