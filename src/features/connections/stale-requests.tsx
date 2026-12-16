/**
 * Integration slot for the Waiting on page: requests I sent that are still unanswered after a few
 * days ("Still waiting on {name}"), with Withdraw and one optional note. Renders nothing otherwise.
 * Keep the export name and props stable.
 */
import { staleRequests } from "@/server/connections/queries";
import { getUserContext } from "@/server/context";
import { StaleRequestCards } from "./components/stale-request-cards";

export async function StaleRequests() {
  const ctx = await getUserContext();
  const requests = await staleRequests(ctx.userId);
  if (requests.length === 0) return null;
  return <StaleRequestCards requests={requests} />;
}
