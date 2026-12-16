/**
 * A focus session as plain data: one task, an optional timer, pauses. Pure (tested); the focus
 * screen keeps the session on the device and saves it through `actions.ts` when it ends.
 */

/** Timer choices in minutes; null = open-ended. */
export const FOCUS_LENGTHS = [25, 50, null] as const;
export type FocusLength = (typeof FOCUS_LENGTHS)[number];

/** "Keep going" adds this much to a finished timer. */
export const EXTEND_MIN = 10;
/** Shorter sessions aren't saved (opened by mistake, changed one's mind). */
export const MIN_SAVED_MIN = 1;
/** Longest session saved (a forgotten open-ended one still saves, as a day). */
export const MAX_SAVED_MIN = 24 * 60;

export type FocusSession = {
  taskId: string;
  title: string;
  /** Epoch ms. */
  startedAt: number;
  plannedMin: number | null;
  /** Epoch ms the current pause began, or null while running. */
  pausedAt: number | null;
  /** Total ms spent in earlier pauses. */
  pausedMs: number;
  /**
   * The timer length (`plannedMin`) "Time's up" was already celebrated for, so a reload or a second
   * tab doesn't cheer and notify again. "Keep going" changes `plannedMin`, which re-arms it.
   */
  cheeredMin?: number | null;
};

export function startSession(task: { id: string; title: string }, plannedMin: FocusLength, now: number): FocusSession {
  return { taskId: task.id, title: task.title, startedAt: now, plannedMin, pausedAt: null, pausedMs: 0, cheeredMin: null };
}

/** Focused time so far (pauses not counted). */
export function elapsedMs(s: FocusSession, now: number) {
  const pausedNow = s.pausedAt === null ? 0 : now - s.pausedAt;
  return Math.max(0, now - s.startedAt - s.pausedMs - pausedNow);
}

/** Time left on the timer (never negative); null when open-ended. */
export function remainingMs(s: FocusSession, now: number): number | null {
  if (s.plannedMin === null) return null;
  return Math.max(0, s.plannedMin * 60_000 - elapsedMs(s, now));
}

export const isOver = (s: FocusSession, now: number) => remainingMs(s, now) === 0;

/** The timer ran out and nobody has cheered for it yet (on any reload or tab of this device). */
export const needsCheer = (s: FocusSession, now: number) => isOver(s, now) && s.cheeredMin !== s.plannedMin;

/** Remembers that this timer's "Time's up" was celebrated. */
export const markCheered = (s: FocusSession): FocusSession => ({ ...s, cheeredMin: s.plannedMin });

export function pause(s: FocusSession, now: number): FocusSession {
  return s.pausedAt === null ? { ...s, pausedAt: now } : s;
}

export function resume(s: FocusSession, now: number): FocusSession {
  return s.pausedAt === null ? s : { ...s, pausedAt: null, pausedMs: s.pausedMs + (now - s.pausedAt) };
}

/**
 * A timer that ran out stops counting at the moment it ran out: time spent away after "Time's up"
 * (another tab, a closed laptop) isn't focus. Pauses the session at that moment; idempotent.
 */
export function settle(s: FocusSession, now: number): FocusSession {
  if (s.plannedMin === null || s.pausedAt !== null) return s;
  const overBy = elapsedMs(s, now) - s.plannedMin * 60_000;
  return overBy > 0 ? { ...s, pausedAt: now - overBy } : s;
}

/** "Keep going": a few more minutes on top of what's been focused so far. */
export function extend(s: FocusSession, now: number, min = EXTEND_MIN): FocusSession {
  const focused = Math.ceil(elapsedMs(s, now) / 60_000);
  return { ...resume(s, now), plannedMin: Math.max(s.plannedMin ?? 0, focused) + min };
}

/** Whole minutes to save, rounded to the nearest minute (a run-out timer counts up to its end). */
export const minutesOf = (s: FocusSession, now: number) =>
  Math.min(MAX_SAVED_MIN, Math.round(elapsedMs(settle(s, now), now) / 60_000));

/** "24:13", or "1:02:05" past an hour. */
export function formatClock(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** A session saved on the device, if it still looks like one. */
export function parseSession(raw: unknown): FocusSession | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (typeof s.taskId !== "string" || typeof s.title !== "string" || !num(s.startedAt) || !num(s.pausedMs)) return null;
  if (!(s.plannedMin === null || (num(s.plannedMin) && (s.plannedMin as number) > 0))) return null;
  if (!(s.pausedAt === null || num(s.pausedAt))) return null;
  return {
    taskId: s.taskId,
    title: s.title,
    startedAt: s.startedAt as number,
    plannedMin: s.plannedMin as number | null,
    pausedAt: s.pausedAt as number | null,
    pausedMs: s.pausedMs as number,
    cheeredMin: num(s.cheeredMin) ? (s.cheeredMin as number) : null,
  };
}

export type FocusCandidate = { id: string; title: string; focus: boolean; leftover: boolean };

/** What to suggest first: today's focus tasks, then the rest of today, then leftovers (list order kept). */
export function orderCandidates<T extends FocusCandidate>(list: T[]): T[] {
  const rank = (c: FocusCandidate) => (c.focus ? 0 : c.leftover ? 2 : 1);
  return list.map((c, i) => ({ c, i })).sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i).map((x) => x.c);
}
