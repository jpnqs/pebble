/**
 * Slash commands in the chat field: open a widget without asking the AI (no tokens, no key).
 * Pure and client-safe. The result is a `WidgetSpec` the chat opens through `openWidget()`.
 */
import type { WidgetSpec } from "./widgets/types";

export type SlashCommand = {
  /** What the user types after the slash. */
  name: string;
  /** Hint for an optional argument, shown in the suggestion list. */
  arg?: string;
  build: (arg: string) => WidgetSpec;
};

const days = (arg: string): 7 | 30 => (arg === "30" ? 30 : 7);

export const SLASH_COMMANDS: SlashCommand[] = [
  { name: "today", build: () => ({ kind: "tasks", view: "today" }) },
  { name: "overdue", build: () => ({ kind: "tasks", view: "overdue" }) },
  { name: "week", build: () => ({ kind: "week_load", week: "this" }) },
  { name: "nextweek", build: () => ({ kind: "week_load", week: "next" }) },
  { name: "done", arg: "30", build: (arg) => ({ kind: "done", days: days(arg) }) },
  { name: "focus", arg: "30", build: (arg) => ({ kind: "focus", days: days(arg) }) },
  { name: "projects", arg: "name", build: (arg) => ({ kind: "projects", ...(arg && { project: arg.slice(0, 120) }) }) },
  { name: "waiting", build: () => ({ kind: "waiting" }) },
  { name: "slipping", build: () => ({ kind: "slipping" }) },
  { name: "mood", arg: "30", build: (arg) => ({ kind: "mood", days: days(arg) }) },
];

/** `/name arg` → its parts, or null when the text isn't a slash command at all. */
function split(text: string): { name: string; arg: string } | null {
  const m = /^\/(\S*)\s*([\s\S]*)$/.exec(text.trim());
  return m ? { name: m[1]!.toLowerCase(), arg: m[2]!.trim() } : null;
}

export const isSlash = (text: string) => split(text) !== null;

/** The widget a known command opens; null for anything else (use `isSlash` to tell unknown from plain text). */
export function parseSlash(text: string): WidgetSpec | null {
  const parts = split(text);
  const command = parts && SLASH_COMMANDS.find((c) => c.name === parts.name);
  return command ? command.build(parts!.arg) : null;
}

/** Commands to suggest while the user is still typing the name (`/` alone lists all). */
export function matchCommands(draft: string): SlashCommand[] {
  if (!/^\/\S*$/.test(draft)) return [];
  const typed = draft.slice(1).toLowerCase();
  return SLASH_COMMANDS.filter((c) => c.name.startsWith(typed));
}
