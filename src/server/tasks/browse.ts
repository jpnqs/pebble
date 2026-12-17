import "server-only";
/**
 * The "All tasks" view: every task of the user (open, done, cancelled, subtasks too), narrowed by
 * `TaskFilters` (`lib/tasks/filters.ts`), sorted and paged. Read-only; always scoped by `userId`.
 */
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { meetings, people, projects, tags, taskMeetings, taskPeople, tasks, taskTags } from "@/db/schema";
import { searchPatterns } from "@/features/search/lib/query";
import { addDaysISO, dayBoundsIn } from "@/lib/dates";
import {
  completedRange,
  dueRangeSpec,
  estimateRange,
  NO_PROJECT,
  whenRangeSpec,
  type DateRangeSpec,
  type DayRange,
  type TaskFilters,
  type TaskSort,
} from "@/lib/tasks/filters";
import type { UserContext } from "@/server/context";
import { attachRelations, type TaskView } from "./queries";

export const BROWSE_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

type BrowseCtx = Pick<UserContext, "userId" | "today" | "weekStartsOn" | "settings">;

export type BrowseResult = { tasks: TaskView[]; total: number; hasMore: boolean };

const anyOf = (parts: (SQL | undefined)[]) => {
  const list = parts.filter((p): p is SQL => p !== undefined);
  return list.length === 0 ? undefined : list.length === 1 ? list[0] : or(...list);
};

function dayRange(column: PgColumn, range: DayRange | undefined): SQL | undefined {
  if (!range) return undefined;
  return and(
    isNotNull(column),
    range.from ? gte(column, range.from) : undefined,
    range.to ? lte(column, range.to) : undefined,
  );
}

function rangeCondition(spec: DateRangeSpec, dayColumn: PgColumn, weekColumn?: PgColumn): SQL | undefined {
  if (spec.none) return weekColumn ? and(isNull(dayColumn), isNull(weekColumn)) : isNull(dayColumn);
  const match = anyOf([dayRange(dayColumn, spec.days), weekColumn ? dayRange(weekColumn, spec.weeks) : undefined]);
  return spec.openOnly ? and(eq(tasks.status, "open"), match) : match;
}

/** Every filter as one SQL condition (without the user scope). */
function filterConditions(ctx: BrowseCtx, f: TaskFilters): SQL[] {
  const out: (SQL | undefined)[] = [];

  const patterns = searchPatterns(f.q);
  for (const p of patterns) out.push(or(ilike(tasks.title, p), ilike(tasks.notes, p)));

  if (f.status.length) out.push(inArray(tasks.status, f.status));
  if (f.list.length) out.push(inArray(tasks.list, f.list));

  if (f.when.length) {
    out.push(
      anyOf(
        f.when.map((r) =>
          rangeCondition(whenRangeSpec(r, ctx.today, ctx.weekStartsOn), tasks.scheduledDate, tasks.scheduledWeek),
        ),
      ),
    );
  }
  if (f.due.length) {
    out.push(anyOf(f.due.map((r) => rangeCondition(dueRangeSpec(r, ctx.today, ctx.weekStartsOn), tasks.dueDate))));
  }

  if (f.focus === "today") out.push(eq(tasks.focusDate, ctx.today));
  else if (f.focus === "any") out.push(isNotNull(tasks.focusDate));
  else if (f.focus === "none") out.push(isNull(tasks.focusDate));

  if (f.priority.length) out.push(inArray(tasks.priority, [...f.priority]));

  if (f.estimate.length) {
    out.push(
      anyOf(
        f.estimate.map((b) => {
          const r = estimateRange(b);
          if (r === "none") return isNull(tasks.estimateMin);
          return and(
            isNotNull(tasks.estimateMin),
            r.min !== undefined ? gte(tasks.estimateMin, r.min) : undefined,
            r.max !== undefined ? lte(tasks.estimateMin, r.max) : undefined,
          );
        }),
      ),
    );
  }

  if (f.project.length) {
    const ids = f.project.filter((p) => p !== NO_PROJECT);
    out.push(
      anyOf([
        ids.length ? inArray(tasks.projectId, ids) : undefined,
        f.project.includes(NO_PROJECT) ? isNull(tasks.projectId) : undefined,
      ]),
    );
  }

  if (f.person.length || f.role) {
    out.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(taskPeople)
          .where(
            and(
              eq(taskPeople.taskId, tasks.id),
              f.person.length ? inArray(taskPeople.personId, f.person) : undefined,
              f.role ? eq(taskPeople.role, f.role) : undefined,
            ),
          ),
      ),
    );
  }

  if (f.meeting.length) {
    // Made from the meeting's notes (tasks.meetingId) or attached to it (task_meetings).
    out.push(
      or(
        inArray(tasks.meetingId, f.meeting),
        exists(
          db
            .select({ one: sql`1` })
            .from(taskMeetings)
            .where(and(eq(taskMeetings.taskId, tasks.id), inArray(taskMeetings.meetingId, f.meeting))),
        ),
      )!,
    );
  }

  if (f.tag.length) {
    out.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(taskTags)
          .where(and(eq(taskTags.taskId, tasks.id), inArray(taskTags.tagId, f.tag))),
      ),
    );
  }

  if (f.repeat === "yes") out.push(or(isNotNull(tasks.recurrence), isNotNull(tasks.recurrenceSourceId)));
  else if (f.repeat === "no") out.push(and(isNull(tasks.recurrence), isNull(tasks.recurrenceSourceId)));

  const done = completedRange(f.completed, ctx.today, ctx.weekStartsOn);
  if (done) {
    const tz = ctx.settings.timezone;
    out.push(
      and(
        isNotNull(tasks.completedAt),
        done.from ? gte(tasks.completedAt, dayBoundsIn(done.from, tz)[0]) : undefined,
        // `to` is inclusive: everything before the start of the next day.
        done.to ? lt(tasks.completedAt, dayBoundsIn(addDaysISO(done.to, 1), tz)[0]) : undefined,
      ),
    );
  }

  return out.filter((c): c is SQL => c !== undefined);
}

function orderFor(sort: TaskSort): SQL[] {
  const recent = desc(tasks.updatedAt);
  switch (sort) {
    case "updated":
      return [recent];
    case "created":
      return [desc(tasks.createdAt)];
    case "due":
      return [sql`${tasks.dueDate} asc nulls last`, desc(tasks.priority), recent];
    case "scheduled":
      return [sql`coalesce(${tasks.scheduledDate}, ${tasks.scheduledWeek}) asc nulls last`, asc(tasks.rank)];
    case "priority":
      return [desc(tasks.priority), sql`${tasks.dueDate} asc nulls last`, recent];
    case "completed":
      return [sql`${tasks.completedAt} desc nulls last`, recent];
    case "title":
      return [sql`lower(${tasks.title}) asc`];
  }
}

/** One page of the user's tasks matching `filters`, plus the total count. */
export async function browseTasks(
  ctx: BrowseCtx,
  filters: TaskFilters,
  { offset = 0, limit = BROWSE_PAGE_SIZE }: { offset?: number; limit?: number } = {},
): Promise<BrowseResult> {
  const safeOffset = Math.max(0, Math.floor(offset) || 0);
  const safeLimit = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(limit) || BROWSE_PAGE_SIZE));
  const where = and(eq(tasks.userId, ctx.userId), ...filterConditions(ctx, filters));

  const [rows, [totalRow]] = await Promise.all([
    db
      .select({ task: tasks, project: { id: projects.id, name: projects.name, color: projects.color } })
      .from(tasks)
      .leftJoin(projects, eq(projects.id, tasks.projectId))
      .where(where)
      // The id keeps paging stable when sort values tie.
      .orderBy(...orderFor(filters.sort), asc(tasks.id))
      .limit(safeLimit)
      .offset(safeOffset),
    db.select({ n: count() }).from(tasks).where(where),
  ]);

  const list = await attachRelations(rows.map((r) => ({ ...r.task, project: r.project?.id ? r.project : null })));
  const total = totalRow?.n ?? 0;
  return { tasks: list, total, hasMore: safeOffset + list.length < total };
}

export type TaskFilterOptions = {
  projects: { id: string; name: string; color: string; status: string }[];
  people: { id: string; name: string; isTeam: boolean }[];
  /** Newest first. */
  meetings: { id: string; title: string; date: string }[];
  tags: { id: string; name: string }[];
};

/** Choices for the project, people, meeting and tag filters (names only). */
export async function getTaskFilterOptions(ctx: Pick<UserContext, "userId">): Promise<TaskFilterOptions> {
  const [projectRows, peopleRows, meetingRows, tagRows] = await Promise.all([
    db
      .select({ id: projects.id, name: projects.name, color: projects.color, status: projects.status })
      .from(projects)
      .where(eq(projects.userId, ctx.userId))
      .orderBy(sql`${projects.status} = 'done'`, asc(projects.rank)),
    db
      .select({ id: people.id, name: people.name, isTeam: people.isTeam })
      .from(people)
      .where(eq(people.userId, ctx.userId))
      .orderBy(asc(people.name)),
    db
      .select({ id: meetings.id, title: meetings.title, date: meetings.date })
      .from(meetings)
      .where(eq(meetings.userId, ctx.userId))
      .orderBy(desc(meetings.date), desc(meetings.createdAt))
      .limit(500),
    db
      .select({ id: tags.id, name: tags.name })
      .from(tags)
      .where(eq(tags.userId, ctx.userId))
      .orderBy(asc(tags.name)),
  ]);
  return { projects: projectRows, people: peopleRows, meetings: meetingRows, tags: tagRows };
}
