/**
 * The mood slot at the top of Today: the "How are you today?" card, or (rarely) the care line.
 * Owned by the mood feature; rendered by the Today view next to the routine card. Server component.
 */
import { getUserContext } from "@/server/context";
import { getMoodCardState } from "./queries";
import { CareCardView, MoodCardView } from "./today-card-view";

export async function TodayMoodCard() {
  const ctx = await getUserContext();
  const { care, checkIn } = await getMoodCardState(ctx);
  if (care) return <CareCardView thenCheckIn={checkIn} />;
  if (checkIn) return <MoodCardView />;
  return null;
}
