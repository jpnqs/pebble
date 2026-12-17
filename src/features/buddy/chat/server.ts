import "server-only";
/**
 * The buddy chat's tools on the server: read the signed-in user's data and answer in the compact
 * text from `lib.ts`. Every query is scoped by `ctx.userId`. Not a "use server" file: nothing here
 * is callable from the browser except through `actions.ts`.
 */
import { z } from "zod";
import { and, asc, count, desc, eq, gte, ilike, inArray, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { decisions, meetingPeople, meetings, people, projectPhases, projects, taskPeople, tasks } from "@/db/schema";
import { getTaskMeetings } from "@/features/meetings/queries";
import { getTimeline } from "@/features/projects/queries";
import { escapeLike, searchPatterns } from "@/features/search/lib/query";
import { addDaysISO, dayBoundsIn } from "@/lib/dates";
import type { ToolOutcome } from "@/server/ai/claude";
import type { UserContext } from "@/server/context";
import { getTask, listTasks } from "@/server/tasks/queries";
import { summarize } from "./widgets/build";
import { loadWidget } from "./widgets/server";
import { canShowAnother, parseShowInput } from "./widgets/tool";
import type { Widget } from "./widgets/types";
import {
  clipText,
  DEFAULT_ROWS,
  detailsInput,
  findInput,
  isShortId,
  lines,
  parseChanges,
  proposeInput,
  readInput,
  shortId,
  taskLine,
  tasksInput,
  toChanges,
  type ChangeInput,
  type ChangeTask,
  type ChatChange,
  type ChatRef,
} from "./lib";
import {
  decisionLine,
  decisionsSlice,
  decisionsText,
  findProject,
  isProjectOp,
  notesSlice,
  notesText,
  timelineText,
  type DecisionRow,
} from "./project";

type Ctx = UserContext;
type IdColumn = typeof tasks.id | typeof projects.id | typeof people.id | typeof meetings.id | typeof projectPhases.id;

/** Rows whose UUID starts with one of the short ids. */
const startsWith = (column: IdColumn, shorts: string[]) =>
  or(...shorts.map((s) => sql`${column}::text like ${`${s}%`}`));

const nameMatches = (column: typeof projects.name | typeof people.name | typeof meetings.title | typeof decisions.title, q: string) =>
  and(...searchPatterns(q).map((p) => ilike(column, p)));

const error = (content: string): ToolOutcome => ({ content, isError: true });

// ── tasks ────────────────────────────────────────────────────────────────────

/** The task filters of the `tasks` tool (a view plus search, project and person), shared with chat widgets. */
export function taskConditions(ctx: Ctx, input: z.infer<typeof tasksInput>): (SQL | undefined)[] {
  const view = input.view ?? "open";
  const conditions: (SQL | undefined)[] = [];
  const active = eq(tasks.list, "active");
  const tz = ctx.settings.timezone;
  switch (view) {
    case "today":
      conditions.push(active, eq(tasks.scheduledDate, ctx.today));
      break;
    case "overdue":
      conditions.push(active, lt(tasks.scheduledDate, ctx.today));
      break;
    case "tomorrow":
      conditions.push(active, eq(tasks.scheduledDate, addDaysISO(ctx.today, 1)));
      break;
    case "this_week": {
      const end = addDaysISO(ctx.weekStart, 6);
      conditions.push(
        active,
        or(and(gte(tasks.scheduledDate, ctx.weekStart), sql`${tasks.scheduledDate} <= ${end}`), eq(tasks.scheduledWeek, ctx.weekStart)),
      );
      break;
    }
    case "inbox":
    case "someday":
      conditions.push(eq(tasks.list, view));
      break;
    case "waiting":
      conditions.push(
        inArray(tasks.id, db.select({ id: taskPeople.taskId }).from(taskPeople).where(eq(taskPeople.role, "waiting_on"))),
      );
      break;
    case "done_today":
    case "done_week": {
      const from = view === "done_today" ? ctx.today : ctx.weekStart;
      conditions.push(eq(tasks.status, "done"), gte(tasks.completedAt, dayBoundsIn(from, tz)[0]));
      break;
    }
  }

  if (input.q) {
    const patterns = searchPatterns(input.q);
    if (patterns.length) conditions.push(...patterns.map((p) => ilike(tasks.title, p)));
  }
  if (input.project) {
    const ids = db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.userId, ctx.userId), nameMatches(projects.name, input.project)));
    conditions.push(inArray(tasks.projectId, ids));
  }
  if (input.person) {
    const ids = db
      .select({ id: taskPeople.taskId })
      .from(taskPeople)
      .innerJoin(people, eq(people.id, taskPeople.personId))
      .where(and(eq(people.userId, ctx.userId), or(nameMatches(people.name, input.person), ilike(people.team, `%${escapeLike(input.person)}%`))));
    conditions.push(inArray(tasks.id, ids));
  }

  return conditions;
}

async function tasksTool(ctx: Ctx, raw: unknown): Promise<ToolOutcome> {
  const input = tasksInput.parse(raw ?? {});
  const view = input.view ?? "open";
  const conditions = taskConditions(ctx, input);
  const done = view === "done_today" || view === "done_week";
  const rows = await listTasks(ctx, and(...conditions), { includeDone: done, ...(done && { orderBy: "completedAt" }) });
  const limit = input.limit ?? DEFAULT_ROWS;
  return { content: lines(rows.slice(0, limit).map((t) => taskLine(t, ctx.today)), rows.length, "No tasks.") };
}

// ── find ─────────────────────────────────────────────────────────────────────

async function findTool(ctx: Ctx, raw: unknown): Promise<ToolOutcome> {
  const input = findInput.parse(raw);
  const q = input.q;
  if (input.kind === "project") {
    const open = db
      .select({ projectId: tasks.projectId, n: count().as("n") })
      .from(tasks)
      .where(and(eq(tasks.userId, ctx.userId), eq(tasks.status, "open")))
      .groupBy(tasks.projectId)
      .as("open");
    const rows = await db
      .select({ id: projects.id, name: projects.name, status: projects.status, open: open.n })
      .from(projects)
      .leftJoin(open, eq(open.projectId, projects.id))
      .where(and(eq(projects.userId, ctx.userId), q ? nameMatches(projects.name, q) : undefined))
      .orderBy(sql`${projects.status} = 'done'`, asc(projects.rank))
      .limit(25);
    return { content: lines(rows.map((p) => `${shortId(p.id)} · ${p.name} · ${p.status} · ${p.open ?? 0} open`), rows.length) };
  }
  if (input.kind === "person") {
    const rows = await db
      .select({ id: people.id, name: people.name, team: people.team, isTeam: people.isTeam })
      .from(people)
      .where(and(eq(people.userId, ctx.userId), q ? or(nameMatches(people.name, q), ilike(people.team, `%${escapeLike(q)}%`)) : undefined))
      .orderBy(asc(people.name))
      .limit(30);
    return {
      content: lines(
        rows.map((p) => [shortId(p.id), p.name, p.isTeam ? "team" : p.team].filter(Boolean).join(" · ")),
        rows.length,
      ),
    };
  }
  if (input.kind === "decision") {
    const rows = await db
      .select({ projectId: projects.id, project: projects.name, title: decisions.title, status: decisions.status, decidedAt: decisions.decidedAt })
      .from(decisions)
      .innerJoin(projects, eq(projects.id, decisions.projectId))
      .where(and(eq(decisions.userId, ctx.userId), q ? nameMatches(decisions.title, q) : undefined))
      .orderBy(sql`${decisions.decidedAt} desc nulls first`, desc(decisions.createdAt))
      .limit(15);
    return { content: lines(rows.map((d) => `${shortId(d.projectId)} · ${clipText(d.project, 40)} · ${decisionLine(d)}`), rows.length) };
  }
  const rows = await db
    .select({ id: meetings.id, title: meetings.title, date: meetings.date })
    .from(meetings)
    .where(and(eq(meetings.userId, ctx.userId), q ? nameMatches(meetings.title, q) : undefined))
    .orderBy(desc(meetings.date))
    .limit(15);
  return { content: lines(rows.map((m) => `${shortId(m.id)} · ${m.date} · ${clipText(m.title, 100)}`), rows.length) };
}

// ── details ──────────────────────────────────────────────────────────────────

/** Finds what short ids point to (tasks, projects, people, meetings), for links and details. */
export async function resolveRefs(ctx: Pick<Ctx, "userId">, shorts: string[]): Promise<Map<string, ChatRef>> {
  const found = new Map<string, ChatRef>();
  const ids = shorts.filter(isShortId);
  if (ids.length === 0) return found;
  const [t, p, pe, m] = await Promise.all([
    db.select({ id: tasks.id, title: tasks.title }).from(tasks).where(and(eq(tasks.userId, ctx.userId), startsWith(tasks.id, ids))),
    db.select({ id: projects.id, title: projects.name }).from(projects).where(and(eq(projects.userId, ctx.userId), startsWith(projects.id, ids))),
    db.select({ id: people.id, title: people.name }).from(people).where(and(eq(people.userId, ctx.userId), startsWith(people.id, ids))),
    db.select({ id: meetings.id, title: meetings.title }).from(meetings).where(and(eq(meetings.userId, ctx.userId), startsWith(meetings.id, ids))),
  ]);
  const add = (kind: ChatRef["kind"], rows: { id: string; title: string }[]) => {
    for (const r of rows) if (!found.has(shortId(r.id))) found.set(shortId(r.id), { kind, id: r.id, title: r.title });
  };
  add("task", t);
  add("project", p);
  add("person", pe);
  add("meeting", m);
  return found;
}

/** Decisions matching a condition, newest decision date first (undated, still open ones on top). */
async function projectDecisions(ctx: Ctx, where: SQL): Promise<DecisionRow[]> {
  return db
    .select({ title: decisions.title, status: decisions.status, decidedAt: decisions.decidedAt })
    .from(decisions)
    .where(and(eq(decisions.userId, ctx.userId), where))
    .orderBy(sql`${decisions.decidedAt} desc nulls first`, desc(decisions.createdAt));
}

async function detailsTool(ctx: Ctx, raw: unknown): Promise<ToolOutcome> {
  const parsed = detailsInput.safeParse(raw);
  if (!parsed.success) return error("Give an 8-character id from earlier results.");
  const ref = (await resolveRefs(ctx, [parsed.data.id])).get(parsed.data.id);
  if (!ref) return error(`No task, project, person or meeting with id ${parsed.data.id}.`);
  const today = ctx.today;

  if (ref.kind === "task") {
    const task = await getTask(ctx, ref.id);
    if (!task) return error("Not found.");
    const taskMeetings = (await getTaskMeetings(ctx, task.id)).slice(0, 5);
    const subtasks = task.subtasks.slice(0, 10).map((s) => `- ${taskLine(s, today)}`);
    return {
      content: [
        `Task: ${taskLine(task, today)}`,
        task.notes.trim() && `Notes: ${clipText(task.notes.trim(), 500)}`,
        taskMeetings.length > 0 && `meetings: ${taskMeetings.map((m) => `[[${shortId(m.id)}]] ${clipText(m.title, 60)}`).join("; ")}`,
        subtasks.length > 0 && `Subtasks:\n${subtasks.join("\n")}`,
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }

  if (ref.kind === "project") {
    const [project] = await db.select().from(projects).where(and(eq(projects.id, ref.id), eq(projects.userId, ctx.userId)));
    if (!project) return error("Not found.");
    const [open, timeline, logged] = await Promise.all([
      listTasks(ctx, eq(tasks.projectId, project.id)),
      getTimeline(ctx, project.id),
      projectDecisions(ctx, eq(decisions.projectId, project.id)),
    ]);
    return {
      content: [
        `Project: ${project.name} (${project.status})`,
        project.summary && `Summary: ${clipText(project.summary, 500)}`,
        ...timelineText(timeline),
        decisionsText(logged),
        notesText(project.notes),
        `Open tasks:\n${lines(open.slice(0, 12).map((t) => taskLine(t, today)), open.length)}`,
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }

  if (ref.kind === "person") {
    const [person] = await db.select().from(people).where(and(eq(people.id, ref.id), eq(people.userId, ctx.userId)));
    if (!person) return error("Not found.");
    const [open, recent] = await Promise.all([
      listTasks(ctx, inArray(tasks.id, db.select({ id: taskPeople.taskId }).from(taskPeople).where(eq(taskPeople.personId, person.id)))),
      db
        .select({ id: meetings.id, title: meetings.title, date: meetings.date })
        .from(meetingPeople)
        .innerJoin(meetings, eq(meetings.id, meetingPeople.meetingId))
        .where(and(eq(meetingPeople.personId, person.id), eq(meetings.userId, ctx.userId)))
        .orderBy(desc(meetings.date))
        .limit(5),
    ]);
    return {
      content: [
        `${person.isTeam ? "Team" : "Person"}: ${person.name}${person.team ? ` (${person.team})` : ""}`,
        person.notes.trim() && `Notes: ${clipText(person.notes.trim(), 300)}`,
        `Open tasks:\n${lines(open.slice(0, 12).map((t) => taskLine(t, today)), open.length)}`,
        recent.length > 0 && `Meetings:\n${recent.map((m) => `${shortId(m.id)} · ${m.date} · ${m.title}`).join("\n")}`,
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }

  const [meeting] = await db.select().from(meetings).where(and(eq(meetings.id, ref.id), eq(meetings.userId, ctx.userId)));
  if (!meeting) return error("Not found.");
  const [attendees, fromIt] = await Promise.all([
    db
      .select({ name: people.name })
      .from(meetingPeople)
      .innerJoin(people, eq(people.id, meetingPeople.personId))
      .where(eq(meetingPeople.meetingId, meeting.id)),
    listTasks(ctx, eq(tasks.meetingId, meeting.id), { includeDone: true }),
  ]);
  return {
    content: [
      `Meeting: ${meeting.title} · ${meeting.date}`,
      attendees.length > 0 && `With: ${attendees.map((a) => a.name).join(", ")}`,
      meeting.summary && `Summary: ${clipText(meeting.summary, 600)}`,
      decisionsText(await projectDecisions(ctx, eq(decisions.meetingId, meeting.id))),
      notesText(meeting.notes),
      fromIt.length > 0 && `Tasks:\n${fromIt.slice(0, 10).map((t) => taskLine(t, today)).join("\n")}`,
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

// ── read ─────────────────────────────────────────────────────────────────────

async function readTool(ctx: Ctx, raw: unknown): Promise<ToolOutcome> {
  const parsed = readInput.safeParse(raw);
  if (!parsed.success) return error("Give an 8-character id and part notes or decisions.");
  const { id, part, offset } = parsed.data;
  const ref = (await resolveRefs(ctx, [id])).get(id);
  if (!ref) return error(`No task, project, person or meeting with id ${id}.`);

  if (part === "decisions") {
    if (ref.kind === "project") return { content: decisionsSlice(await projectDecisions(ctx, eq(decisions.projectId, ref.id)), offset) };
    if (ref.kind === "meeting") return { content: decisionsSlice(await projectDecisions(ctx, eq(decisions.meetingId, ref.id)), offset) };
    return error("Decisions belong to projects and meetings.");
  }
  const [row] =
    ref.kind === "task"
      ? await db.select({ notes: tasks.notes }).from(tasks).where(and(eq(tasks.id, ref.id), eq(tasks.userId, ctx.userId)))
      : ref.kind === "project"
        ? await db.select({ notes: projects.notes }).from(projects).where(and(eq(projects.id, ref.id), eq(projects.userId, ctx.userId)))
        : ref.kind === "person"
          ? await db.select({ notes: people.notes }).from(people).where(and(eq(people.id, ref.id), eq(people.userId, ctx.userId)))
          : await db.select({ notes: meetings.notes }).from(meetings).where(and(eq(meetings.id, ref.id), eq(meetings.userId, ctx.userId)));
  return row ? { content: notesSlice(row.notes, offset) } : error("Not found.");
}

// ── propose ──────────────────────────────────────────────────────────────────

const MAX_TIMELINES = 5;

/** What phase/decision suggestions refer to: timelines of the projects they touch, and the meetings named. */
async function loadTimelineCtx(
  ctx: Ctx,
  parsed: ChangeInput[],
  taskRows: Map<string, ChangeTask>,
  projectRows: { id: string; name: string }[],
) {
  const phaseShorts = [...new Set(parsed.flatMap((c) => [c.op === "move_phase" ? c.id : undefined, c.op === "set_task_phase" ? c.phase : undefined]))]
    .filter((s): s is string => isShortId(s?.toLowerCase()))
    .map((s) => s.toLowerCase());
  const meetingShorts = [...new Set(parsed.filter((c) => c.op === "add_decision" && isShortId(c.id)).map((c) => c.id!))];
  const [phaseRows, meetingRows] = await Promise.all([
    phaseShorts.length
      ? db
          .select({ id: projectPhases.id, projectId: projectPhases.projectId })
          .from(projectPhases)
          .where(and(eq(projectPhases.userId, ctx.userId), startsWith(projectPhases.id, phaseShorts)))
      : [],
    meetingShorts.length
      ? db
          .select({ id: meetings.id, title: meetings.title, projectId: meetings.projectId })
          .from(meetings)
          .where(and(eq(meetings.userId, ctx.userId), startsWith(meetings.id, meetingShorts)))
      : [],
  ]);
  const phaseProjects = new Map(phaseRows.map((p) => [shortId(p.id), p.projectId]));
  const projectIds = new Set<string>(phaseRows.map((p) => p.projectId));
  for (const c of parsed) {
    if (!isProjectOp(c.op)) continue;
    if (c.op === "set_task_phase") {
      const pid = c.id ? taskRows.get(c.id)?.projectId : null;
      if (pid) projectIds.add(pid);
    } else if (c.op !== "move_phase") {
      const p = findProject(projectRows, c.project ?? c.id);
      if (p) projectIds.add(p.id);
    }
  }
  const owned = new Set(projectRows.map((p) => p.id));
  const wanted = [...projectIds].filter((id) => owned.has(id)).slice(0, MAX_TIMELINES);
  const models = new Map(await Promise.all(wanted.map(async (id) => [id, await getTimeline(ctx, id)] as const)));
  return { models, phaseProjects, meetings: new Map(meetingRows.map((m) => [shortId(m.id), m])) };
}

async function proposeTool(ctx: Ctx, raw: unknown, onChanges: (changes: ChatChange[]) => void): Promise<ToolOutcome> {
  const input = proposeInput.safeParse(raw);
  if (!input.success) return error("Send message and changes.");
  const { changes: parsed, problems } = parseChanges(input.data.changes);
  const ids = [...new Set(parsed.map((c) => c.id).filter(isShortId))];
  const projectOps = parsed.filter((c) => isProjectOp(c.op));
  const needsNames = parsed.some((c) => c.project || c.people?.length || c.waiting_on) || projectOps.length > 0;

  const [taskRows, projectRows, peopleRows] = await Promise.all([
    ids.length
      ? db
          .select({
            id: tasks.id,
            title: tasks.title,
            status: tasks.status,
            list: tasks.list,
            scheduledDate: tasks.scheduledDate,
            scheduledWeek: tasks.scheduledWeek,
            scheduledTime: tasks.scheduledTime,
            focusDate: tasks.focusDate,
            dueDate: tasks.dueDate,
            priority: tasks.priority,
            estimateMin: tasks.estimateMin,
            projectId: tasks.projectId,
            phaseId: tasks.phaseId,
          })
          .from(tasks)
          .where(and(eq(tasks.userId, ctx.userId), startsWith(tasks.id, ids)))
      : [],
    needsNames
      ? db
          .select({ id: projects.id, name: projects.name })
          .from(projects)
          .where(and(eq(projects.userId, ctx.userId), ne(projects.status, "done")))
      : [],
    needsNames ? db.select({ name: people.name }).from(people).where(eq(people.userId, ctx.userId)) : [],
  ]);

  const byShort = new Map<string, ChangeTask>(taskRows.map((t) => [shortId(t.id), t]));
  const timeline = projectOps.length > 0 ? await loadTimelineCtx(ctx, parsed, byShort, projectRows) : undefined;
  const result = toChanges(parsed, byShort, {
    today: ctx.today,
    weekStartsOn: ctx.weekStartsOn,
    projects: projectRows,
    people: peopleRows,
    ...(timeline && { timeline }),
  });
  const allProblems = [...problems, ...result.problems];
  if (result.changes.length === 0) return error(`Nothing to show. ${allProblems.join("; ")}`);
  onChanges(result.changes);
  return { content: input.data.message, stop: true };
}

// ── show ─────────────────────────────────────────────────────────────────────

async function showTool(
  ctx: Ctx,
  raw: unknown,
  shown: number,
  onWidget: (widget: Widget) => void,
  shareMood: boolean,
): Promise<ToolOutcome> {
  if (!canShowAnother(shown)) return error("max 2 widgets");
  const input = parseShowInput(raw);
  if (!input.ok) return error(input.error);
  const widget = await loadWidget(ctx, input.spec);
  onWidget(widget);
  // Claude gets one line back; the full snapshot goes to the user's screen only.
  return { content: summarize(widget, { shareMood }) };
}

/** What a tool call may do beyond reading: hand back suggestions and widgets, and what the user shares. */
export type ToolSinks = {
  onChanges: (changes: ChatChange[]) => void;
  onWidget: (widget: Widget) => void;
  /** Widgets shown so far this turn. */
  shown: () => number;
  /** The user ticked "share mood" for this message. */
  shareMood: boolean;
};

/** Runs one tool call. Bad input becomes a short error Claude can correct, never a crash. */
export async function runChatTool(
  ctx: Ctx,
  name: string,
  input: unknown,
  sinks: ToolSinks,
): Promise<ToolOutcome> {
  try {
    switch (name) {
      case "tasks":
        return await tasksTool(ctx, input);
      case "find":
        return await findTool(ctx, input);
      case "details":
        return await detailsTool(ctx, input);
      case "read":
        return await readTool(ctx, input);
      case "propose":
        return await proposeTool(ctx, input, sinks.onChanges);
      case "show":
        return await showTool(ctx, input, sinks.shown(), sinks.onWidget, sinks.shareMood);
      default:
        return error(`Unknown tool ${name}.`);
    }
  } catch (e) {
    console.error("buddy chat tool failed", name, e);
    return error("That didn't work. Check the input.");
  }
}
