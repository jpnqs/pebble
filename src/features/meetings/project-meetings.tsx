import { getUserContext } from "@/server/context";
import { MeetingsSlot } from "./components/meetings-slot";
import { getProjectMeetings } from "./queries";

/**
 * Meetings of one project (upcoming + recent), shown on the project page. Owned by meetings;
 * server component that reads the session, so render it inside <Suspense>. Renders nothing when empty.
 */
export async function ProjectMeetings({ projectId }: { projectId: string }) {
  const ctx = await getUserContext();
  const { upcoming, recent } = await getProjectMeetings(ctx, projectId);
  return <MeetingsSlot upcoming={upcoming} recent={recent} today={ctx.today} showProject={false} />;
}
