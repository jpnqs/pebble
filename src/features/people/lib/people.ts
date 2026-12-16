/**
 * Pure helpers for people: initials, search, the task ↔ people link editing used by TaskPeopleField.
 * No React, no server imports: unit-tested in people.test.ts.
 */
import type { ISODate } from "@/lib/dates";
import { bumpFollowUp, DEFAULT_FOLLOW_UP_DAYS, type PersonLink } from "./waiting";

/** "Anna Schmidt" → "AS", "platform team" → "PT", "Bob" → "BO". */
export function initials(name: string) {
  const words = name.trim().split(/[\s\-_.]+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[words.length - 1]![0]!).toUpperCase();
}

function normalize(s: string) {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

/** Search by name or team: word-prefix matches first, then substring matches, each alphabetical. */
export function searchPeople<T extends { name: string; team?: string | null }>(list: T[], query: string): T[] {
  const q = normalize(query);
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  if (!q) return [...list].sort(byName);
  const scored: { item: T; score: number }[] = [];
  for (const item of list) {
    const name = normalize(item.name);
    const team = normalize(item.team ?? "");
    const words = `${name} ${team}`.split(/\s+/);
    let score = -1;
    if (name.startsWith(q)) score = 0;
    else if (words.some((w) => w.startsWith(q))) score = 1;
    else if (name.includes(q) || team.includes(q)) score = 2;
    if (score >= 0) scored.push({ item, score });
  }
  return scored.sort((a, b) => a.score - b.score || byName(a.item, b.item)).map((s) => s.item);
}

/** True when `name` already exists (case- and accent-insensitive). */
export function hasExactName(list: { name: string }[], name: string) {
  const n = normalize(name);
  return n !== "" && list.some((p) => normalize(p.name) === n);
}

// ── Editing a task's links ───────────────────────────────────────────────────

export function addLink(links: PersonLink[], person: { id: string; name: string }): PersonLink[] {
  if (links.some((l) => l.id === person.id)) return links;
  return [...links, { id: person.id, name: person.name, role: "related", followUpDate: null }];
}

export function removeLink(links: PersonLink[], personId: string): PersonLink[] {
  return links.filter((l) => l.id !== personId);
}

/**
 * Switch a link between "related" and "waiting on". Becoming "waiting on" gets a default follow-up
 * (today + 3 days); going back to "related" clears it.
 */
export function setRole(
  links: PersonLink[],
  personId: string,
  role: PersonLink["role"],
  today: ISODate,
): PersonLink[] {
  return links.map((l) => {
    if (l.id !== personId || l.role === role) return l;
    return role === "waiting_on"
      ? { ...l, role, followUpDate: l.followUpDate ?? bumpFollowUp(today, DEFAULT_FOLLOW_UP_DAYS) }
      : { ...l, role, followUpDate: null };
  });
}

export function setLinkFollowUp(links: PersonLink[], personId: string, date: ISODate | null): PersonLink[] {
  return links.map((l) => (l.id === personId ? { ...l, followUpDate: date } : l));
}

/** Links in the shape `setTaskPeople` expects. Temporary ids (people being created) are sent by name. */
export function toLinkInput(links: PersonLink[], isTemp: (id: string) => boolean) {
  return links.map((l) =>
    isTemp(l.id)
      ? { name: l.name, role: l.role, followUpDate: l.followUpDate }
      : { personId: l.id, role: l.role, followUpDate: l.followUpDate, linkedAt: l.linkedAt },
  );
}

/** Waiting-on chips first, then related, each alphabetical. */
export function sortLinks(links: PersonLink[]): PersonLink[] {
  return [...links].sort(
    (a, b) =>
      (a.role === b.role ? 0 : a.role === "waiting_on" ? -1 : 1) ||
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}
