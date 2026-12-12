"use server";

/**
 * Pebble Mode actions. Each one syncs rewards for finished tasks first, so the result is always
 * current, and returns the new progress plus what to celebrate. Scoped to the signed-in user.
 */
import { z } from "zod";
import { getUserContext } from "@/server/context";
import { changePebble, readOutfit, type PebbleResult } from "@/server/pebble/progress";
import { cleanOutfit, SLOTS, type Outfit } from "./lib/items";
import { feed, practice, recordRally, wear } from "./lib/progress";
import { TRICKS } from "./lib/tricks";

export type PebbleActionResult = { ok: true; data: PebbleResult } | { ok: false; error: "refused" | "failed" };

async function run(change?: Parameters<typeof changePebble>[1]): Promise<PebbleActionResult> {
  try {
    const ctx = await getUserContext();
    const data = await changePebble(ctx, change);
    return data ? { ok: true, data } : { ok: false, error: "refused" };
  } catch (e) {
    console.error("[pebble]", e);
    return { ok: false, error: "failed" };
  }
}

/** Progress for Pebble Mode (rewards finished tasks since the last visit). */
export async function getPebble() {
  return run();
}

const rally = z.number().int().min(1).max(500);
/** A run of catches in a row ended (or Pebble Mode closed mid-run). */
export async function recordCatches(catches: number) {
  const n = rally.safeParse(catches);
  if (!n.success) return { ok: false, error: "refused" } as const;
  const ctx = await getUserContext();
  return run((s) => recordRally(s, n.data, ctx.today));
}

export async function feedTreat() {
  const ctx = await getUserContext();
  return run((s) => feed(s, ctx.today));
}

const trickId = z.enum(TRICKS.map((t) => t.id) as [string, ...string[]]);
export async function practiceTrick(trick: string) {
  const t = trickId.safeParse(trick);
  if (!t.success) return { ok: false, error: "refused" } as const;
  const ctx = await getUserContext();
  return run((s) => practice(s, t.data as (typeof TRICKS)[number]["id"], ctx.today));
}

const slot = z.enum(SLOTS);
export async function wearItem(slotName: string, itemId: string | null) {
  const s = slot.safeParse(slotName);
  if (!s.success || (itemId !== null && typeof itemId !== "string")) return { ok: false, error: "refused" } as const;
  return run((state) => wear(state, s.data, itemId));
}

/** What Pebble wears, for the mascot in the rest of the app (no syncing, no game data). */
export async function getOutfit(): Promise<Outfit> {
  try {
    const ctx = await getUserContext();
    const saved = await readOutfit(ctx.userId);
    return saved ? cleanOutfit(saved.outfit, saved.level, saved.achievements) : {};
  } catch {
    return {};
  }
}
