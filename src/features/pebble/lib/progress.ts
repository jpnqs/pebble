/**
 * Pebble's progress as plain data, and every way it changes. Pure (tested): the server loads the
 * row, runs these, and saves the result; the events tell Pebble Mode what to celebrate.
 */
import { newAchievements, type AchievementId } from "./achievements";
import { DEFAULT_OUTFIT, cleanOutfit, itemById, unlockedItems, type ItemId, type Outfit, type Slot } from "./items";
import { levelOf, type LevelInfo } from "./levels";
import { REWARD, grantPlayXp, playXpLeft, taskXp, type PlayXp } from "./rewards";
import { NO_STREAK, advanceStreak, currentStreak, type Streak } from "./streak";
import { TRICKS, trickLevel, type TrickId } from "./tricks";

export type PebbleStats = {
  catches: number;
  treatsFed: number;
  tasks: number;
  projects: number;
  earlyBird: boolean;
  busiestDay: number;
  /** Tasks finished on the latest day seen, for the busiest day. */
  dayTasks: { day: string | null; n: number };
};

export const EMPTY_STATS: PebbleStats = { catches: 0, treatsFed: 0, tasks: 0, projects: 0, earlyBird: false, busiestDay: 0, dayTasks: { day: null, n: 0 } };

export type PebbleState = {
  xp: number;
  treats: number;
  bestCatch: number;
  playXp: PlayXp;
  streak: Streak;
  outfit: Outfit;
  tricks: Partial<Record<TrickId, number>>;
  /** Achievement id → the day it was earned. */
  achievements: Record<string, string>;
  stats: PebbleStats;
  /**
   * Days checked in as rough or low since the streak's last active day: they pause the streak.
   * Loaded with the row, never saved and never part of the view (mood stays out of Pebble Mode).
   */
  restDays?: readonly string[];
};

export const NEW_PEBBLE: PebbleState = {
  xp: 0,
  treats: REWARD.welcomeTreats,
  bestCatch: 0,
  playXp: { day: null, xp: 0 },
  streak: NO_STREAK,
  outfit: {},
  tricks: {},
  achievements: {},
  stats: EMPTY_STATS,
};

/** A task finished at `hour` (0–23, user's timezone) on `doneDay`. */
export function rewardTask(s: PebbleState, task: { focusDate: string | null; doneDay: string; hour: number }): PebbleState {
  const sameDay = s.stats.dayTasks.day === task.doneDay;
  const dayN = sameDay ? s.stats.dayTasks.n + 1 : 1;
  return {
    ...s,
    xp: s.xp + taskXp(task.focusDate, task.doneDay),
    treats: s.treats + REWARD.treatsPerTask,
    streak: advanceStreak(s.streak, task.doneDay, s.restDays),
    stats: {
      ...s.stats,
      tasks: s.stats.tasks + 1,
      earlyBird: s.stats.earlyBird || (task.hour >= 4 && task.hour < 8),
      busiestDay: Math.max(s.stats.busiestDay, dayN),
      dayTasks: { day: task.doneDay, n: dayN },
    },
  };
}

export function rewardProject(s: PebbleState, doneDay: string): PebbleState {
  return { ...s, xp: s.xp + REWARD.project, streak: advanceStreak(s.streak, doneDay, s.restDays), stats: { ...s.stats, projects: s.stats.projects + 1 } };
}

function play(s: PebbleState, today: string, xp: number): PebbleState {
  const { granted, next } = grantPlayXp(s.playXp, today, xp);
  return { ...s, xp: s.xp + granted, playXp: next, streak: advanceStreak(s.streak, today, s.restDays) };
}

/** A rally of `catches` catches in a row ended. */
export function recordRally(s: PebbleState, catches: number, today: string): PebbleState {
  const n = Math.max(0, Math.min(500, Math.floor(catches)));
  if (n === 0) return s;
  const next = play(s, today, n * REWARD.catch);
  return { ...next, bestCatch: Math.max(s.bestCatch, n), stats: { ...next.stats, catches: s.stats.catches + n } };
}

/** Feeds one treat; null when there are none. */
export function feed(s: PebbleState, today: string): PebbleState | null {
  if (s.treats <= 0) return null;
  return {
    ...s,
    treats: s.treats - 1,
    xp: s.xp + REWARD.treat,
    streak: advanceStreak(s.streak, today, s.restDays),
    stats: { ...s.stats, treatsFed: s.stats.treatsFed + 1 },
  };
}

/** Practises a trick; null when Pebble isn't old enough for it yet. */
export function practice(s: PebbleState, trick: TrickId, today: string): PebbleState | null {
  const def = TRICKS.find((t) => t.id === trick);
  if (!def || levelOf(s.xp).level < def.level) return null;
  const next = play(s, today, REWARD.trick);
  return { ...next, tricks: { ...s.tricks, [trick]: (s.tricks[trick] ?? 0) + 1 } };
}

/** Puts an item on (or clears the slot with null); null when the item is locked or doesn't fit. */
export function wear(s: PebbleState, slot: Slot, id: string | null): PebbleState | null {
  if (id === null) {
    const outfit = { ...s.outfit };
    delete outfit[slot];
    return { ...s, outfit };
  }
  const item = itemById(id);
  const { level } = levelOf(s.xp);
  if (!item || item.slot !== slot) return null;
  const outfit = cleanOutfit({ ...s.outfit, [slot]: id }, level, s.achievements);
  return outfit[slot] === id ? { ...s, outfit } : null;
}

export type PebbleEvents = {
  xp: number;
  treats: number;
  levelUps: number[];
  unlocked: ItemId[];
  achievements: AchievementId[];
};

const statsFor = (s: PebbleState) => {
  const levels = Object.values(s.tricks).map((n) => trickLevel(n ?? 0));
  return {
    level: levelOf(s.xp).level,
    bestCatch: s.bestCatch,
    catches: s.stats.catches,
    treatsFed: s.stats.treatsFed,
    fullOutfit: Boolean(s.outfit.hat && s.outfit.face && s.outfit.neck),
    maxTrickLevel: Math.max(0, ...levels),
    tricksKnown: levels.filter((l) => l > 0).length,
    earlyBird: s.stats.earlyBird,
    busiestDay: s.stats.busiestDay,
    projects: s.stats.projects,
    bestStreak: s.streak.best,
  };
};

/** Adds newly earned achievements and lists what changed since `before`, for celebrating. */
export function settle(before: PebbleState, after: PebbleState, today: string): { state: PebbleState; events: PebbleEvents } {
  let state = after;
  const reached = newAchievements(state.achievements, statsFor(state));
  if (reached.length) state = { ...state, achievements: { ...state.achievements, ...Object.fromEntries(reached.map((id) => [id, today])) } };
  // Level achievements can't unlock levels, so one more pass is enough for everything else.
  const from = levelOf(before.xp).level;
  const to = levelOf(state.xp).level;
  const had = new Set(unlockedItems(from, before.achievements));
  return {
    state,
    events: {
      xp: state.xp - before.xp,
      treats: Math.max(0, state.treats - before.treats),
      levelUps: Array.from({ length: to - from }, (_, i) => from + i + 1),
      unlocked: unlockedItems(to, state.achievements).filter((id) => !had.has(id)),
      achievements: reached,
    },
  };
}

export type PebbleView = LevelInfo & {
  xp: number;
  treats: number;
  bestCatch: number;
  streak: number;
  bestStreak: number;
  playXpLeft: number;
  outfit: Outfit;
  unlocked: ItemId[];
  tricks: Partial<Record<TrickId, number>>;
  achievements: Record<string, string>;
};

/** What Pebble Mode shows. The outfit falls back to the default ball and backdrop. */
export function toView(s: PebbleState, today: string): PebbleView {
  const info = levelOf(s.xp);
  return {
    ...info,
    xp: s.xp,
    treats: s.treats,
    bestCatch: s.bestCatch,
    streak: currentStreak(s.streak, today, s.restDays),
    bestStreak: s.streak.best,
    playXpLeft: playXpLeft(s.playXp, today),
    outfit: { ...DEFAULT_OUTFIT, ...cleanOutfit(s.outfit, info.level, s.achievements) },
    unlocked: unlockedItems(info.level, s.achievements),
    tricks: s.tricks,
    achievements: s.achievements,
  };
}
