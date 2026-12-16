"use server";

/**
 * People mutations and the read-only options list for client pickers. Every export is a public
 * endpoint: all of them resolve the user via getUserContext() and only touch that user's rows.
 * Task rows themselves are written by `@/server/tasks/actions`; here we only touch `people` and
 * the `task_people` links.
 */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { taskErrorCode } from "@/lib/tasks/errors";
import { linkStartedAt } from "@/lib/tasks/links";
import { db } from "@/db";
import { people, taskPeople, tasks, type Person } from "@/db/schema";
import { nudgeSchema } from "@/features/tasks/lib/ai";
import type { AiResult } from "@/lib/ai/models";
import { askClaude } from "@/server/ai/claude";
import { getAiConfig } from "@/server/ai/config";
import { getUserContext } from "@/server/context";
import { BATCH_NUDGE_MAX, BATCH_NUDGE_SYSTEM, batchNudgePrompt } from "./lib/batch-nudge";

export type PeopleActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const name = z.string().trim().min(1).max(120);

const personInput = z.object({
  name,
  team: z.string().trim().max(120).nullish(),
  isTeam: z.boolean().optional(),
  notes: z.string().max(50_000).optional(),
});
export type PersonInput = z.input<typeof personInput>;

const personPatch = personInput.partial();
export type PersonPatch = z.input<typeof personPatch>;

function done<T>(data: T): PeopleActionResult<T> {
  revalidatePath("/", "layout");
  return { ok: true, data };
}

/** Never sends raw error text to the client: a stable code (lib/tasks/errors.ts) instead. */
function fail(error: unknown): PeopleActionResult<never> {
  if (!(error instanceof z.ZodError)) console.error(error);
  return { ok: false, error: taskErrorCode(error) };
}

async function ownedPerson(userId: string, id: string) {
  const person = await db.query.people.findFirst({ where: and(eq(people.id, id), eq(people.userId, userId)) });
  if (!person) throw new Error("not_found");
  return person;
}

async function ownedTaskId(userId: string, id: string) {
  const [row] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
    .limit(1);
  if (!row) throw new Error("not_found");
  return row.id;
}

const blankToNull = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

// ── People ───────────────────────────────────────────────────────────────────

export async function createPerson(input: PersonInput): Promise<PeopleActionResult<Person>> {
  try {
    const ctx = await getUserContext();
    const data = personInput.parse(input);
    const [person] = await db
      .insert(people)
      .values({
        userId: ctx.userId,
        name: data.name,
        team: blankToNull(data.team),
        isTeam: data.isTeam ?? false,
        notes: data.notes ?? "",
      })
      .returning();
    return done(person!);
  } catch (e) {
    return fail(e);
  }
}

export async function updatePerson(id: string, patch: PersonPatch): Promise<PeopleActionResult<Person>> {
  try {
    const ctx = await getUserContext();
    await ownedPerson(ctx.userId, z.uuid().parse(id));
    const data = personPatch.parse(patch);
    const set = { ...data, ...("team" in data ? { team: blankToNull(data.team) } : {}) };
    const [person] = await db.update(people).set(set).where(eq(people.id, id)).returning();
    return done(person!);
  } catch (e) {
    return fail(e);
  }
}

export type DeletedPerson = {
  person: Person;
  links: { taskId: string; role: "related" | "waiting_on"; followUpDate: string | null; linkedAt?: string }[];
};

/** Hard delete (links cascade). Returns what is needed to undo via `restorePerson`. */
export async function deletePerson(id: string): Promise<PeopleActionResult<DeletedPerson>> {
  try {
    const ctx = await getUserContext();
    const person = await ownedPerson(ctx.userId, z.uuid().parse(id));
    const links = await db
      .select({ taskId: taskPeople.taskId, role: taskPeople.role, followUpDate: taskPeople.followUpDate, createdAt: taskPeople.createdAt })
      .from(taskPeople)
      .where(eq(taskPeople.personId, id));
    await db.delete(people).where(eq(people.id, id));
    return done({ person, links: links.map(({ createdAt, ...l }) => ({ ...l, linkedAt: createdAt.toISOString() })) });
  } catch (e) {
    return fail(e);
  }
}

const deletedSchema = z.object({
  person: z.object({
    id: z.uuid(),
    name,
    team: z.string().max(120).nullable(),
    isTeam: z.boolean(),
    notes: z.string().max(50_000),
  }),
  links: z
    .array(
      z.object({
        taskId: z.uuid(),
        role: z.enum(["related", "waiting_on"]),
        followUpDate: isoDate.nullable(),
        linkedAt: z.iso.datetime().optional(),
      }),
    )
    .max(5000),
});

/** Undo `deletePerson`: re-creates the person with the same id and re-links tasks that still exist. */
export async function restorePerson(deleted: DeletedPerson): Promise<PeopleActionResult<null>> {
  try {
    const ctx = await getUserContext();
    const { person, links } = deletedSchema.parse(deleted);
    const [restored] = await db
      .insert(people)
      .values({ ...person, userId: ctx.userId })
      .onConflictDoNothing()
      .returning({ id: people.id });
    if (!restored) throw new Error("conflict");
    const ids = links.map((l) => l.taskId);
    const owned = ids.length
      ? new Set(
          (
            await db
              .select({ id: tasks.id })
              .from(tasks)
              .where(and(eq(tasks.userId, ctx.userId), inArray(tasks.id, ids)))
          ).map((r) => r.id),
        )
      : new Set<string>();
    const now = new Date();
    const rows = links
      .filter((l) => owned.has(l.taskId))
      .map(({ linkedAt, ...l }) => ({
        ...l,
        personId: person.id,
        // Undo keeps "waiting since" where it was.
        createdAt: linkStartedAt(undefined, l.role, now, linkedAt ? new Date(linkedAt) : null),
      }));
    if (rows.length) await db.insert(taskPeople).values(rows).onConflictDoNothing();
    return done(null);
  } catch (e) {
    return fail(e);
  }
}

// ── Waiting on ───────────────────────────────────────────────────────────────

/** Set (or clear) the follow-up date of a link. Returns the previous date for undo. */
export async function setFollowUp(
  taskId: string,
  personId: string,
  date: string | null,
): Promise<PeopleActionResult<string | null>> {
  try {
    const ctx = await getUserContext();
    await ownedTaskId(ctx.userId, z.uuid().parse(taskId));
    await ownedPerson(ctx.userId, z.uuid().parse(personId));
    const next = isoDate.nullable().parse(date);
    const where = and(eq(taskPeople.taskId, taskId), eq(taskPeople.personId, personId));
    const [link] = await db.select({ followUpDate: taskPeople.followUpDate }).from(taskPeople).where(where);
    if (!link) throw new Error("not_found");
    await db.update(taskPeople).set({ followUpDate: next }).where(where);
    return done(link.followUpDate);
  } catch (e) {
    return fail(e);
  }
}

/**
 * "Got it": you're no longer waiting on this person for this task, so the waiting-on link is removed
 * (the task stays open; complete it with the task actions if it's finished too).
 * Returns the removed follow-up date and start time so `restoreWaiting` can undo it.
 */
export async function resolveWaiting(
  taskId: string,
  personId: string,
): Promise<PeopleActionResult<{ followUpDate: string | null; linkedAt: string | null }>> {
  try {
    const ctx = await getUserContext();
    await ownedTaskId(ctx.userId, z.uuid().parse(taskId));
    await ownedPerson(ctx.userId, z.uuid().parse(personId));
    const [removed] = await db
      .delete(taskPeople)
      .where(and(eq(taskPeople.taskId, taskId), eq(taskPeople.personId, personId), eq(taskPeople.role, "waiting_on")))
      .returning({ followUpDate: taskPeople.followUpDate, createdAt: taskPeople.createdAt });
    return done({ followUpDate: removed?.followUpDate ?? null, linkedAt: removed?.createdAt.toISOString() ?? null });
  } catch (e) {
    return fail(e);
  }
}

/** Undo `resolveWaiting`: link the person as "waiting on" again, waiting since `linkedAt` when given. */
export async function restoreWaiting(
  taskId: string,
  personId: string,
  followUpDate: string | null,
  linkedAt: string | null = null,
): Promise<PeopleActionResult<null>> {
  try {
    const ctx = await getUserContext();
    await ownedTaskId(ctx.userId, z.uuid().parse(taskId));
    await ownedPerson(ctx.userId, z.uuid().parse(personId));
    const date = isoDate.nullable().parse(followUpDate);
    const restored = linkedAt ? new Date(z.iso.datetime().parse(linkedAt)) : null;
    const where = and(eq(taskPeople.taskId, taskId), eq(taskPeople.personId, personId));
    const [existing] = await db.select({ role: taskPeople.role, createdAt: taskPeople.createdAt }).from(taskPeople).where(where);
    const createdAt = linkStartedAt(existing, "waiting_on", new Date(), restored);
    await db
      .insert(taskPeople)
      .values({ taskId, personId, role: "waiting_on", followUpDate: date, createdAt })
      .onConflictDoUpdate({
        target: [taskPeople.taskId, taskPeople.personId],
        set: { role: "waiting_on", followUpDate: date, createdAt },
      });
    return done(null);
  } catch (e) {
    return fail(e);
  }
}

// ── Read-only ────────────────────────────────────────────────────────────────

export type PersonOption = { id: string; name: string; team: string | null; isTeam: boolean };

/** People for client pickers and palette commands, plus today's date and the due follow-up count. */
export async function listPeopleOptions(): Promise<{ people: PersonOption[]; today: string; dueCount: number }> {
  const ctx = await getUserContext();
  const [list, [due]] = await Promise.all([
    db
      .select({ id: people.id, name: people.name, team: people.team, isTeam: people.isTeam })
      .from(people)
      .where(eq(people.userId, ctx.userId))
      .orderBy(asc(sql`lower(${people.name})`)),
    db
      .select({ count: sql<number>`count(distinct ${tasks.id})::int` })
      .from(taskPeople)
      .innerJoin(tasks, eq(tasks.id, taskPeople.taskId))
      .where(
        and(
          eq(tasks.userId, ctx.userId),
          eq(tasks.status, "open"),
          eq(taskPeople.role, "waiting_on"),
          sql`${taskPeople.followUpDate} <= ${ctx.today}`,
        ),
      ),
  ]);
  return { people: list, today: ctx.today, dueCount: due?.count ?? 0 };
}

// ── AI (the user's own key; model: Settings → "task helpers") ───────────────

/**
 * Drafts one follow-up message to a person about several things you're waiting on from them
 * (one request, titles only). Sends nothing.
 */
export async function draftBatchNudge(
  personId: string,
  taskIds: string[],
  oldestDays: number | null,
): Promise<AiResult<string>> {
  const input = z
    .object({ personId: z.uuid(), taskIds: z.array(z.uuid()).min(1).max(BATCH_NUDGE_MAX) })
    .safeParse({ personId, taskIds });
  if (!input.success) return { ok: false, error: "failed" };
  const ctx = await getUserContext();
  const ai = await getAiConfig(ctx.userId);
  if (!ai.apiKey) return { ok: false, error: "no_key" };

  const [person, rows] = await Promise.all([
    db.query.people.findFirst({
      where: and(eq(people.id, input.data.personId), eq(people.userId, ctx.userId)),
      columns: { name: true },
    }),
    // Only tasks of this user that are really waiting on this person.
    db
      .select({ id: tasks.id, title: tasks.title })
      .from(tasks)
      .innerJoin(taskPeople, and(eq(taskPeople.taskId, tasks.id), eq(taskPeople.personId, input.data.personId)))
      .where(and(eq(tasks.userId, ctx.userId), inArray(tasks.id, input.data.taskIds), eq(taskPeople.role, "waiting_on"))),
  ]);
  if (!person || rows.length === 0) return { ok: false, error: "failed" };
  const titles = input.data.taskIds.flatMap((id) => rows.find((r) => r.id === id)?.title ?? []);

  const result = await askClaude({
    apiKey: ai.apiKey,
    model: ai.tasksModel,
    effort: "low",
    maxTokens: 800,
    system: BATCH_NUDGE_SYSTEM,
    prompt: batchNudgePrompt({
      person: person.name,
      titles,
      oldestDays: typeof oldestDays === "number" ? Math.max(0, Math.min(Math.round(oldestDays), 3650)) : null,
      sender: ctx.user.name?.split(" ")[0] || ctx.user.name || "",
    }),
    schema: nudgeSchema,
  });
  if (!result.ok) return result;
  const message = result.data.message.trim().slice(0, 3000);
  return message ? { ok: true, data: message } : { ok: false, error: "empty" };
}
