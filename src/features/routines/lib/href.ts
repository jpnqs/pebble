/**
 * Links that start a routine. Pure: unit-tested in href.test.ts.
 *
 * The runner returns to where a routine was started (pausing, and Breathe when it ends) for the
 * places it knows; from anywhere else it falls back to Today (see RETURN_TO in runner-page.tsx).
 */

/** Sections the runner can return to (the first path segment). */
export const RETURN_SECTIONS = ["routines", "today", "inbox", "week"] as const;

/** "/routines/run/<key>", with `?from=` when started from a section the runner can return to. */
export function runHref(key: string, pathname?: string | null): string {
  const section = pathname?.split("/")[1] ?? "";
  const from = (RETURN_SECTIONS as readonly string[]).includes(section) ? `?from=${section}` : "";
  return `/routines/run/${key}${from}`;
}
