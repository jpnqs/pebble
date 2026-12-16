/**
 * Integration slot for the person page: the Pebble connection linked to this person (rule, tasks
 * between you, activity), or a way to invite them. Keep the export name and props stable.
 */
import { dayBoundsIn } from "@/lib/dates";
import { personConnection } from "@/server/connections/queries";
import { getUserContext } from "@/server/context";
import { ConnectionPanel, InviteCard } from "./components/connection-panel";

export async function PersonConnection({ person }: { person: { id: string; name: string; isTeam: boolean } }) {
  const ctx = await getUserContext();
  const [weekStart] = dayBoundsIn(ctx.weekStart, ctx.settings.timezone);
  const connection = await personConnection(ctx.userId, person.id, weekStart);
  if (connection) return <ConnectionPanel connection={connection} />;
  if (person.isTeam) return null;
  return <InviteCard personId={person.id} name={person.name} />;
}
