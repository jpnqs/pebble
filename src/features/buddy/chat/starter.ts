/**
 * "Since last time": one starter chip when the chat opens after a gap, built from data Pebble already
 * has (no tokens until the user sends it; tapping only fills in the message). Pure (tested).
 */
import { addDaysISO, type ISODate } from "@/lib/dates";

/** Looking back further than this is no longer "since last time". */
export const SINCE_MAX_DAYS = 14;

/** The chat opens after a gap: it was last opened on this device before today (never: no gap yet). */
export function openedAfterGap(lastOpened: string | null, today: ISODate): boolean {
  return Boolean(lastOpened && /^\d{4}-\d{2}-\d{2}$/.test(lastOpened) && lastOpened < today);
}

/** The first day to look back to: the day it was last opened, at most two weeks ago. */
export function sinceDay(lastOpened: ISODate, today: ISODate): ISODate {
  const floor = addDaysISO(today, -SINCE_MAX_DAYS);
  return lastOpened < floor ? floor : lastOpened;
}

export type SinceCounts = {
  /** Tasks finished yesterday. */
  finishedYesterday: number;
  /** Tasks the user was waiting on someone for that got done since last time (a sent request coming back done closes them). */
  cameBack: number;
};

export type Starter = { key: "both" | "finished" | "cameBack"; finished: number; cameBack: number };

/** Which starter to offer, or null when there's nothing to tell. */
export function sinceStarter(c: SinceCounts): Starter | null {
  const finished = Math.max(0, c.finishedYesterday);
  const cameBack = Math.max(0, c.cameBack);
  if (finished > 0 && cameBack > 0) return { key: "both", finished, cameBack };
  if (finished > 0) return { key: "finished", finished, cameBack };
  if (cameBack > 0) return { key: "cameBack", finished, cameBack };
  return null;
}
