/**
 * Keys handled by task lists (bound in TaskList, undo in TaskDetailHost).
 * The shortcuts help dialog renders this list in its "Task list" section.
 */
export const TASK_LIST_SHORTCUTS = [
  { id: "move", keys: ["j", "k"], hotkeys: ["j", "arrowdown", "k", "arrowup"] },
  { id: "complete", keys: ["x"], hotkeys: ["x"] },
  { id: "open", keys: ["enter", "e"], hotkeys: ["enter", "e"] },
  { id: "today", keys: ["t"], hotkeys: ["t"] },
  { id: "tomorrow", keys: ["y"], hotkeys: ["y"] },
  { id: "thisWeek", keys: ["w"], hotkeys: ["w"] },
  { id: "someday", keys: ["s"], hotkeys: ["s"] },
  { id: "inbox", keys: ["i"], hotkeys: ["i"] },
  { id: "date", keys: ["d"], hotkeys: ["d"] },
  { id: "focus", keys: ["f"], hotkeys: ["f"] },
  { id: "project", keys: ["p"], hotkeys: ["p"] },
  { id: "people", keys: ["a"], hotkeys: ["a"] },
  { id: "delete", keys: ["delete"], hotkeys: ["delete", "backspace"] },
  { id: "reorder", keys: ["alt+↑", "alt+↓"], hotkeys: ["alt+arrowup", "alt+arrowdown"] },
  { id: "undo", keys: ["mod+z"], hotkeys: ["mod+z"] },
] as const;

export type TaskListShortcutId = (typeof TASK_LIST_SHORTCUTS)[number]["id"];
