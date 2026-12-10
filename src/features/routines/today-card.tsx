/**
 * Gentle "Plan your day" / "Wrap up your day" card shown at the top of Today.
 * Owned by the routines feature; rendered by the Today view. Server component.
 */
import { getDay, parseISO } from "date-fns";
import { nowTimeIn } from "@/lib/dates";
import { getUserContext } from "@/server/context";
import { pickTodayCard } from "./lib/card";
import { getCardState } from "./queries";
import { RoutineCardView } from "./today-card-view";

export async function TodayRoutineCard() {
  const ctx = await getUserContext();
  const state = await getCardState(ctx);
  const card = pickTodayCard({
    ...state,
    now: nowTimeIn(ctx.settings.timezone),
    today: ctx.today,
    weekday: getDay(parseISO(ctx.today)),
    weekStart: ctx.weekStart,
    weekStartsOn: ctx.weekStartsOn,
    morningTime: ctx.settings.morningRoutineTime,
    eveningTime: ctx.settings.eveningRoutineTime,
    weeklyReviewDay: ctx.settings.weeklyReviewDay,
  });
  if (!card) return null;
  return <RoutineCardView card={card} />;
}
