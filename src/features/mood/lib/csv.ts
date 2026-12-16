/**
 * The check-in download as CSV. Pure (tested in csv.test.ts).
 *
 * A note is the user's own text, but a spreadsheet would run a cell starting with `=`, `+`, `-`, `@`
 * (or a tab / carriage return before one) as a formula, so such cells get a leading `'` (OWASP's
 * advice against CSV injection). Cells with quotes, commas or line breaks are quoted.
 */
import { MOOD_KEYS, type MoodLevel } from "./mood";

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export type MoodCsvRow = { date: string; mood: MoodLevel; tags: readonly string[]; note: string | null };

/** date,mood,level,tags,note: one row per check-in. */
export function moodsToCsv(rows: readonly MoodCsvRow[]): string {
  const lines = rows.map((r) =>
    [r.date, String(r.mood), MOOD_KEYS[r.mood], r.tags.join(" "), r.note ?? ""].map(csvCell).join(","),
  );
  return ["date,mood,level,tags,note", ...lines].join("\n");
}
