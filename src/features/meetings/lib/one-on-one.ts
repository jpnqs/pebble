/**
 * Pure grouping for a meeting's 1:1 panel: per attendee, what you're waiting on from them and their
 * 1:1 agenda (open tasks related to them), the same split the person page shows.
 * No React, no server imports: unit-tested in one-on-one.test.ts.
 */
type Linked = {
  id: string;
  status: string;
  meetingId: string | null;
  people: { id: string; role: "related" | "waiting_on" }[];
};

export type OneOnOne<T> = { person: { id: string; name: string }; waiting: T[]; agenda: T[] };

/** Whether a task belongs to a person's list in this meeting's panel (its own action items stay out). */
export function inOneOnOne(
  task: Linked,
  personId: string,
  role: "related" | "waiting_on",
  meetingId: string,
) {
  return (
    task.status === "open" &&
    task.meetingId !== meetingId &&
    task.people.some((p) => p.id === personId && p.role === role)
  );
}

/** One entry per attendee who has something waiting or on their agenda, in attendee order. */
export function groupOneOnOnes<T extends Linked>(
  attendees: { id: string; name: string }[],
  tasks: T[],
  meetingId: string,
): OneOnOne<T>[] {
  return attendees
    .map((person) => ({
      person,
      waiting: tasks.filter((t) => inOneOnOne(t, person.id, "waiting_on", meetingId)),
      agenda: tasks.filter((t) => inOneOnOne(t, person.id, "related", meetingId)),
    }))
    .filter((g) => g.waiting.length > 0 || g.agenda.length > 0);
}
