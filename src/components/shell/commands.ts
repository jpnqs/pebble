import type { LucideIcon } from "lucide-react";

/** Palette groups, rendered in this order. */
export const COMMAND_GROUPS = ["create", "actions", "routines", "navigation", "preferences"] as const;
export type CommandGroup = (typeof COMMAND_GROUPS)[number];

/**
 * A command in the Ctrl/⌘ K palette. Features contribute commands from
 * `src/features/<feature>/commands.ts` via a `use<Feature>Commands()` hook.
 */
export type PaletteCommand = {
  id: string;
  group: CommandGroup;
  label: string;
  icon: LucideIcon;
  /** Extra search terms. */
  keywords?: string[];
  /** Hotkey hint in `useHotkeys` syntax, display only. */
  shortcut?: string;
  run: () => unknown;
};
