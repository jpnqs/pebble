"use client";

import { useEffect, useMemo } from "react";
import { openQuickAdd, registerViewDefaults, type QuickAddDefaults } from "./store";

export { openQuickAdd, closeQuickAdd, type QuickAddDefaults, type QuickAddOptions } from "./store";

/**
 * Returns a stable `() => void` that opens quick add. Arguments are ignored on purpose, so it can be
 * passed straight to `onClick` / hotkey handlers. Use `openQuickAdd(prefill, defaults)` for more control.
 */
export function useQuickAdd(): () => void {
  return openWithoutArgs;
}

function openWithoutArgs() {
  openQuickAdd();
}

/**
 * Context defaults for quick add opened while this component is mounted.
 *
 * Call it from a view so tasks captured there land in that view:
 *   useQuickAddDefaults({ placement: { kind: "today" } });            // Today page
 *   useQuickAddDefaults({ projectId: project.id, projectName: project.name }); // project page
 *
 * Parsed tokens always win (typing `tomorrow` on Today schedules tomorrow, `#other` picks another
 * project). The most recently mounted caller wins; defaults are removed on unmount.
 * Pass a stable value or an inline literal: it is compared by content.
 */
export function useQuickAddDefaults(defaults: QuickAddDefaults) {
  const key = JSON.stringify(defaults);
  const stable = useMemo(() => JSON.parse(key) as QuickAddDefaults, [key]);
  useEffect(() => registerViewDefaults(stable), [stable]);
}
