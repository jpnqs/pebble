/** The views of the chat's `tasks` tool (own file so widgets/types.ts and lib.ts don't import each other). */
export const TASK_VIEWS = [
  "open",
  "today",
  "overdue",
  "tomorrow",
  "this_week",
  "inbox",
  "someday",
  "waiting",
  "done_today",
  "done_week",
] as const;
