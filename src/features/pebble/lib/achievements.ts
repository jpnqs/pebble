/** Achievements: checked against Pebble's stats after each change. Pure (tested). */

export type AchievementStats = {
  level: number;
  bestCatch: number;
  catches: number;
  treatsFed: number;
  /** Something worn in every slot (hat, face and neck). */
  fullOutfit: boolean;
  maxTrickLevel: number;
  tricksKnown: number;
  earlyBird: boolean;
  busiestDay: number;
  projects: number;
  bestStreak: number;
};

export const ACHIEVEMENTS = [
  { id: "firstCatch", done: (s: AchievementStats) => s.catches >= 1 },
  { id: "catch10", done: (s: AchievementStats) => s.bestCatch >= 10 },
  { id: "catch25", done: (s: AchievementStats) => s.bestCatch >= 25 },
  { id: "snackTime", done: (s: AchievementStats) => s.treatsFed >= 20 },
  { id: "fashionista", done: (s: AchievementStats) => s.fullOutfit },
  { id: "showOff", done: (s: AchievementStats) => s.maxTrickLevel >= 3 },
  { id: "allTricks", done: (s: AchievementStats) => s.tricksKnown >= 4 },
  { id: "earlyBird", done: (s: AchievementStats) => s.earlyBird },
  { id: "busyDay", done: (s: AchievementStats) => s.busiestDay >= 10 },
  { id: "projectDone", done: (s: AchievementStats) => s.projects >= 1 },
  { id: "week", done: (s: AchievementStats) => s.bestStreak >= 7 },
  { id: "month", done: (s: AchievementStats) => s.bestStreak >= 30 },
  { id: "level5", done: (s: AchievementStats) => s.level >= 5 },
  { id: "level10", done: (s: AchievementStats) => s.level >= 10 },
  { id: "level20", done: (s: AchievementStats) => s.level >= 20 },
] as const;

export type AchievementId = (typeof ACHIEVEMENTS)[number]["id"];

/** Achievements newly reached, given the ones already earned. */
export function newAchievements(earned: Record<string, unknown>, stats: AchievementStats): AchievementId[] {
  return ACHIEVEMENTS.filter((a) => !(a.id in earned) && a.done(stats)).map((a) => a.id);
}
