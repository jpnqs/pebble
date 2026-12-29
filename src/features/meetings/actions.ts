"use server";

/**
 * Meeting mutations and read-only loaders for the meetings UI. Every export is a public endpoint:
 * all of them resolve the user via `getUserContext()` and filter by `userId`.
 * Tasks are only written through `server/tasks/actions.ts` (`createTask`).
 */
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { taskErrorCode } from "@/lib/tasks/errors";
import { db } from "@/db";
import { decisions, meetingPeople, meetings, people, projects, taskMeetings, tasks, type Meeting, type Task } from "@/db/schema";
import type { AiResult } from "@/lib/ai/models";
import { askClaude } from "@/server/ai/claude";
import { getAiConfig } from "@/server/ai/config";
import { getUserContext } from "@/server/context";
import { createTask } from "@/server/tasks/actions";
import { resolvePersonId } from "@/server/tasks/resolve";
import {
  actionItemsSchema,
  MEETING_SYSTEM,
  meetingPrompt,
  notesFingerprint,
  summaryMarkdown,
  summarySchema,
  type ActionItemSuggestion,
} from "./lib/ai";
import { matchPerson } from "./lib/group";
import type { TaskMeeting } from "./lib/task-meetings";
import { parseActionLine, parseDecisionLine } from "./lib/lines";
import {
  getPeopleOptions,
  getProjectOptions,
  getRecentMeetings,
  getTaskMeetings,
  type MeetingAttendee,
  type PersonOption,
  type ProjectOption,
} from "./queries";

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const title = z.string().trim().min(1).max(300);
const notes = z.string().max(200_000);

const attendeeSchema = z.union([
  z.object({ personId: z.uuid() }),
  z.object({ name: z.string().trim().min(1).max(120) }),
]);
export type AttendeeInput = z.input<typeof attendeeSchema>;

const createSchema = z.object({
  title: title.optional(),
  date: isoDate.optional(),
  projectId: z.uuid().nullish(),
  attendees: z.array(attendeeSchema).max(50).optional(),
});

const updateSchema = z
  .object({ title, date: isoDate, projectId: z.uuid().nullable(), notes })
  .partial()
  .strict();
export type UpdateMeetingInput = z.input<typeof updateSchema>;

const lineOptionsSchema = z.object({
  /** Notes with the line already marked as converted: saved together with the new task. */
  notes: notes.optional(),
  /** Link people mentioned with `@name` (default true). */
  linkMentions: z.boolean().default(true),
  /** Mark these people (names, find-or-create) as waiting on. */
  waitingOn: z.array(z.string().trim().min(1).max(120)).max(10).optional(),
});
export type LineToTaskOptions = z.input<typeof lineOptionsSchema>;

function ok<T>(data: T, revalidate = true): ActionResult<T> {
  if (revalidate) revalidatePath("/", "layout");
  return { ok: true, data };
}

/** Never sends raw error text to the client: a stable code (lib/tasks/errors.ts) instead. */
function fail(error: unknown): ActionResult<never> {
  if (!(error instanceof z.ZodError)) console.error(error);
  return { ok: false, error: taskErrorCode(error) };
}

async function ownedMeeting(userId: string, id: string) {
  const meeting = await db.query.meetings.findFirst({ where: and(eq(meetings.id, id), eq(meetings.userId, userId)) });
  if (!meeting) throw new Error("not_found");
  return meeting;
}

async function assertProject(userId: string, projectId: string | null | undefined) {
  if (!projectId) return;
  const project = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!project) throw new Error("not_found");
}

/** Person ids for attendee inputs (existing ids must belong to the user; names are find-or-create). */
async function resolveAttendees(userId: string, input: z.infer<typeof attendeeSchema>[]) {
  const givenIds = input.flatMap((a) => ("personId" in a ? [a.personId] : []));
  const owned = givenIds.length
    ? await db
        .select({ id: people.id })
        .from(people)
        .where(and(eq(people.userId, userId), inArray(people.id, givenIds)))
    : [];
  const ids = new Set(owned.map((p) => p.id));
  for (const a of input) if ("name" in a) ids.add(await resolvePersonId(userId, a.name));
  return [...ids];
}

async function attendeesOf(meetingId: string): Promise<MeetingAttendee[]> {
  return db
    .select({ id: people.id, name: people.name })
    .from(meetingPeople)
    .innerJoin(people, eq(people.id, meetingPeople.personId))
    .where(eq(meetingPeople.meetingId, meetingId))
    .orderBy(people.name);
}

// ── Meetings ─────────────────────────────────────────────────────────────────

/** New meeting (defaults: dated today, titled by the client). Returns its id. */
export async function createMeeting(input: z.input<typeof createSchema> = {}): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await getUserContext();
    const data = createSchema.parse(input);
    await assertProject(ctx.userId, data.projectId);
    const [meeting] = await db
      .insert(meetings)
      .values({
        userId: ctx.userId,
        title: data.title ?? "Meeting",
        date: data.date ?? ctx.today,
        projectId: data.projectId ?? null,
      })
      .returning({ id: meetings.id });
    if (data.attendees?.length) {
      const ids = await resolveAttendees(ctx.userId, data.attendees);
      if (ids.length) await db.insert(meetingPeople).values(ids.map((personId) => ({ meetingId: meeting!.id, personId })));
    }
    return ok({ id: meeting!.id });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Update title, date, project and/or notes. Notes-only saves (autosave) skip revalidation:
 * the editor already holds the text, and re-rendering the page on every keystroke pause is wasteful.
 */
export async function updateMeeting(id: string, patch: UpdateMeetingInput): Promise<ActionResult<{ updatedAt: Date }>> {
  try {
    const ctx = await getUserContext();
    await ownedMeeting(ctx.userId, id);
    const data = updateSchema.parse(patch);
    if (Object.keys(data).length === 0) return ok({ updatedAt: new Date() }, false);
    if (data.projectId) await assertProject(ctx.userId, data.projectId);
    const [row] = await db
      .update(meetings)
      .set(data)
      .where(and(eq(meetings.id, id), eq(meetings.userId, ctx.userId)))
      .returning({ updatedAt: meetings.updatedAt });
    const notesOnly = Object.keys(data).every((k) => k === "notes");
    return ok({ updatedAt: row!.updatedAt }, !notesOnly);
  } catch (e) {
    return fail(e);
  }
}

export type DeletedMeeting = {
  meeting: Meeting;
  personIds: string[];
  /** Tasks made from its notes. */
  taskIds: string[];
  /** Tasks attached to it. */
  attachedTaskIds: string[];
  /** Decisions recorded in its notes. */
  decisionIds: string[];
};

/** Hard delete. Returns everything `restoreMeeting` needs for undo: the meeting and all that pointed to it. */
export async function deleteMeeting(id: string): Promise<ActionResult<DeletedMeeting>> {
  try {
    const ctx = await getUserContext();
    const meeting = await ownedMeeting(ctx.userId, id);
    const [links, linked, attached, recorded] = await Promise.all([
      db.select({ id: meetingPeople.personId }).from(meetingPeople).where(eq(meetingPeople.meetingId, id)),
      db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.userId, ctx.userId), eq(tasks.meetingId, id))),
      db.select({ id: taskMeetings.taskId }).from(taskMeetings).where(eq(taskMeetings.meetingId, id)),
      db
        .select({ id: decisions.id })
        .from(decisions)
        .where(and(eq(decisions.userId, ctx.userId), eq(decisions.meetingId, id))),
    ]);
    await db.delete(meetings).where(eq(meetings.id, id));
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
    return ok({
      meeting,
      personIds: ids(links),
      taskIds: ids(linked),
      attachedTaskIds: ids(attached),
      decisionIds: ids(recorded),
    });
  } catch (e) {
    return fail(e);
  }
}

/** Undo for `deleteMeeting`: the meeting with its summary, attendees, tasks (made from it or attached) and decisions. */
export async function restoreMeeting(deleted: DeletedMeeting): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await getUserContext();
    const data = z
      .object({
        id: z.uuid(),
        title,
        date: isoDate,
        projectId: z.uuid().nullable(),
        notes,
        personIds: z.array(z.uuid()).max(200),
        summary: z.string().max(20_000).nullable(),
        summaryNotesHash: z.string().max(40).nullable(),
        taskIds: z.array(z.uuid()).max(2000),
        attachedTaskIds: z.array(z.uuid()).max(2000),
        decisionIds: z.array(z.uuid()).max(2000),
      })
      .parse({ ...deleted.meeting, ...deleted });
    await assertProject(ctx.userId, data.projectId).catch(() => (data.projectId = null));
    const personIds = await resolveAttendees(
      ctx.userId,
      data.personIds.map((personId) => ({ personId })),
    );
    const { id, title: name, date, projectId, notes: text, summary, summaryNotesHash } = data;
    await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(meetings)
        .values({ id, userId: ctx.userId, title: name, date, projectId, notes: text, summary, summaryNotesHash })
        .onConflictDoNothing()
        .returning({ id: meetings.id });
      if (!created) {
        // Already restored (undo pressed twice): fine for one's own meeting, never for someone else's.
        const [own] = await tx.select({ id: meetings.id }).from(meetings).where(and(eq(meetings.id, id), eq(meetings.userId, ctx.userId)));
        if (!own) throw new Error("not_found");
      }
      if (personIds.length) {
        await tx.insert(meetingPeople).values(personIds.map((personId) => ({ meetingId: id, personId }))).onConflictDoNothing();
      }
      if (data.taskIds.length) {
        await tx
          .update(tasks)
          .set({ meetingId: id })
          .where(and(eq(tasks.userId, ctx.userId), inArray(tasks.id, data.taskIds)));
      }
      if (data.attachedTaskIds.length) {
        // Only the user's own tasks, and only those that still exist.
        const own = await tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(eq(tasks.userId, ctx.userId), inArray(tasks.id, data.attachedTaskIds)));
        if (own.length) await tx.insert(taskMeetings).values(own.map((t) => ({ taskId: t.id, meetingId: id }))).onConflictDoNothing();
      }
      if (data.decisionIds.length) {
        await tx
          .update(decisions)
          .set({ meetingId: id })
          .where(and(eq(decisions.userId, ctx.userId), inArray(decisions.id, data.decisionIds)));
      }
    });
    return ok({ id: data.id });
  } catch (e) {
    return fail(e);
  }
}

/** Replace the attendees. Inputs are person ids or names (find-or-create). Returns the new list. */
export async function setAttendees(meetingId: string, attendees: AttendeeInput[]): Promise<ActionResult<MeetingAttendee[]>> {
  try {
    const ctx = await getUserContext();
    await ownedMeeting(ctx.userId, meetingId);
    const ids = await resolveAttendees(ctx.userId, z.array(attendeeSchema).max(50).parse(attendees));
    await db.transaction(async (tx) => {
      await tx.delete(meetingPeople).where(eq(meetingPeople.meetingId, meetingId));
      if (ids.length) await tx.insert(meetingPeople).values(ids.map((personId) => ({ meetingId, personId })));
    });
    return ok(await attendeesOf(meetingId));
  } catch (e) {
    return fail(e);
  }
}

// ── Line → task ──────────────────────────────────────────────────────────────

/**
 * Turns one line of the notes into a task linked to the meeting. The task inherits the meeting's
 * project and lands in the Inbox; `@name` mentions link people (matched against existing people,
 * attendees first, else created), `@waiting:name` / `wait @name` mark them as waiting on.
 * Pass `options.notes` (with the line marked) to save the notes in the same round trip.
 */
export async function lineToTask(
  meetingId: string,
  line: string,
  options: LineToTaskOptions = {},
): Promise<ActionResult<Task>> {
  try {
    const ctx = await getUserContext();
    const meeting = await ownedMeeting(ctx.userId, meetingId);
    const opts = lineOptionsSchema.parse(options);
    const parsed = parseActionLine(z.string().max(2000).parse(line));
    if (!parsed.title) return { ok: false, error: "empty" };

    const links: { personId: string; role: "related" | "waiting_on" }[] = [];
    const mentions = [
      ...(opts.linkMentions ? parsed.mentions : []),
      ...(opts.waitingOn ?? []).map((name) => ({ name, role: "waiting_on" as const })),
    ];
    if (mentions.length) {
      const [everyone, attending] = await Promise.all([
        getPeopleOptions(ctx),
        db.select({ id: meetingPeople.personId }).from(meetingPeople).where(eq(meetingPeople.meetingId, meetingId)),
      ]);
      const attendeeIds = new Set(attending.map((a) => a.id));
      for (const mention of mentions) {
        const personId = matchPerson(mention.name, everyone, attendeeIds)?.id ?? (await resolvePersonId(ctx.userId, mention.name));
        const existing = links.find((l) => l.personId === personId);
        if (existing) existing.role = mention.role === "waiting_on" ? "waiting_on" : existing.role;
        else links.push({ personId, role: mention.role });
      }
    }

    const res = await createTask({
      title: parsed.title,
      meetingId,
      projectId: meeting.projectId,
      placement: { kind: "inbox" },
      people: links,
    });
    if (!res.ok) return res;
    if (opts.notes !== undefined) {
      await db
        .update(meetings)
        .set({ notes: opts.notes })
        .where(and(eq(meetings.id, meetingId), eq(meetings.userId, ctx.userId)));
    }
    return ok(res.data);
  } catch (e) {
    return fail(e);
  }
}

export type RecordedDecision = { id: string; title: string; project: { id: string; name: string } };

/**
 * Records a `!decision` line as an accepted decision on the meeting's project (dated the meeting's
 * day, linked to the meeting). A meeting without a project answers `no_project`; pass `projectId`
 * (the user's pick) to file the meeting under that project and record it there. Pass
 * `options.notes` (with the line marked) to save the notes in the same round trip.
 * Undo: `deleteDecision` from the projects feature.
 */
export async function lineToDecision(
  meetingId: string,
  line: string,
  options: { notes?: string; projectId?: string } = {},
): Promise<ActionResult<RecordedDecision>> {
  try {
    const ctx = await getUserContext();
    const meeting = await ownedMeeting(ctx.userId, meetingId);
    const opts = z.object({ notes: notes.optional(), projectId: z.uuid().optional() }).parse(options);
    const text = parseDecisionLine(z.string().max(2000).parse(line)).slice(0, 300);
    if (!text) return { ok: false, error: "empty" };

    const projectId = meeting.projectId ?? opts.projectId;
    if (!projectId) return { ok: false, error: "no_project" };
    const project = await db.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, ctx.userId)),
      columns: { id: true, name: true },
    });
    if (!project) throw new Error("not_found");

    const [row] = await db
      .insert(decisions)
      .values({
        userId: ctx.userId,
        projectId: project.id,
        meetingId: meeting.id,
        title: text,
        status: "accepted",
        decidedAt: meeting.date,
      })
      .returning({ id: decisions.id, title: decisions.title });

    const patch: Partial<Pick<Meeting, "notes" | "projectId">> = {};
    if (opts.notes !== undefined) patch.notes = opts.notes;
    if (!meeting.projectId) patch.projectId = project.id;
    if (Object.keys(patch).length > 0) {
      await db
        .update(meetings)
        .set(patch)
        .where(and(eq(meetings.id, meetingId), eq(meetings.userId, ctx.userId)));
    }
    return ok({ id: row!.id, title: row!.title, project });
  } catch (e) {
    return fail(e);
  }
}

// ── Read-only loaders (client stores, pickers) ───────────────────────────────

export type MeetingOptions = { people: PersonOption[]; projects: ProjectOption[] };

/** People and open projects for the attendee and project pickers. */
export async function loadMeetingOptions(): Promise<MeetingOptions> {
  const ctx = await getUserContext();
  const [peopleRows, projectRows] = await Promise.all([getPeopleOptions(ctx), getProjectOptions(ctx)]);
  return { people: peopleRows, projects: projectRows };
}

export type RecentMeeting = { id: string; title: string; date: string };

/** Recent meetings for palette commands, plus today's date in the user's timezone. */
export async function loadRecentMeetings(): Promise<{ today: string; meetings: RecentMeeting[] }> {
  const ctx = await getUserContext();
  return { today: ctx.today, meetings: await getRecentMeetings(ctx) };
}

// ── AI (the user's own Anthropic key) ────────────────────────────────────────

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Everything Claude needs to know about a meeting. `notesNow` is the editor's latest text (may be unsaved). */
async function meetingContext(meetingId: string, notesNow: string | undefined, withTasks: boolean) {
  const ctx = await getUserContext();
  const meeting = await ownedMeeting(ctx.userId, meetingId);
  const [attendees, project, known, existing] = await Promise.all([
    attendeesOf(meetingId),
    meeting.projectId
      ? db.query.projects.findFirst({ where: and(eq(projects.id, meeting.projectId), eq(projects.userId, ctx.userId)) })
      : null,
    db.select({ name: people.name }).from(people).where(eq(people.userId, ctx.userId)),
    withTasks
      ? db
          .select({ title: tasks.title })
          .from(tasks)
          .where(and(eq(tasks.userId, ctx.userId), eq(tasks.meetingId, meetingId)))
      : [],
  ]);
  const notes = (typeof notesNow === "string" ? notesNow : meeting.notes).slice(0, 200_000);
  return {
    ctx,
    meeting,
    ai: await getAiConfig(ctx.userId),
    prompt: {
      title: meeting.title,
      date: meeting.date,
      today: ctx.today,
      project: project?.name ?? null,
      attendees: attendees.map((a) => a.name),
      people: known.map((p) => p.name),
      notes,
      ...(withTasks && { existingTasks: existing.map((t) => t.title) }),
    },
  };
}

/** Summarizes the notes with Claude and saves the summary on the meeting. */
export async function summarizeMeeting(
  meetingId: string,
  notesNow?: string,
  labels: { decisions: string; open: string } = { decisions: "Decisions", open: "Open questions" },
): Promise<AiResult<{ summary: string; notesHash: string }>> {
  const { ctx, ai, prompt } = await meetingContext(meetingId, notesNow, false);
  if (!ai.apiKey) return { ok: false, error: "no_key" };
  if (!prompt.notes.trim()) return { ok: false, error: "empty" };
  const result = await askClaude({
    apiKey: ai.apiKey,
    model: ai.meetingsModel,
    effort: "medium",
    system: MEETING_SYSTEM,
    prompt: meetingPrompt("summary", prompt),
    schema: summarySchema,
  });
  if (!result.ok) return result;
  const summary = summaryMarkdown(result.data, {
    decisions: labels.decisions.slice(0, 60),
    open: labels.open.slice(0, 60),
  }).slice(0, 20_000);
  const notesHash = notesFingerprint(prompt.notes);
  await db
    .update(meetings)
    .set({ summary, summaryNotesHash: notesHash })
    .where(and(eq(meetings.id, meetingId), eq(meetings.userId, ctx.userId)));
  revalidatePath("/", "layout");
  return { ok: true, data: { summary, notesHash } };
}

/** Sets or clears the saved summary (used for "Remove" and its undo). */
export async function setMeetingSummary(
  meetingId: string,
  summary: string | null,
  notesHash: string | null = null,
): Promise<ActionResult> {
  try {
    const ctx = await getUserContext();
    const value = summary === null ? null : z.string().max(20_000).parse(summary);
    const hash = value === null ? null : z.string().max(40).nullable().parse(notesHash);
    await ownedMeeting(ctx.userId, meetingId);
    await db
      .update(meetings)
      .set({ summary: value, summaryNotesHash: hash })
      .where(and(eq(meetings.id, meetingId), eq(meetings.userId, ctx.userId)));
    return ok(null);
  } catch (error) {
    return fail(error);
  }
}

/** Asks Claude for action items in the notes. Creates nothing; the user picks which to add. */
export async function suggestActionItems(meetingId: string, notesNow?: string): Promise<AiResult<ActionItemSuggestion[]>> {
  const { ai, prompt } = await meetingContext(meetingId, notesNow, true);
  if (!ai.apiKey) return { ok: false, error: "no_key" };
  if (!prompt.notes.trim()) return { ok: false, error: "empty" };
  const result = await askClaude({
    apiKey: ai.apiKey,
    model: ai.meetingsModel,
    effort: "medium",
    system: MEETING_SYSTEM,
    prompt: meetingPrompt("actions", prompt),
    schema: actionItemsSchema,
  });
  if (!result.ok) return result;
  const names = new Map([...prompt.attendees, ...prompt.people].map((n) => [n.toLowerCase(), n]));
  const items = result.data.items
    .filter((i) => i.title.trim())
    .slice(0, 30)
    .map((i) => ({
      title: i.title.trim().slice(0, 500),
      notes: i.notes?.trim().slice(0, 2000) || null,
      owner: i.owner?.trim() ? (names.get(i.owner.trim().toLowerCase()) ?? i.owner.trim().slice(0, 120)) : null,
      dueDate: i.dueDate && ISO_DAY.test(i.dueDate) && !Number.isNaN(Date.parse(i.dueDate)) ? i.dueDate : null,
    }));
  return { ok: true, data: items };
}

/** Meetings of a task (origin + attached) for the task detail field. */
export async function loadTaskMeetings(taskId: string): Promise<ActionResult<{ today: string; meetings: TaskMeeting[] }>> {
  try {
    const ctx = await getUserContext();
    return ok({ today: ctx.today, meetings: await getTaskMeetings(ctx, z.uuid().parse(taskId)) }, false);
  } catch (e) {
    return fail(e);
  }
}

/** Newest meetings for the "Attach to meeting" picker (the picker searches these by title). */
export async function loadMeetingChoices(): Promise<ActionResult<{ id: string; title: string; date: string }[]>> {
  try {
    const ctx = await getUserContext();
    return ok(await getRecentMeetings(ctx, 300), false);
  } catch (e) {
    return fail(e);
  }
}
