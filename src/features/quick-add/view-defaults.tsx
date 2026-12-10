"use client";

import { useQuickAddDefaults, type QuickAddDefaults } from "./use-quick-add";

/**
 * Drop into a server-rendered page to set where quick add puts tasks while that page is open,
 * e.g. `<QuickAddViewDefaults defaults={{ placement: { kind: "today" } }} />`.
 */
export function QuickAddViewDefaults({ defaults }: { defaults: QuickAddDefaults }) {
  useQuickAddDefaults(defaults);
  return null;
}
