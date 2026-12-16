/**
 * Pure "waiting on" logic: which links are due, how the Waiting view is grouped, optimistic link patches.
 * No React, no server imports: unit-tested in waiting.test.ts.
 */
import { differenceInCalendarDays, parseISO } from "date-fns";
import { addDaysISO, type ISODate } from "@/lib/dates";
import type { TaskView } from "@/server/tasks/queries";

export type PersonLink = TaskView["people"][number];

/** Quick follow-up choices, in days from today. */
export const FOLLOW_UP_CHOICES = [1, 3, 7, 14] as const;
/** Default follow-up when something becomes "waiting on" or is followed up. */
export const DEFAULT_FOLLOW_UP_DAYS = 3;

export function waitingLinks(task: Pick<TaskView, "people">): PersonLink[] {
  return task.people.filter((p) => p.role === "waiting_on");
}

/** A follow-up is due on its day and stays due until it is bumped or resolved. */
export function isFollowUpDue(link: Pick<PersonLink, "followUpDate">, today: ISODate) {
  return link.followUpDate !== null && link.followUpDate <= today;
}

/** Whole days from `since` to `today` (never negative). */
export function daysWaiting(since: ISODate, today: ISODate) {
  return Math.max(0, differenceInCalendarDays(parseISO(today), parseISO(since)));
}

/**
 * When the task started waiting: the earliest `linkedAt` of its "waiting on" links (only `personId`'s
 * when given). Falls back to the task's creation for links without a time (made optimistically).
 */
export function waitingStartedAt(
  task: Pick<TaskView, "people" | "createdAt">,
  personId?: string,
): Date {
  const times = waitingLinks(task)
    .filter((l) => !personId || l.id === personId)
    .map((l) => (l.linkedAt ? new Date(l.linkedAt).getTime() : NaN))
    .filter((ms) => !Number.isNaN(ms));
  return times.length ? new Date(Math.min(...times)) : new Date(task.createdAt);
}

/** The follow-up date after "Followed up" with a quick choice. */
export function bumpFollowUp(today: ISODate, days: number = DEFAULT_FOLLOW_UP_DAYS): ISODate {
  return addDaysISO(today, days);
}

// ── Optimistic link patches ──────────────────────────────────────────────────

/** A pending change to one task ↔ person link. */
export type LinkPatch =
  | { taskId: string; personId: string; kind: "followUp"; followUpDate: ISODate | null }
  | { taskId: string; personId: string; kind: "remove" };

export function applyLinkPatches<T extends Pick<TaskView, "id" | "people">>(tasks: T[], patches: LinkPatch[]): T[] {
  if (patches.length === 0) return tasks;
  return tasks.map((task) => {
    const mine = patches.filter((p) => p.taskId === task.id);
    if (mine.length === 0) return task;
    let people = task.people;
    for (const patch of mine) {
      people =
        patch.kind === "remove"
          ? people.filter((p) => p.id !== patch.personId)
          : people.map((p) => (p.id === patch.personId ? { ...p, followUpDate: patch.followUpDate } : p));
    }
    return { ...task, people };
  });
}

// ── Grouping ─────────────────────────────────────────────────────────────────

export type PersonMeta = { id: string; name: string; team: string | null; isTeam: boolean };

export type WaitingGroup = { person: PersonMeta; tasks: TaskView[] };

export type WaitingBoard = {
  /** Tasks with at least one follow-up due today or earlier, earliest first. */
  due: TaskView[];
  /** Per task in `due`: the people whose follow-up is due. */
  duePeople: Record<string, string[]>;
  /** Everything else, grouped by person (alphabetical), each group by follow-up date (none last). */
  groups: WaitingGroup[];
};

function earliestDue(task: TaskView, today: ISODate) {
  return (
    waitingLinks(task)
      .filter((l) => isFollowUpDue(l, today))
      .map((l) => l.followUpDate!)
      .sort()[0] ?? ""
  );
}

function compareFollowUp(a: string | null, b: string | null) {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

/**
 * Builds the Waiting view: due follow-ups first (one entry per task), then one group per person.
 * A link that is due shows only in the due section, so nothing appears twice for the same person.
 */
export function buildWaitingBoard(
  tasks: TaskView[],
  today: ISODate,
  meta: Record<string, PersonMeta> = {},
): WaitingBoard {
  const open = tasks.filter((t) => t.status === "open");
  const duePeople: Record<string, string[]> = {};
  const groups = new Map<string, { person: PersonMeta; items: { task: TaskView; followUp: string | null }[] }>();

  for (const task of open) {
    for (const link of waitingLinks(task)) {
      if (isFollowUpDue(link, today)) {
        (duePeople[task.id] ??= []).push(link.id);
        continue;
      }
      const person = meta[link.id] ?? { id: link.id, name: link.name, team: null, isTeam: false };
      const group = groups.get(link.id) ?? { person, items: [] };
      group.items.push({ task, followUp: link.followUpDate });
      groups.set(link.id, group);
    }
  }

  const due = open
    .filter((t) => duePeople[t.id])
    .sort((a, b) => earliestDue(a, today).localeCompare(earliestDue(b, today)));

  return {
    due,
    duePeople,
    groups: [...groups.values()]
      .sort((a, b) => a.person.name.localeCompare(b.person.name, undefined, { sensitivity: "base" }))
      .map((g) => ({
        person: g.person,
        tasks: [...g.items].sort((a, b) => compareFollowUp(a.followUp, b.followUp)).map((i) => i.task),
      })),
  };
}

/** Count of open tasks with a follow-up due (for badges and palette labels). */
export function countDue(tasks: TaskView[], today: ISODate) {
  return tasks.filter((t) => t.status === "open" && waitingLinks(t).some((l) => isFollowUpDue(l, today))).length;
}
