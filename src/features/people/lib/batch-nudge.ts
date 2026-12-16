/**
 * Pure helpers for the batch nudge on Waiting on: whose due follow-ups can go into one message,
 * and the (small) prompt for it. No React, no server imports: unit-tested in batch-nudge.test.ts.
 */
import { NUDGE_SYSTEM } from "@/features/tasks/lib/ai";

/** At most this many items go into one message (and one request). */
export const BATCH_NUDGE_MAX = 8;

export type BatchCandidate<T> = { person: { id: string; name: string }; tasks: T[] };

/**
 * People with two or more due follow-ups, most items first (then by name), each with their due
 * tasks in board order.
 */
export function batchCandidates<T extends { id: string; people: { id: string; name: string }[] }>(
  due: T[],
  duePeople: Record<string, string[]>,
): BatchCandidate<T>[] {
  const byPerson = new Map<string, BatchCandidate<T>>();
  for (const task of due) {
    for (const personId of duePeople[task.id] ?? []) {
      const link = task.people.find((p) => p.id === personId);
      if (!link) continue;
      const entry = byPerson.get(personId) ?? { person: { id: link.id, name: link.name }, tasks: [] };
      entry.tasks.push(task);
      byPerson.set(personId, entry);
    }
  }
  return [...byPerson.values()]
    .filter((c) => c.tasks.length >= 2)
    .sort((a, b) => b.tasks.length - a.tasks.length || a.person.name.localeCompare(b.person.name));
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

export const BATCH_NUDGE_SYSTEM = `${NUDGE_SYSTEM}
Several things are open with the same person: ask about all of them in one message, as a short list
if that reads better, without sounding like a checklist of complaints.`;

/** Titles only (clipped), the person's name, how long the oldest has waited and who signs. */
export function batchNudgePrompt(input: { person: string; titles: string[]; oldestDays: number | null; sender: string }) {
  const items = input.titles
    .slice(0, BATCH_NUDGE_MAX)
    .map((t) => `- ${clip(t.replace(/\s+/g, " ").trim(), 200)}`)
    .join("\n");
  return `Waiting on: ${clip(input.person, 80)}
For:
${items}
Oldest waiting for: ${input.oldestDays === null ? "a while" : `${input.oldestDays} day(s)`}
Sender: ${input.sender}`;
}
