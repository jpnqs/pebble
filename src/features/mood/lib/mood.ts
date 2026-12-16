/**
 * Mood check-in rules ("How are you today?"). Pure and tested; the UI, server actions and later the
 * recaps all read moods through these helpers. See PLAN.md "Mood check-in & recaps".
 */
import { addDaysISO, type ISODate } from "@/lib/dates";

/** 1 rough · 2 low · 3 okay · 4 good · 5 great. */
export const MOOD_LEVELS = [1, 2, 3, 4, 5] as const;
export type MoodLevel = (typeof MOOD_LEVELS)[number];

export const MOOD_KEYS: Record<MoodLevel, "rough" | "low" | "okay" | "good" | "great"> = {
  1: "rough",
  2: "low",
  3: "okay",
  4: "good",
  5: "great",
};

export const isMoodLevel = (n: unknown): n is MoodLevel => typeof n === "number" && MOOD_LEVELS.includes(n as MoodLevel);

/** Recaps group five faces into three bands; "good" only counts good and great days. */
export type MoodBand = "rough" | "okay" | "good";
export function moodBand(level: MoodLevel): MoodBand {
  return level <= 2 ? "rough" : level === 3 ? "okay" : "good";
}

/** How Pebble answers a check-in: a hug for rough/low, a happy squish for good/great, a nod for okay. */
export type MoodReaction = "comfort" | "nod" | "cheer";
export function reactionFor(level: MoodLevel): MoodReaction {
  const band = moodBand(level);
  return band === "rough" ? "comfort" : band === "good" ? "cheer" : "nod";
}

/**
 * After a rough or low check-in Pebble quietly offers a breathing minute, at most once a day (per
 * device: `offeredOn` is the day it last showed). Never after okay, good or great.
 */
export function offerBreathe(level: MoodLevel, today: ISODate, offeredOn: ISODate | null): boolean {
  return moodBand(level) === "rough" && offeredOn !== today;
}

/** Optional tags after the tap. Sport isn't tracked separately: "moved" is just a tag. */
export const MOOD_TAGS = ["sleptWell", "moved", "outdoors", "social", "stressed", "tired", "sick"] as const;
export type MoodTag = (typeof MOOD_TAGS)[number];

export const isMoodTag = (s: unknown): s is MoodTag => typeof s === "string" && MOOD_TAGS.includes(s as MoodTag);

/** Known tags, in display order, without duplicates. */
export function cleanTags(tags: readonly unknown[] | null | undefined): MoodTag[] {
  const set = new Set((tags ?? []).filter(isMoodTag));
  return MOOD_TAGS.filter((t) => set.has(t));
}

export const MOOD_NOTE_MAX = 280;

// ── Settings ─────────────────────────────────────────────────────────────────

export type WellbeingSettings = {
  /** Show the check-in card on Today and the mood faces in the evening wrap-up. */
  checkIn: boolean;
  /** "Not today" on the card, for this day only. */
  dismissedOn: ISODate | null;
  /** When the care line was last shown, so it appears at most once in CARE_WINDOW_DAYS. */
  careShownOn: ISODate | null;
};

export const DEFAULT_WELLBEING: WellbeingSettings = { checkIn: true, dismissedOn: null, careShownOn: null };

const isISODate = (v: unknown): v is ISODate => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Reads `user_settings.wellbeing` (jsonb) safely, filling in defaults. */
export function normalizeWellbeing(raw: unknown): WellbeingSettings {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    checkIn: typeof r.checkIn === "boolean" ? r.checkIn : DEFAULT_WELLBEING.checkIn,
    dismissedOn: isISODate(r.dismissedOn) ? r.dismissedOn : null,
    careShownOn: isISODate(r.careShownOn) ? r.careShownOn : null,
  };
}

// ── Today card ───────────────────────────────────────────────────────────────

/** Whether Today shows the check-in card: on, not answered or dismissed today, after the morning time. */
export function showCheckInCard(s: {
  settings: WellbeingSettings;
  today: ISODate;
  /** "HH:MM" in the user's timezone. */
  now: string;
  morningTime: string;
  answeredToday: boolean;
}): boolean {
  if (!s.settings.checkIn || s.answeredToday || s.settings.dismissedOn === s.today) return false;
  return s.now >= s.morningTime.slice(0, 5);
}

// ── Care line ────────────────────────────────────────────────────────────────

export const CARE_WINDOW_DAYS = 14;
/** At least this many check-ins in the window before Pebble says anything. */
export const CARE_MIN_CHECKINS = 5;
/** Share of rough/low check-ins in the window that counts as "most". */
export const CARE_SHARE = 0.6;

/**
 * Whether to show the gentle care line: most check-ins of the last two weeks were rough or low,
 * and it hasn't been shown in that time. Days without a check-in don't count either way.
 */
export function needsCare(s: {
  recent: readonly { date: ISODate; mood: number | null }[];
  today: ISODate;
  careShownOn: ISODate | null;
}): boolean {
  const from = addDaysISO(s.today, -(CARE_WINDOW_DAYS - 1));
  if (s.careShownOn && s.careShownOn >= from) return false;
  const logged = s.recent.filter((d) => d.date >= from && d.date <= s.today && isMoodLevel(d.mood));
  if (logged.length < CARE_MIN_CHECKINS) return false;
  const rough = logged.filter((d) => moodBand(d.mood as MoodLevel) === "rough").length;
  return rough / logged.length >= CARE_SHARE;
}
