/** What planning and playing earn. Planning is the main source; play XP is capped per day. Pure (tested). */

export const REWARD = {
  task: 10,
  focusTask: 15,
  project: 50,
  /** Treats per finished task (planning is the only way to get treats). */
  treatsPerTask: 1,
  /** XP for feeding a treat (not capped: treats are already limited by tasks). */
  treat: 5,
  catch: 1,
  trick: 2,
  /** Most XP play (catches, tricks) can earn in one day. */
  playCapPerDay: 50,
  /** A small gift on the first visit, so there's something to feed right away. */
  welcomeTreats: 3,
} as const;

export type PlayXp = { day: string | null; xp: number };

/** Grants up to `amount` play XP for `today`, respecting the daily cap. */
export function grantPlayXp(prev: PlayXp, today: string, amount: number): { granted: number; next: PlayXp } {
  const used = prev.day === today ? prev.xp : 0;
  const granted = Math.max(0, Math.min(amount, REWARD.playCapPerDay - used));
  return { granted, next: { day: today, xp: used + granted } };
}

export const playXpLeft = (prev: PlayXp, today: string) => REWARD.playCapPerDay - (prev.day === today ? prev.xp : 0);

/** XP for one finished task: focus tasks (starred for the day they were done) are worth a bit more. */
export const taskXp = (focusDate: string | null, doneDay: string) => (focusDate === doneDay ? REWARD.focusTask : REWARD.task);
