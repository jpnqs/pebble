/** Day and header labels of the timeline, shared by the chart and its exports. Pure (locale in, text out). */
import type { Detail, ISODate } from "./timeline";
import { quarterOf } from "./timeline";

const formatters = new Map<string, Intl.DateTimeFormat>();

/** A day ("YYYY-MM-DD") in the locale's format; days have no timezone, so they format as UTC. */
export function formatDay(locale: string, day: ISODate, opts: Intl.DateTimeFormatOptions): string {
  const key = `${locale}|${JSON.stringify(opts)}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" });
    formatters.set(key, f);
  }
  return f.format(new Date(`${day}T12:00:00Z`));
}

/** "Q3", from the messages ("Q{n}"). */
export type QuarterLabel = (n: number) => string;

/** The text of a header cell; `wide` when there is room for the long form. */
export function headerLabel(locale: string, quarter: QuarterLabel, detail: Detail, row: "top" | "bottom", day: ISODate, wide: boolean): string {
  if (row === "top") {
    if (detail === "days" || detail === "weeks") return formatDay(locale, day, wide ? { month: "long", year: "numeric" } : { month: "short" });
    if (detail === "quarters") return wide ? `${quarter(quarterOf(day))} ${day.slice(0, 4)}` : quarter(quarterOf(day));
    return day.slice(0, 4);
  }
  if (detail === "days") return formatDay(locale, day, wide ? { weekday: "short", day: "numeric" } : { day: "numeric" });
  if (detail === "weeks") return formatDay(locale, day, { day: "numeric", month: "short" });
  if (detail === "years") return quarter(quarterOf(day));
  return formatDay(locale, day, { month: "short" });
}
