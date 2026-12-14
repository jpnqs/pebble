import type { TokenKind } from "./parse";

/** Soft background per token kind, shared by the input highlight and the preview chips. */
export const TOKEN_BG: Record<TokenKind, string> = {
  date: "bg-chart-1/25",
  time: "bg-chart-1/25",
  due: "bg-chart-4/20",
  recurrence: "bg-chart-1/25",
  project: "bg-chart-3/25",
  person: "bg-chart-5/25",
  privatePerson: "bg-muted",
  waiting: "bg-chart-5/25",
  priority: "bg-chart-4/25",
  estimate: "bg-chart-2/25",
  focus: "bg-chart-2/30",
};

/** Same colour as a ring, so highlights get visual padding without shifting text. */
export const TOKEN_RING: Record<TokenKind, string> = {
  date: "ring-chart-1/25",
  time: "ring-chart-1/25",
  due: "ring-chart-4/20",
  recurrence: "ring-chart-1/25",
  project: "ring-chart-3/25",
  person: "ring-chart-5/25",
  privatePerson: "ring-muted",
  waiting: "ring-chart-5/25",
  priority: "ring-chart-4/25",
  estimate: "ring-chart-2/25",
  focus: "ring-chart-2/30",
};
