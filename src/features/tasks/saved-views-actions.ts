"use server";

/**
 * Saved All tasks views (`user_settings.saved_views`). Scoped to the signed-in user; every list is
 * normalized before it's stored, so the client can only ever save well-formed views.
 */
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { userSettings } from "@/db/schema";
import { MAX_SAVED_VIEWS, normalizeSavedViews, type SavedView } from "@/lib/tasks/saved-views";
import { getUserContext } from "@/server/context";

export async function listSavedViews(): Promise<SavedView[]> {
  const ctx = await getUserContext();
  return normalizeSavedViews(ctx.settings.savedViews);
}

/** Replaces the list (save, rename, delete and their undo all send the whole list). */
export async function saveSavedViews(
  views: SavedView[],
): Promise<{ ok: true; data: SavedView[] } | { ok: false; error: "invalid" | "unknown" }> {
  if (!Array.isArray(views) || views.length > MAX_SAVED_VIEWS) return { ok: false, error: "invalid" };
  const next = normalizeSavedViews(views);
  try {
    const { userId } = await getUserContext();
    await db.update(userSettings).set({ savedViews: next }).where(eq(userSettings.userId, userId));
  } catch (e) {
    console.error(e);
    return { ok: false, error: "unknown" };
  }
  revalidatePath("/tasks");
  return { ok: true, data: next };
}
