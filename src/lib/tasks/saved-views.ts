/**
 * Saved All tasks views: a name for a filter query string, kept in `user_settings.saved_views`.
 * Always read through `normalizeSavedViews()` (pure, tested in saved-views.test.ts): stored data
 * may be old or hand-edited, so anything odd is dropped rather than trusted.
 */
import { parseFilters, serializeFilters } from "./filters";

export type SavedView = { id: string; name: string; query: string };

export const MAX_SAVED_VIEWS = 20;
export const VIEW_NAME_MAX = 60;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

/** A query string in its canonical form (unknown keys and invalid values dropped, no leading "?"). */
export function canonicalQuery(query: string) {
  return serializeFilters(parseFilters(new URLSearchParams(query.replace(/^\?/, "").slice(0, 4000)))).toString();
}

export function cleanViewName(name: string) {
  return name.replace(/\s+/g, " ").trim().slice(0, VIEW_NAME_MAX);
}

export function normalizeSavedViews(raw: unknown): SavedView[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedView[] = [];
  for (const item of raw) {
    if (out.length >= MAX_SAVED_VIEWS) break;
    if (!item || typeof item !== "object") continue;
    const { id, name, query } = item as Record<string, unknown>;
    if (typeof id !== "string" || !ID_PATTERN.test(id) || out.some((v) => v.id === id)) continue;
    if (typeof name !== "string" || typeof query !== "string") continue;
    const clean = cleanViewName(name);
    if (!clean) continue;
    out.push({ id, name: clean, query: canonicalQuery(query) });
  }
  return out;
}

/** Where a saved view opens (commas kept readable, like `filtersToQuery`). */
export function savedViewHref(view: Pick<SavedView, "query">) {
  return view.query ? `/tasks?${view.query.replace(/%2C/gi, ",")}` : "/tasks";
}

/** The saved view showing exactly `query`, if any. */
export function viewForQuery(views: readonly SavedView[], query: string) {
  const canonical = canonicalQuery(query);
  return views.find((v) => v.query === canonical) ?? null;
}

export function addView(views: readonly SavedView[], view: SavedView): SavedView[] {
  return normalizeSavedViews([...views.filter((v) => v.id !== view.id), view]);
}

export function renameView(views: readonly SavedView[], id: string, name: string): SavedView[] {
  const clean = cleanViewName(name);
  if (!clean) return [...views];
  return views.map((v) => (v.id === id ? { ...v, name: clean } : v));
}

export function removeView(views: readonly SavedView[], id: string): SavedView[] {
  return views.filter((v) => v.id !== id);
}

/** Puts a removed view back where it was (undo). */
export function restoreView(views: readonly SavedView[], view: SavedView, index: number): SavedView[] {
  const rest = views.filter((v) => v.id !== view.id);
  const at = Math.min(Math.max(index, 0), rest.length);
  return normalizeSavedViews([...rest.slice(0, at), view, ...rest.slice(at)]);
}
