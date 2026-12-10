/** Pure grouping of meetings for the list view. Unit-tested in group.test.ts. */
import { weekStartOf, type ISODate } from "@/lib/dates";

export type MeetingGroup<T> =
  | { kind: "today"; items: T[] }
  | { kind: "upcoming"; items: T[] }
  | { kind: "week"; weekStart: ISODate; items: T[] };

/**
 * Today first, then upcoming (soonest first), then past meetings grouped by week (newest first).
 * Empty groups are left out.
 */
export function groupMeetings<T extends { date: ISODate }>(
  meetings: T[],
  today: ISODate,
  weekStartsOn: number,
): MeetingGroup<T>[] {
  const todays = meetings.filter((m) => m.date === today);
  const upcoming = meetings.filter((m) => m.date > today).sort((a, b) => a.date.localeCompare(b.date));
  const past = meetings.filter((m) => m.date < today).sort((a, b) => b.date.localeCompare(a.date));

  const groups: MeetingGroup<T>[] = [];
  if (todays.length) groups.push({ kind: "today", items: todays });
  if (upcoming.length) groups.push({ kind: "upcoming", items: upcoming });
  for (const m of past) {
    const weekStart = weekStartOf(m.date, weekStartsOn);
    const last = groups.at(-1);
    if (last?.kind === "week" && last.weekStart === weekStart) last.items.push(m);
    else groups.push({ kind: "week", weekStart, items: [m] });
  }
  return groups;
}

/** "AB" for "Anna Berg", "A" for "anna". */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]![0]!;
  const last = parts.length > 1 ? parts.at(-1)![0]! : "";
  return (first + last).toUpperCase();
}

/**
 * Picks the person a `@mention` means: exact name, else the only person whose first name
 * (or name prefix) matches; attendees win ties. Returns null when unknown or ambiguous.
 */
export function matchPerson<P extends { id: string; name: string }>(
  mention: string,
  people: P[],
  attendeeIds: ReadonlySet<string> = new Set(),
): P | null {
  const q = mention.toLowerCase().replace(/[._]/g, " ").trim();
  const exact = people.filter((p) => p.name.toLowerCase() === q);
  if (exact.length) return pick(exact, attendeeIds);
  const firstName = people.filter((p) => p.name.toLowerCase().split(/\s+/)[0] === q);
  if (firstName.length) return pick(firstName, attendeeIds);
  const prefix = people.filter((p) => p.name.toLowerCase().startsWith(q));
  return prefix.length ? pick(prefix, attendeeIds) : null;
}

function pick<P extends { id: string }>(candidates: P[], attendeeIds: ReadonlySet<string>): P | null {
  if (candidates.length === 1) return candidates[0]!;
  const attending = candidates.filter((p) => attendeeIds.has(p.id));
  return attending.length === 1 ? attending[0]! : null;
}
