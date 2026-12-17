/**
 * The meetings of one task. `tasks.meetingId` is the meeting it was made from (the origin); further
 * meetings are attached through `task_meetings`. Pure and tested in task-meetings.test.ts.
 */

export type TaskMeeting = { id: string; title: string; date: string; origin: boolean };

type MeetingRow = { id: string; title: string; date: string };

/**
 * Origin and attached meetings as one list: each meeting once (the origin wins when a task is both),
 * newest first, the origin first among meetings on the same day.
 */
export function mergeTaskMeetings(originId: string | null, rows: readonly MeetingRow[]): TaskMeeting[] {
  const seen = new Set<string>();
  const out: TaskMeeting[] = [];
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    out.push({ id: row.id, title: row.title, date: row.date, origin: row.id === originId });
  }
  return out.sort(
    (a, b) => b.date.localeCompare(a.date) || Number(b.origin) - Number(a.origin) || a.title.localeCompare(b.title),
  );
}

/** Picker choices: not yet shown on the task, newest first, narrowed by a title search. */
export function pickableMeetings<M extends MeetingRow>(all: readonly M[], shown: readonly { id: string }[], query: string): M[] {
  const taken = new Set(shown.map((m) => m.id));
  const q = query.trim().toLowerCase();
  return all
    .filter((m) => !taken.has(m.id) && (q === "" || m.title.toLowerCase().includes(q)))
    .sort((a, b) => b.date.localeCompare(a.date));
}
