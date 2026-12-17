import { describe, expect, it } from "vitest";
import { newAchievements } from "./achievements";
import { recognize, type Point } from "./gestures";
import { cleanOutfit, unlockedItems } from "./items";
import { levelOf, MAX_LEVEL, xpAt } from "./levels";
import { NEW_PEBBLE, feed, practice, recordRally, rewardProject, rewardTask, settle, toView, wear } from "./progress";
import { grantPlayXp, REWARD } from "./rewards";
import { NO_STREAK, advanceStreak, currentStreak } from "./streak";
import { trickFor, trickLevel } from "./tricks";

describe("levels", () => {
  it("starts at level 1 and needs a bit more each level", () => {
    expect(levelOf(0)).toEqual({ level: 1, into: 0, need: 100, max: false });
    expect(levelOf(99).level).toBe(1);
    expect(levelOf(100)).toEqual({ level: 2, into: 0, need: 125, max: false });
    expect(levelOf(xpAt(5) + 3)).toMatchObject({ level: 5, into: 3 });
  });
  it("stops at the top level", () => {
    expect(levelOf(10_000_000)).toMatchObject({ level: MAX_LEVEL, need: 0, max: true });
  });
});

describe("rewards", () => {
  it("caps play XP per day", () => {
    const a = grantPlayXp({ day: null, xp: 0 }, "2026-12-12", 30);
    expect(a.granted).toBe(30);
    const b = grantPlayXp(a.next, "2026-12-12", 30);
    expect(b.granted).toBe(REWARD.playCapPerDay - 30);
    expect(grantPlayXp(b.next, "2026-12-13", 5).granted).toBe(5);
  });
  it("pays more for focus tasks and gives a treat per task", () => {
    const s1 = rewardTask(NEW_PEBBLE, { focusDate: null, doneDay: "2026-12-12", hour: 14 });
    const s2 = rewardTask(s1, { focusDate: "2026-12-12", doneDay: "2026-12-12", hour: 7 });
    expect(s2.xp).toBe(REWARD.task + REWARD.focusTask);
    expect(s2.treats).toBe(REWARD.welcomeTreats + 2);
    expect(s2.stats).toMatchObject({ tasks: 2, earlyBird: true, busiestDay: 2 });
    expect(rewardProject(s2, "2026-12-12").xp).toBe(s2.xp + REWARD.project);
  });
});

describe("streak", () => {
  it("counts days in a row and forgives one missed day a week", () => {
    let s = advanceStreak(NO_STREAK, "2026-12-01");
    s = advanceStreak(s, "2026-12-02");
    s = advanceStreak(s, "2026-12-02");
    expect(s.count).toBe(2);
    s = advanceStreak(s, "2026-12-04"); // missed the 3rd: forgiven
    expect(s.count).toBe(3);
    s = advanceStreak(s, "2026-12-06"); // missed the 5th: second miss in a week
    expect(s.count).toBe(1);
    expect(s.best).toBe(3);
  });
  it("shows a streak as alive until it's really broken", () => {
    const s = advanceStreak(advanceStreak(NO_STREAK, "2026-12-01"), "2026-12-02");
    expect(currentStreak(s, "2026-12-03")).toBe(2);
    expect(currentStreak(s, "2026-12-04")).toBe(2);
    expect(currentStreak(s, "2026-12-05")).toBe(0);
  });
  it("pauses on rough days instead of breaking", () => {
    const rest = new Set(["2026-12-03", "2026-12-04"]);
    let s = advanceStreak(advanceStreak(NO_STREAK, "2026-12-01"), "2026-12-02");
    // Two rough days in a row: still alive, and they don't count either.
    expect(currentStreak(s, "2026-12-05", rest)).toBe(2);
    s = advanceStreak(s, "2026-12-05", rest);
    expect(s).toMatchObject({ count: 3, forgiven: null });
    // A plain missed day after a pause is still forgiven once a week.
    s = advanceStreak(s, "2026-12-07", rest);
    expect(s).toMatchObject({ count: 4, forgiven: "2026-12-06" });
    // Without the rough days, the same week would have started over.
    const plain = advanceStreak(advanceStreak(advanceStreak(NO_STREAK, "2026-12-01"), "2026-12-02"), "2026-12-05");
    expect(plain.count).toBe(1);
  });
  it("still ends after a rough day plus two missed ones", () => {
    const s = advanceStreak(NO_STREAK, "2026-12-01");
    expect(currentStreak(s, "2026-12-04", ["2026-12-02"])).toBe(1);
    expect(currentStreak(s, "2026-12-05", ["2026-12-02"])).toBe(0);
    expect(advanceStreak(s, "2026-12-05", ["2026-12-02"]).count).toBe(1);
  });
  it("keeps rough days out of the saved progress and the view", () => {
    const s = { ...NEW_PEBBLE, restDays: ["2026-12-03"] };
    const next = rewardTask(s, { focusDate: null, doneDay: "2026-12-04", hour: 10 });
    expect(Object.keys(toView(next, "2026-12-04"))).not.toContain("restDays");
  });
});

describe("play", () => {
  const today = "2026-12-12";
  it("records rallies, feeding and practice", () => {
    let s = recordRally(NEW_PEBBLE, 12, today);
    expect(s).toMatchObject({ xp: 12, bestCatch: 12 });
    s = recordRally(s, 3, today);
    expect(s.bestCatch).toBe(12);
    s = feed(s, today)!;
    expect(s).toMatchObject({ treats: REWARD.welcomeTreats - 1, xp: 15 + REWARD.treat });
    expect(practice(s, "spin", today)!.tricks.spin).toBe(1);
    expect(practice(s, "bow", today)).toBeNull();
  });
  it("can't feed without treats", () => {
    expect(feed({ ...NEW_PEBBLE, treats: 0 }, today)).toBeNull();
  });
  it("only wears unlocked items in their slot", () => {
    expect(wear(NEW_PEBBLE, "hat", "partyHat")).toBeNull();
    const lvl2 = { ...NEW_PEBBLE, xp: xpAt(2) };
    expect(wear(lvl2, "hat", "partyHat")!.outfit.hat).toBe("partyHat");
    expect(wear(lvl2, "face", "partyHat")).toBeNull();
    expect(wear(wear(lvl2, "hat", "partyHat")!, "hat", null)!.outfit.hat).toBeUndefined();
  });
});

describe("settle", () => {
  it("reports level-ups, unlocks and achievements", () => {
    const before = NEW_PEBBLE;
    const after = recordRally({ ...before, xp: xpAt(5) - 10 }, 12, "2026-12-12");
    const { state, events } = settle(before, after, "2026-12-12");
    expect(events.levelUps).toEqual([2, 3, 4, 5]);
    expect(events.unlocked).toEqual(expect.arrayContaining(["partyHat", "beanie", "meadow"]));
    expect(events.achievements).toEqual(expect.arrayContaining(["firstCatch", "catch10", "level5"]));
    expect(state.achievements.catch10).toBe("2026-12-12");
    expect(settle(state, state, "2026-12-12").events.achievements).toEqual([]);
  });
  it("unlocks the star ball with a 25 catch rally", () => {
    const { state } = settle(NEW_PEBBLE, recordRally(NEW_PEBBLE, 25, "2026-12-12"), "2026-12-12");
    expect(toView(state, "2026-12-12").unlocked).toContain("starBall");
  });
});

describe("items", () => {
  it("unlocks by level and achievement, and cleans outfits", () => {
    expect(unlockedItems(1, {})).toEqual(["tennis", "soft"]);
    expect(unlockedItems(10, {})).not.toContain("leafCrown");
    expect(unlockedItems(18, {})).toEqual(expect.arrayContaining(["leafCrown", "headphones", "snowflakePendant", "heroMask"]));
    expect(cleanOutfit({ hat: "crown", face: "nope", neck: "bowTie" }, 4, {})).toEqual({ neck: "bowTie" });
    expect(toView(NEW_PEBBLE, "2026-12-12").outfit).toEqual({ ball: "tennis", backdrop: "soft" });
  });
});

describe("tricks", () => {
  it("levels up with practice and unlocks with Pebble's level", () => {
    expect([0, 1, 9, 10, 29, 30].map(trickLevel)).toEqual([0, 1, 1, 2, 2, 3]);
    expect(trickFor("circle", 1)).toBe("spin");
    expect(trickFor("up", 2)).toBeNull();
    expect(trickFor("up", 3)).toBe("jump");
  });
  it("needs achievements to be reached", () => {
    expect(newAchievements({}, { level: 1, bestCatch: 0, catches: 0, treatsFed: 0, fullOutfit: false, maxTrickLevel: 3, tricksKnown: 4, earlyBird: false, busiestDay: 0, projects: 0, bestStreak: 0 })).toEqual(["showOff", "allTricks"]);
  });
});

describe("gestures", () => {
  const circle: Point[] = Array.from({ length: 30 }, (_, i) => ({ x: 100 + Math.cos((i / 29) * Math.PI * 2) * 60, y: 100 + Math.sin((i / 29) * Math.PI * 2) * 60 }));
  const line = (dx: number, dy: number): Point[] => Array.from({ length: 12 }, (_, i) => ({ x: 100 + (dx * i) / 11, y: 300 + (dy * i) / 11 }));
  const wiggle: Point[] = Array.from({ length: 40 }, (_, i) => ({ x: 100 + Math.sin(i / 2.5) * 70, y: 200 + i * 0.5 }));
  it("recognises circles, swipes and wiggles", () => {
    expect(recognize(circle)).toBe("circle");
    expect(recognize(line(5, -150))).toBe("up");
    expect(recognize(line(-8, 140))).toBe("down");
    expect(recognize(wiggle)).toBe("wiggle");
  });
  it("ignores taps and vague strokes", () => {
    expect(recognize(line(4, 4))).toBeNull();
    expect(recognize(line(150, 100))).toBeNull();
  });
});
