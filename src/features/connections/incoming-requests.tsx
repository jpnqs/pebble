/**
 * Integration slot for the Inbox: tasks other Pebble users sent you that wait for your answer.
 * Renders nothing when there are none. Keep the export name and props stable.
 */
import { incomingRequests } from "@/server/connections/queries";
import { getUserContext } from "@/server/context";
import { RequestCards } from "./components/request-cards";

export async function IncomingRequests({ className }: { className?: string }) {
  const ctx = await getUserContext();
  const requests = await incomingRequests(ctx.userId);
  if (requests.length === 0) return null;
  return <RequestCards requests={requests} today={ctx.today} className={className} />;
}
