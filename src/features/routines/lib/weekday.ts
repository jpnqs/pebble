import { addDays, format, parseISO } from "date-fns";

/** A Sunday, so `SUNDAY + n days` is weekday n (0 = Sunday, date-fns convention). */
const SUNDAY = parseISO("2026-01-04");

/** Weekday name for 0–6 ("Friday", or "Fri" with pattern "EEE"). */
export const weekdayName = (day: number, pattern = "EEEE") => format(addDays(SUNDAY, day), pattern);
