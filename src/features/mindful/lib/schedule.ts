/**
 * Mindful moment reminders: settings, and when a nudge is due. Pure: unit-tested in schedule.test.ts.
 *
 * Each reminder counts from the last time you took (or skipped) that moment. Counting only runs inside
 * your work window, and time away (app closed, laptop asleep) counts as a break, so coming back never
 * greets you with an instant nudge. Nothing is ever "missed": a skipped or ignored nudge just starts over.
 */

export const MOMENT_KINDS = ["breathe", "stand", "walk"] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];

export type ReminderSetting = { on: boolean; everyMin: number };

export type MindfulSettings = {
  /** "HH:MM" in the user's timezone. */
  windowStart: string;
  windowEnd: string;
  /** 0 = Sunday … 6 = Saturday. */
  days: number[];
  reminders: Record<MomentKind, ReminderSetting>;
};

export const INTERVAL_OPTIONS = [20, 30, 45, 50, 60, 90, 120, 180, 240] as const;

export const DEFAULT_MINDFUL: MindfulSettings = {
  windowStart: "09:00",
  windowEnd: "17:00",
  days: [1, 2, 3, 4, 5],
  reminders: {
    breathe: { on: false, everyMin: 90 },
    stand: { on: false, everyMin: 50 },
    walk: { on: false, everyMin: 120 },
  },
};

/** When two nudges are due together, the bigger break wins (a walk includes standing up). */
const PRIORITY: MomentKind[] = ["walk", "stand", "breathe"];

/** Snooze length. */
export const SNOOZE_MIN = 10;
/** A gap between checks longer than this means you were away: it counts as a break. */
export const AWAY_MS = 10 * 60_000;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Saved settings (any shape, e.g. an old or empty jsonb value) → valid settings. */
export function normalizeMindful(raw: unknown): MindfulSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rem = (r.reminders && typeof r.reminders === "object" ? r.reminders : {}) as Record<string, unknown>;
  const days = Array.isArray(r.days)
    ? [...new Set(r.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    : DEFAULT_MINDFUL.days;
  const reminders = Object.fromEntries(
    MOMENT_KINDS.map((kind) => {
      const fallback = DEFAULT_MINDFUL.reminders[kind];
      const v = (rem[kind] && typeof rem[kind] === "object" ? rem[kind] : {}) as Record<string, unknown>;
      const everyMin =
        typeof v.everyMin === "number" && Number.isInteger(v.everyMin) && v.everyMin >= 10 && v.everyMin <= 480
          ? v.everyMin
          : fallback.everyMin;
      return [kind, { on: typeof v.on === "boolean" ? v.on : fallback.on, everyMin }];
    }),
  ) as Record<MomentKind, ReminderSetting>;
  return {
    windowStart: typeof r.windowStart === "string" && HHMM.test(r.windowStart) ? r.windowStart : DEFAULT_MINDFUL.windowStart,
    windowEnd: typeof r.windowEnd === "string" && HHMM.test(r.windowEnd) ? r.windowEnd : DEFAULT_MINDFUL.windowEnd,
    days,
    reminders,
  };
}

export function anyReminderOn(settings: MindfulSettings) {
  return MOMENT_KINDS.some((k) => settings.reminders[k].on);
}

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Wall clock in the user's timezone. */
export type Clock = { date: string; minutes: number; weekday: number };

/** The wall clock of `now` in `timeZone` (device timezone when it isn't valid). */
export function clockIn(timeZone: string | undefined, now: Date): Clock {
  let fmt: Intl.DateTimeFormat;
  const options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  };
  try {
    fmt = new Intl.DateTimeFormat("en-US", { ...options, timeZone });
  } catch {
    fmt = new Intl.DateTimeFormat("en-US", options);
  }
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday ?? "");
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    weekday,
  };
}

/** Inside the work window (a window that ends before it starts runs past midnight). */
export function inWindow(settings: MindfulSettings, clock: Clock) {
  if (!settings.days.includes(clock.weekday)) return false;
  const start = toMinutes(settings.windowStart);
  const end = toMinutes(settings.windowEnd);
  if (start === end) return true;
  return start < end ? clock.minutes >= start && clock.minutes < end : clock.minutes >= start || clock.minutes < end;
}

/** Inside one of today's timed blocks (minutes since midnight). */
export function inBlock(blocks: { start: number; end: number }[], minutes: number) {
  return blocks.some((b) => minutes >= b.start && minutes < b.end);
}

const toHHMM = (minutes: number) => {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/**
 * The reminder window that spans today's timed blocks, from the first start to the last end ("Use
 * today's timed tasks" in Settings). Null when there are none, or nothing would span a minute.
 */
export function windowFromBlocks(blocks: readonly { start: number; end: number }[]): { windowStart: string; windowEnd: string } | null {
  if (blocks.length === 0) return null;
  const windowStart = toHHMM(Math.min(...blocks.map((b) => b.start)));
  const windowEnd = toHHMM(Math.max(...blocks.map((b) => b.end)));
  return windowStart < windowEnd ? { windowStart, windowEnd } : null;
}

/** Per device, in localStorage. Timestamps are epoch ms. */
export type NudgeState = {
  /** When each moment last happened (taken, skipped, or counting restarted). */
  since: Record<MomentKind, number>;
  snoozedUntil: number;
  /** Last check; a long gap means you were away. */
  lastSeen: number;
  /** A day ("YYYY-MM-DD") on which reminders are paused. */
  pausedOn: string | null;
};

export function freshState(now: number): NudgeState {
  return { since: { breathe: now, stand: now, walk: now }, snoozedUntil: 0, lastSeen: now, pausedOn: null };
}

/** Stored state (any shape) → valid state; anything missing starts counting now. */
export function parseState(raw: unknown, now: number): NudgeState {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const since = (r.since && typeof r.since === "object" ? r.since : {}) as Record<string, unknown>;
  const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
  return {
    since: {
      breathe: num(since.breathe, now),
      stand: num(since.stand, now),
      walk: num(since.walk, now),
    },
    snoozedUntil: num(r.snoozedUntil, 0),
    // Unknown last check: treat as away, so counting starts over.
    lastSeen: num(r.lastSeen, 0),
    pausedOn: typeof r.pausedOn === "string" ? r.pausedOn : null,
  };
}

export type TickInput = {
  settings: MindfulSettings;
  clock: Clock;
  state: NudgeState;
  now: number;
  /** Heads-down right now (focus mode, a routine, a timed block, a dialog): wait, but keep counting. */
  busy: boolean;
};

/**
 * One check. Restarts counting after time away or outside the window, then says which moment (if any)
 * is due. A due nudge stays due until it is taken, skipped or snoozed.
 */
export function tick({ settings, clock, state, now, busy }: TickInput): { state: NudgeState; due: MomentKind | null } {
  const away = now - state.lastSeen > AWAY_MS;
  const open = inWindow(settings, clock) && state.pausedOn !== clock.date;
  const restart = away || !open;
  const next: NudgeState = {
    ...state,
    since: restart ? { breathe: now, stand: now, walk: now } : state.since,
    lastSeen: now,
    pausedOn: state.pausedOn && state.pausedOn < clock.date ? null : state.pausedOn,
  };
  if (restart || busy || now < state.snoozedUntil) return { state: next, due: null };
  const due = PRIORITY.find((kind) => {
    const r = settings.reminders[kind];
    return r.on && now - next.since[kind] >= r.everyMin * 60_000;
  });
  return { state: next, due: due ?? null };
}

/** A moment was taken or skipped: its count starts over. A walk counts as standing up too. */
export function acknowledge(state: NudgeState, kind: MomentKind, now: number): NudgeState {
  const since = { ...state.since, [kind]: now };
  if (kind === "walk") since.stand = now;
  return { ...state, since, snoozedUntil: 0 };
}

export function snooze(state: NudgeState, now: number, minutes = SNOOZE_MIN): NudgeState {
  return { ...state, snoozedUntil: now + minutes * 60_000 };
}

export function pauseToday(state: NudgeState, today: string): NudgeState {
  return { ...state, pausedOn: today };
}

export function resume(state: NudgeState, now: number): NudgeState {
  return { ...freshState(now), lastSeen: state.lastSeen };
}
