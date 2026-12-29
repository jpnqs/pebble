import { ALL_NAV } from "./nav";

/**
 * Global shortcut map. Single source of truth for the help dialog and palette hints;
 * the handlers are bound in `GlobalHotkeys`. Keep PLAN.md / AGENTS.md in sync when adding keys.
 */
export const SHORTCUTS = {
  palette: "mod+k",
  quickAdd: "q",
  quickAddAlt: "n",
  help: "?",
  itemMenu: "shift+f10",
  focusMode: "z",
  voiceAdd: "v",
  buddyChat: "b",
  pebbleMode: "shift+p",
  breathe: "shift+b",
  focusSession: "shift+f",
  moodCheckIn: "shift+m",
} as const;

export const goToShortcut = (goKey: string) => `g ${goKey}`;

export const NAV_SHORTCUTS = ALL_NAV.filter((n) => n.goKey).map((n) => ({
  key: n.key,
  href: n.href,
  keys: goToShortcut(n.goKey!),
}));
