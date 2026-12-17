/**
 * Filters of the "All tasks" view (`/tasks`): what they mean, how they live in the URL query string,
 * and which calendar days a range like "this week" covers. Pure and shared by the server query
 * (`server/tasks/browse.ts`) and the client filter bar; tested in filters.test.ts.
 *
 * URL format (every key optional, multiple values comma-separated, defaults left out):
 * `?q=gateway&status=open,done&list=active&when=overdue,today&due=none&focus=today&prio=2,3&est=short`
 * `&project=<id>,none&person=<id>&role=waiting_on&meeting=<id>&tag=<id>&repeat=yes&done=thisWeek&sort=due`
 * (`done` also takes a custom range: `2026-12-01..2026-12-14`, either side may be empty).
 */
import { addDaysISO, weekStartOf, type ISODate } from "@/lib/dates";

export const STATUSES = ["open", "done", "cancelled"] as const;
export const LISTS = ["inbox", "active", "someday"] as const;
/** Scheduled (date or week) ranges. "overdue" = an open task planned before today. */
export const WHEN_RANGES = ["overdue", "today", "tomorrow", "thisWeek", "nextWeek", "later", "none"] as const;
/** Due-date ranges. "overdue" = an open task due before today. */
export const DUE_RANGES = ["overdue", "today", "thisWeek", "nextWeek", "later", "none"] as const;
export const FOCUS_OPTIONS = ["today", "any", "none"] as const;
export const PRIORITIES = [3, 2, 1, 0] as const;
/** none · short ≤ 15 min · medium 16–60 min · long > 60 min. */
export const ESTIMATES = ["none", "short", "medium", "long"] as const;
export const ROLES = ["related", "waiting_on"] as const;
export const REPEAT_OPTIONS = ["yes", "no"] as const;
export const COMPLETED_PRESETS = ["today", "yesterday", "thisWeek", "lastWeek", "last7", "last30", "thisMonth"] as const;
export const SORTS = ["updated", "created", "due", "scheduled", "priority", "completed", "title"] as const;

export type TaskStatus = (typeof STATUSES)[number];
export type TaskListKind = (typeof LISTS)[number];
export type WhenRange = (typeof WHEN_RANGES)[number];
export type DueRange = (typeof DUE_RANGES)[number];
export type FocusOption = (typeof FOCUS_OPTIONS)[number];
export type Priority = (typeof PRIORITIES)[number];
export type EstimateBucket = (typeof ESTIMATES)[number];
export type PersonRole = (typeof ROLES)[number];
export type RepeatOption = (typeof REPEAT_OPTIONS)[number];
export type CompletedPreset = (typeof COMPLETED_PRESETS)[number];
export type TaskSort = (typeof SORTS)[number];

/** `project` may hold this instead of an id: tasks without a project. */
export const NO_PROJECT = "none";
export const DEFAULT_SORT: TaskSort = "updated";
export const SEARCH_MAX = 100;
/** Ids per multi-value key; more is never a real filter, just a long URL. */
const MAX_IDS = 50;

export type TaskFilters = {
  q: string;
  status: TaskStatus[];
  list: TaskListKind[];
  when: WhenRange[];
  due: DueRange[];
  focus: FocusOption | null;
  priority: Priority[];
  estimate: EstimateBucket[];
  /** Project ids, or `NO_PROJECT`. */
  project: string[];
  person: string[];
  /** Narrows `person` to one role; alone it means "anyone in that role". */
  role: PersonRole | null;
  /** Meeting ids: tasks that came from, or are attached to, any of them. */
  meeting: string[];
  tag: string[];
  repeat: RepeatOption | null;
  /** A `COMPLETED_PRESETS` value or "from..to" (ISO days, either side may be empty). */
  completed: string | null;
  sort: TaskSort;
};

export const EMPTY_FILTERS: TaskFilters = {
  q: "",
  status: [],
  list: [],
  when: [],
  due: [],
  focus: null,
  priority: [],
  estimate: [],
  project: [],
  person: [],
  role: null,
  meeting: [],
  tag: [],
  repeat: null,
  completed: null,
  sort: DEFAULT_SORT,
};

/** Filter keys that narrow the list (everything but `sort`); also the order chips are shown in. */
export const FILTER_KEYS = [
  "q",
  "status",
  "list",
  "when",
  "due",
  "focus",
  "priority",
  "estimate",
  "project",
  "person",
  "role",
  "meeting",
  "tag",
  "repeat",
  "completed",
] as const satisfies readonly (keyof TaskFilters)[];
export type FilterKey = (typeof FILTER_KEYS)[number];

/** URL parameter of each field (short where the field name is long). */
const PARAM: Record<keyof TaskFilters, string> = {
  q: "q",
  status: "status",
  list: "list",
  when: "when",
  due: "due",
  focus: "focus",
  priority: "prio",
  estimate: "est",
  project: "project",
  person: "person",
  role: "role",
  meeting: "meeting",
  tag: "tag",
  repeat: "repeat",
  completed: "done",
  sort: "sort",
};

type ParamValue = string | string[] | undefined | null;
/** What `parseFilters` accepts: Next's `searchParams` object or `URLSearchParams`. */
export type FilterParams = URLSearchParams | Record<string, ParamValue>;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

function get(params: FilterParams, key: string): string {
  const raw = params instanceof URLSearchParams ? params.getAll(key) : params[key];
  if (raw == null) return "";
  return (Array.isArray(raw) ? raw.join(",") : raw).trim();
}

function list(params: FilterParams, key: string): string[] {
  return [
    ...new Set(
      get(params, key)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
}

function oneOf<T extends string | number>(allowed: readonly T[], values: string[]): T[] {
  // Keep the canonical order so equal filters serialise to equal URLs.
  return allowed.filter((a) => values.includes(String(a)));
}

function single<T extends string>(allowed: readonly T[], value: string): T | null {
  return (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

function ids(values: string[], extra: string[] = []) {
  return values.filter((v) => extra.includes(v) || ID.test(v)).slice(0, MAX_IDS);
}

/** Whether a valid ISO calendar day ("2026-02-30" is not). */
function isISODay(value: string) {
  if (!ISO_DAY.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** A completed-range value as typed in a URL, or null when it isn't one. */
export function parseCompleted(value: string): string | null {
  if (!value) return null;
  if ((COMPLETED_PRESETS as readonly string[]).includes(value)) return value;
  const m = /^(\d{4}-\d{2}-\d{2})?\.\.(\d{4}-\d{2}-\d{2})?$/.exec(value);
  if (!m) return null;
  const [, from = "", to = ""] = m;
  if (!from && !to) return null;
  if ((from && !isISODay(from)) || (to && !isISODay(to))) return null;
  // A reversed range is almost certainly meant the other way round.
  return from && to && from > to ? `${to}..${from}` : `${from}..${to}`;
}

/** Reads filters from the URL. Unknown keys and invalid values are ignored, never an error. */
export function parseFilters(params: FilterParams): TaskFilters {
  return {
    q: get(params, PARAM.q).replace(/\s+/g, " ").slice(0, SEARCH_MAX),
    status: oneOf(STATUSES, list(params, PARAM.status)),
    list: oneOf(LISTS, list(params, PARAM.list)),
    when: oneOf(WHEN_RANGES, list(params, PARAM.when)),
    due: oneOf(DUE_RANGES, list(params, PARAM.due)),
    focus: single(FOCUS_OPTIONS, get(params, PARAM.focus)),
    priority: oneOf(PRIORITIES, list(params, PARAM.priority)),
    estimate: oneOf(ESTIMATES, list(params, PARAM.estimate)),
    project: ids(list(params, PARAM.project), [NO_PROJECT]),
    person: ids(list(params, PARAM.person)),
    role: single(ROLES, get(params, PARAM.role)),
    meeting: ids(list(params, PARAM.meeting)),
    tag: ids(list(params, PARAM.tag)),
    repeat: single(REPEAT_OPTIONS, get(params, PARAM.repeat)),
    completed: parseCompleted(get(params, PARAM.completed)),
    sort: single(SORTS, get(params, PARAM.sort)) ?? DEFAULT_SORT,
  };
}

/** Filters as URL parameters, in a fixed order and without defaults (so equal filters give equal URLs). */
export function serializeFilters(filters: TaskFilters): URLSearchParams {
  const out = new URLSearchParams();
  for (const key of [...FILTER_KEYS, "sort"] as const) {
    const value = filters[key];
    if (key === "sort" && value === DEFAULT_SORT) continue;
    if (Array.isArray(value)) {
      if (value.length > 0) out.set(PARAM[key], value.join(","));
    } else if (typeof value === "string") {
      const v = value.trim();
      if (v) out.set(PARAM[key], v);
    }
  }
  return out;
}

/** "?status=open,done&sort=due", or "" for no filters. Commas stay readable (they're safe in a query). */
export function filtersToQuery(filters: TaskFilters): string {
  const qs = serializeFilters(filters).toString().replace(/%2C/gi, ",");
  return qs ? `?${qs}` : "";
}

/** Whether a filter narrows the list right now. */
export function isFilterActive(filters: TaskFilters, key: FilterKey): boolean {
  const value = filters[key];
  return Array.isArray(value) ? value.length > 0 : typeof value === "string" ? value.trim() !== "" : value !== null;
}

export function activeFilterKeys(filters: TaskFilters): FilterKey[] {
  return FILTER_KEYS.filter((k) => isFilterActive(filters, k));
}

/** Filters with one key reset (sort is kept). */
export function clearFilter(filters: TaskFilters, key: FilterKey): TaskFilters {
  return { ...filters, [key]: EMPTY_FILTERS[key] };
}

/** Every filter reset; the sort order stays. */
export function clearAllFilters(filters: TaskFilters): TaskFilters {
  return { ...EMPTY_FILTERS, sort: filters.sort };
}

/** Adds or removes one value of a multi-value filter, keeping the canonical order. */
export function toggleValue<K extends FilterKey>(
  filters: TaskFilters,
  key: K,
  value: TaskFilters[K] extends (infer V)[] ? V : never,
): TaskFilters {
  const current = filters[key] as unknown[];
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  const canonical: Partial<Record<FilterKey, readonly (string | number)[]>> = {
    status: STATUSES,
    list: LISTS,
    when: WHEN_RANGES,
    due: DUE_RANGES,
    priority: PRIORITIES,
    estimate: ESTIMATES,
  };
  const order = canonical[key];
  return { ...filters, [key]: order ? order.filter((v) => next.includes(v)) : next };
}

// ── Date ranges ─────────────────────────────────────────────────────────────

/** Inclusive ISO day range; a missing side is open. */
export type DayRange = { from?: ISODate; to?: ISODate };

/** The calendar weeks that ranges like "this week" refer to. */
export function weeksAround(today: ISODate, weekStartsOn: number) {
  const thisWeek = weekStartOf(today, weekStartsOn);
  const nextWeek = addDaysISO(thisWeek, 7);
  return { thisWeek, thisWeekEnd: addDaysISO(thisWeek, 6), nextWeek, nextWeekEnd: addDaysISO(nextWeek, 6) };
}

/**
 * What a scheduled or due range means in days. `days` matches a day column (scheduledDate, dueDate),
 * `weeks` matches `scheduledWeek` (week starts, scheduled ranges only). `none` = column is empty,
 * `openOnly` = only open tasks count (overdue).
 */
export type DateRangeSpec = { days?: DayRange; weeks?: DayRange; none?: true; openOnly?: true };

export function whenRangeSpec(range: WhenRange, today: ISODate, weekStartsOn: number): DateRangeSpec {
  const w = weeksAround(today, weekStartsOn);
  switch (range) {
    case "overdue":
      return { days: { to: addDaysISO(today, -1) }, openOnly: true };
    case "today":
      return { days: { from: today, to: today } };
    case "tomorrow": {
      const day = addDaysISO(today, 1);
      return { days: { from: day, to: day } };
    }
    case "thisWeek":
      return { days: { from: w.thisWeek, to: w.thisWeekEnd }, weeks: { from: w.thisWeek, to: w.thisWeek } };
    case "nextWeek":
      return { days: { from: w.nextWeek, to: w.nextWeekEnd }, weeks: { from: w.nextWeek, to: w.nextWeek } };
    case "later":
      return { days: { from: addDaysISO(w.nextWeekEnd, 1) }, weeks: { from: addDaysISO(w.nextWeek, 7) } };
    case "none":
      return { none: true };
  }
}

export function dueRangeSpec(range: DueRange, today: ISODate, weekStartsOn: number): DateRangeSpec {
  const { weeks: _weeks, ...days } = whenRangeSpec(range, today, weekStartsOn);
  return days;
}

/** Estimate bucket as an inclusive minute range; `none` = no estimate. */
export function estimateRange(bucket: EstimateBucket): { min?: number; max?: number } | "none" {
  switch (bucket) {
    case "none":
      return "none";
    case "short":
      return { max: 15 };
    case "medium":
      return { min: 16, max: 60 };
    case "long":
      return { min: 61 };
  }
}

/** The days a completed-range value covers (inclusive), or null when it isn't valid. */
export function completedRange(value: string | null, today: ISODate, weekStartsOn: number): DayRange | null {
  const parsed = value ? parseCompleted(value) : null;
  if (!parsed) return null;
  const w = weeksAround(today, weekStartsOn);
  switch (parsed as CompletedPreset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const day = addDaysISO(today, -1);
      return { from: day, to: day };
    }
    case "thisWeek":
      return { from: w.thisWeek, to: today };
    case "lastWeek":
      return { from: addDaysISO(w.thisWeek, -7), to: addDaysISO(w.thisWeek, -1) };
    case "last7":
      return { from: addDaysISO(today, -6), to: today };
    case "last30":
      return { from: addDaysISO(today, -29), to: today };
    case "thisMonth":
      return { from: `${today.slice(0, 8)}01`, to: today };
  }
  const [from, to] = parsed.split("..");
  return { ...(from ? { from } : {}), ...(to ? { to } : {}) };
}

export function isCompletedPreset(value: string | null): value is CompletedPreset {
  return value !== null && (COMPLETED_PRESETS as readonly string[]).includes(value);
}

/**
 * Whether a task still belongs in the list after an optimistic change on the client. Only status and
 * place are checked (the rest is left to the server's next render), so a task completed while the
 * view shows open tasks leaves at once, and one reopened in a "done" view does too.
 */
export function stillMatches(task: { status: TaskStatus; list: TaskListKind }, filters: TaskFilters): boolean {
  if (filters.status.length > 0 && !filters.status.includes(task.status)) return false;
  if (filters.list.length > 0 && !filters.list.includes(task.list)) return false;
  return true;
}

/**
 * Drops project, person, meeting and tag ids the user doesn't have (deleted since a view was bookmarked), so
 * a stale link shows what it still can instead of an unnamed filter that matches nothing.
 */
export function pruneUnknownIds(
  filters: TaskFilters,
  known: { projects: readonly { id: string }[]; people: readonly { id: string }[]; meetings: readonly { id: string }[]; tags: readonly { id: string }[] },
): TaskFilters {
  const has = (list: readonly { id: string }[]) => {
    const ids = new Set(list.map((x) => x.id));
    return (id: string) => ids.has(id);
  };
  const project = has(known.projects);
  const person = has(known.people);
  const meeting = has(known.meetings);
  const tag = has(known.tags);
  return {
    ...filters,
    project: filters.project.filter((id) => id === NO_PROJECT || project(id)),
    person: filters.person.filter(person),
    meeting: filters.meeting.filter(meeting),
    tag: filters.tag.filter(tag),
  };
}
