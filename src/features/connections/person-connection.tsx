/**
 * Integration slot for the person page: the Pebble connection linked to this person (rule, tasks
 * between you, activity), or a way to invite them. Keep the export name and props stable.
 */
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { taskPeople, tasks } from "@/db/schema";
import { dayBoundsIn } from "@/lib/dates";
import { personConnection } from "@/server/connections/queries";
import { getUserContext } from "@/server/context";
import { listTasks } from "@/server/tasks/queries";
import { ConnectionPanel, InviteCard } from "./components/connection-panel";

export async function PersonConnection({ person }: { person: { id: string; name: string; isTeam: boolean } }) {
  const ctx = await getUserContext();
  const [weekStart] = dayBoundsIn(ctx.weekStart, ctx.settings.timezone);
  const connection = await personConnection(ctx.userId, person.id, weekStart);
  if (connection) return <ConnectionPanel connection={connection} />;
  if (person.isTeam) return null;
  // Open tasks linked to them, to pick one as the invite's first task.
  const linked = await listTasks(
    ctx,
    inArray(tasks.id, db.select({ id: taskPeople.taskId }).from(taskPeople).where(eq(taskPeople.personId, person.id))),
  );
  return <InviteCard personId={person.id} name={person.name} tasks={linked.slice(0, 30).map((x) => ({ id: x.id, title: x.title }))} />;
}
