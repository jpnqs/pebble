/**
 * Chat widgets: small cards (list, chart) shown inside a chat message. A widget is a frozen
 * snapshot (`Widget`) of what the user's data looked like when it was shown; it is never
 * refreshed. Client-safe: no server imports.
 */
import { z } from "zod";
import type { ISODate } from "@/lib/dates";
import { TASK_VIEWS } from "../views";

export const WIDGET_KINDS = ["tasks", "week_load", "done", "focus", "projects", "waiting", "slipping", "mood"] as const;
export type WidgetKind = (typeof WIDGET_KINDS)[number];

export type TaskView = (typeof TASK_VIEWS)[number];

export type WidgetSpec =
  | { kind: "tasks"; view: TaskView; project?: string; person?: string }
  | { kind: "week_load"; week: "this" | "next" }
  | { kind: "done"; days: 7 | 30 }
  | { kind: "focus"; days: 7 | 30 }
  | { kind: "projects"; project?: string }
  | { kind: "waiting" }
  | { kind: "slipping" }
  | { kind: "mood"; days: 7 | 30 };

// Parsed loosely like the chat tools' inputs: odd optional values are dropped, an unknown kind fails.
const name = z.string().trim().min(1).max(120).optional().catch(undefined);
const days = z.union([z.literal(7), z.literal(30)]).catch(7);

export const widgetSpec: z.ZodType<WidgetSpec, unknown> = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("tasks"), view: z.enum(TASK_VIEWS).catch("today"), project: name, person: name }),
  z.object({ kind: z.literal("week_load"), week: z.enum(["this", "next"]).catch("this") }),
  z.object({ kind: z.literal("done"), days }),
  z.object({ kind: z.literal("focus"), days }),
  z.object({ kind: z.literal("projects"), project: name }),
  z.object({ kind: z.literal("waiting") }),
  z.object({ kind: z.literal("slipping") }),
  z.object({ kind: z.literal("mood"), days }),
]) as z.ZodType<WidgetSpec, unknown>;

export type TaskRow = {
  id: string;
  title: string;
  status: "open" | "done" | "cancelled";
  list: "inbox" | "active" | "someday";
  scheduledDate: string | null;
  scheduledTime: string | null;
  dueDate: string | null;
  focused: boolean;
  priority: number;
  estimateMin: number | null;
  project: string | null;
};

export type ProjectOne = {
  id: string;
  name: string;
  done: number;
  open: number;
  overdue: number;
  today: number;
  thisWeek: number;
  later: number;
  unscheduled: number;
};

export type WidgetData =
  | { kind: "tasks"; rows: TaskRow[]; total: number }
  | { kind: "week_load"; days: { date: ISODate; count: number; minutes: number }[]; overdue: number; unscheduled: number }
  | { kind: "done"; days: { date: ISODate; count: number }[]; total: number; previousTotal: number }
  | { kind: "focus"; days: { date: ISODate; minutes: number }[]; total: number; previousTotal: number; sessions: number }
  | { kind: "projects"; one: ProjectOne | null; list: { id: string; name: string; done: number; open: number }[] }
  | { kind: "waiting"; rows: { taskId: string; title: string; person: string; since: ISODate }[] }
  | { kind: "slipping"; rows: { taskId: string; title: string; carryCount: number }[] }
  | { kind: "mood"; days: { date: ISODate; mood: number | null }[]; average: number | null; tags: { tag: string; count: number }[] };

type DataOf<K extends WidgetKind> = Extract<WidgetData, { kind: K }>;

/** A frozen snapshot: the spec that was asked for, when, and the data at that moment. */
export type Widget = {
  [K in WidgetKind]: {
    spec: Extract<WidgetSpec, { kind: K }>;
    /** ISO timestamp of when the snapshot was taken. */
    asOf: string;
    today: ISODate;
    data: DataOf<K>;
  };
}[WidgetKind];
