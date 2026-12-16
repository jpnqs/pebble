/**
 * "How it felt": the mood maths of the recaps (PLAN.md "Recaps"). Pure (tested in felt.test.ts).
 *
 * Each day gets a band from its check-in (good 4–5, okay 3, rough 1–2); a day without one falls back
 * to the evening wrap-up's energy (same 1–5 scale), else it's "not logged", never a bad day. Shares
 * are counted over logged days only, and the headline needs enough of them to mean something.
 * First used by the weekly review's wins step (the start of the week recap).
 */
import { isMoodLevel, moodBand, type MoodBand } from "@/features/mood/lib/mood";
import type { ISODate } from "@/lib/dates";

export type FeltDay = { date: ISODate; band: MoodBand | null; from: "mood" | "energy" | null };

export type DayLog = { date: ISODate; mood: number | null; energy: number | null };

/** Fewest logged days before a recap states a share ("5 of 7 days felt good"). */
export const MIN_LOGGED = { week: 3, month: 8, year: 30 } as const;
export type RecapPeriod = keyof typeof MIN_LOGGED;

/** One entry per day of `days` (in order): mood first, energy as the fallback. */
export function feltDays(days: readonly ISODate[], logs: readonly DayLog[]): FeltDay[] {
  const byDate = new Map(logs.map((l) => [l.date, l]));
  return days.map((date) => {
    const log = byDate.get(date);
    if (isMoodLevel(log?.mood)) return { date, band: moodBand(log.mood), from: "mood" };
    if (isMoodLevel(log?.energy)) return { date, band: moodBand(log.energy), from: "energy" };
    return { date, band: null, from: null };
  });
}

export type FeltSummary = {
  logged: number;
  good: number;
  okay: number;
  rough: number;
  /** The rough days, in order (for "Tue and Wed were tougher"). */
  roughDays: ISODate[];
  /** Enough logged days for the headline; otherwise the recap shows the dots alone. */
  headline: boolean;
};

export function feltSummary(days: readonly FeltDay[], period: RecapPeriod = "week"): FeltSummary {
  const logged = days.filter((d) => d.band !== null);
  const count = (band: MoodBand) => logged.filter((d) => d.band === band).length;
  return {
    logged: logged.length,
    good: count("good"),
    okay: count("okay"),
    rough: count("rough"),
    roughDays: logged.filter((d) => d.band === "rough").map((d) => d.date),
    headline: logged.length >= MIN_LOGGED[period],
  };
}
