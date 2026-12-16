import "server-only";

/**
 * Loads and changes Pebble's progress. Every change runs in one transaction with the row locked:
 * first tasks and projects finished since the last visit are rewarded (once each, via
 * `pebble_rewards`), then the change itself, then achievements are settled. Server-only: these take
 * a user context and are called from `features/pebble/actions.ts`.
 */
import { and, asc, eq, gt, gte, isNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { dailyLogs, pebbleProgress, pebbleRewards, projects, tasks, type PebbleProgressRow } from "@/db/schema";
import {
  EMPTY_STATS,
  NEW_PEBBLE,
  rewardProject,
  rewardTask,
  settle,
  toView,
  type PebbleEvents,
  type PebbleState,
  type PebbleView,
} from "@/features/pebble/lib/progress";
import type { Outfit } from "@/features/pebble/lib/items";
import { levelOf } from "@/features/pebble/lib/levels";
import { NO_STREAK } from "@/features/pebble/lib/streak";
import { nowTimeIn, todayIn } from "@/lib/dates";
import type { UserContext } from "@/server/context";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Most finished tasks rewarded per visit (the rest follow next time). */
const SYNC_LIMIT = 300;

const toState = (row: PebbleProgressRow, restDays: string[] = []): PebbleState => ({
  xp: row.xp,
  treats: row.treats,
  bestCatch: row.bestCatch,
  playXp: { day: row.playDay, xp: row.playXp },
  streak: row.streak ?? NO_STREAK,
  outfit: row.outfit ?? {},
  tricks: row.tricks ?? {},
  achievements: row.achievements ?? {},
  stats: { ...EMPTY_STATS, ...row.stats },
  restDays,
});

const toRow = (s: PebbleState) => ({
  xp: s.xp,
  treats: s.treats,
  bestCatch: s.bestCatch,
  playDay: s.playXp.day,
  playXp: s.playXp.xp,
  streak: s.streak,
  outfit: s.outfit,
  tricks: s.tricks,
  achievements: s.achievements,
  stats: s.stats,
});

async function lockRow(tx: Tx, userId: string): Promise<PebbleProgressRow> {
  await tx
    .insert(pebbleProgress)
    .values({ userId, ...toRow(NEW_PEBBLE) })
    .onConflictDoNothing();
  const [row] = await tx.select().from(pebbleProgress).where(eq(pebbleProgress.userId, userId)).for("update");
  return row!;
}

/**
 * Days checked in as rough or low (mood 1–2) since the streak's last active day: they pause the
 * streak. Only the dates are read; the mood itself never leaves this query.
 */
async function restDaysSince(tx: Tx, ctx: UserContext, last: string | null): Promise<string[]> {
  if (!last) return [];
  const rows = await tx
    .select({ date: dailyLogs.date })
    .from(dailyLogs)
    .where(and(eq(dailyLogs.userId, ctx.userId), gt(dailyLogs.date, last), lte(dailyLogs.date, ctx.today), lte(dailyLogs.mood, 2)))
    .limit(400);
  return rows.map((r) => r.date);
}

/** Rewards tasks and projects finished since the last visit. */
async function syncRewards(tx: Tx, ctx: UserContext, row: PebbleProgressRow, state: PebbleState): Promise<PebbleState> {
  const tz = ctx.settings.timezone;
  const doneTasks = await tx
    .select({ id: tasks.id, completedAt: tasks.completedAt, focusDate: tasks.focusDate })
    .from(tasks)
    .leftJoin(
      pebbleRewards,
      and(eq(pebbleRewards.userId, tasks.userId), eq(pebbleRewards.kind, "task"), eq(pebbleRewards.refId, tasks.id)),
    )
    .where(
      and(
        eq(tasks.userId, ctx.userId),
        eq(tasks.status, "done"),
        isNull(tasks.parentId),
        gte(tasks.completedAt, row.startedAt),
        isNull(pebbleRewards.refId),
      ),
    )
    .orderBy(asc(tasks.completedAt))
    .limit(SYNC_LIMIT);
  const doneProjects = await tx
    .select({ id: projects.id, updatedAt: projects.updatedAt })
    .from(projects)
    .leftJoin(
      pebbleRewards,
      and(eq(pebbleRewards.userId, projects.userId), eq(pebbleRewards.kind, "project"), eq(pebbleRewards.refId, projects.id)),
    )
    .where(and(eq(projects.userId, ctx.userId), eq(projects.status, "done"), gte(projects.updatedAt, row.startedAt), isNull(pebbleRewards.refId)));
  if (doneTasks.length === 0 && doneProjects.length === 0) return state;

  await tx
    .insert(pebbleRewards)
    .values([
      ...doneTasks.map((t) => ({ userId: ctx.userId, kind: "task", refId: t.id })),
      ...doneProjects.map((p) => ({ userId: ctx.userId, kind: "project", refId: p.id })),
    ])
    .onConflictDoNothing();
  let next = state;
  for (const t of doneTasks) {
    const at = t.completedAt!;
    next = rewardTask(next, { focusDate: t.focusDate, doneDay: todayIn(tz, at), hour: Number(nowTimeIn(tz, at).slice(0, 2)) });
  }
  for (const p of doneProjects) next = rewardProject(next, todayIn(tz, p.updatedAt));
  return next;
}

export type PebbleResult = { progress: PebbleView; events: PebbleEvents };

/**
 * Syncs rewards, applies `change` (null = refused, e.g. no treats left) and saves. Returns null when
 * the change was refused.
 */
export async function changePebble(
  ctx: UserContext,
  change: (state: PebbleState) => PebbleState | null = (s) => s,
): Promise<PebbleResult | null> {
  return db.transaction(async (tx) => {
    const row = await lockRow(tx, ctx.userId);
    const before = toState(row, await restDaysSince(tx, ctx, row.streak?.last ?? null));
    const synced = await syncRewards(tx, ctx, row, before);
    const changed = change(synced);
    if (!changed) {
      if (synced !== before) await saveSettled(tx, ctx, before, synced);
      return null;
    }
    return saveSettled(tx, ctx, before, changed);
  });
}

async function saveSettled(tx: Tx, ctx: UserContext, before: PebbleState, after: PebbleState): Promise<PebbleResult> {
  const { state, events } = settle(before, after, ctx.today);
  await tx.update(pebbleProgress).set(toRow(state)).where(eq(pebbleProgress.userId, ctx.userId));
  return { progress: toView(state, ctx.today), events };
}

/** What Pebble wears, without syncing anything (for the mascot everywhere in the app). */
export async function readOutfit(userId: string): Promise<{ outfit: Outfit; level: number; achievements: Record<string, string> } | null> {
  const [row] = await db
    .select({ outfit: pebbleProgress.outfit, xp: pebbleProgress.xp, achievements: pebbleProgress.achievements })
    .from(pebbleProgress)
    .where(eq(pebbleProgress.userId, userId));
  if (!row) return null;
  return { outfit: row.outfit, level: levelOf(row.xp).level, achievements: row.achievements };
}
