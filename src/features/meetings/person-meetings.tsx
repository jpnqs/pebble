import { getUserContext } from "@/server/context";
import { MeetingsSlot } from "./components/meetings-slot";
import { getPersonMeetings } from "./queries";

/**
 * Meetings with one person (upcoming + recent), shown on the person page. Owned by meetings;
 * server component that reads the session, so render it inside <Suspense>. Renders nothing when empty.
 */
export async function PersonMeetings({ personId }: { personId: string }) {
  const ctx = await getUserContext();
  const { upcoming, recent } = await getPersonMeetings(ctx, personId);
  return <MeetingsSlot upcoming={upcoming} recent={recent} today={ctx.today} />;
}
