/**
 * Quick add recents: `↑` in an empty field brings back the last entries (per device), `↓` goes
 * back towards the empty field. Pure list/step rules are tested in recents.test.ts; storage is a
 * thin localStorage wrapper.
 */
export const RECENTS_MAX = 10;
const STORAGE_KEY = "pebble:quick-add-recents";

/** `entry` first, without an older copy of it, at most `max` long. Blank entries are ignored. */
export function rememberEntry(list: readonly string[], entry: string, max = RECENTS_MAX): string[] {
  const value = entry.trim();
  if (!value) return [...list];
  return [value, ...list.filter((x) => x !== value)].slice(0, max);
}

/** Reads a stored list, dropping anything that isn't a non-empty string. */
export function parseRecents(raw: string | null, max = RECENTS_MAX): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter((x): x is string => typeof x === "string" && x.trim() !== "").slice(0, max);
  } catch {
    return [];
  }
}

/**
 * Where `↑` (dir 1, older) or `↓` (dir -1, newer) goes from `index` (-1 = the field's own, empty
 * text). Returns null when the key should do its usual thing instead: the field holds something
 * other than the recalled entry (typed or edited), or there is nothing further that way.
 */
export function recallStep(text: string, index: number, recents: readonly string[], dir: 1 | -1): number | null {
  const showing = index >= 0 ? recents[index] : "";
  if (showing === undefined || text !== showing) return null;
  const next = index + dir;
  if (next < -1 || next >= recents.length) return null;
  return next;
}

export function loadRecents(): string[] {
  try {
    return parseRecents(localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

/** Remembers an added entry on this device; returns the new list. */
export function saveRecent(entry: string): string[] {
  const next = rememberEntry(loadRecents(), entry);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {}
  return next;
}
