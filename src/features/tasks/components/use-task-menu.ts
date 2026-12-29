"use client";

import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Ban,
  CalendarArrowRight,
  CalendarDays,
  CalendarPlus,
  CircleCheck,
  Flag,
  FolderKanban,
  ListTree,
  MoveVertical,
  NotebookPen,
  PanelRightOpen,
  RotateCcw,
  Search,
  Star,
  Timer,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { MenuContent, MenuEntry, MenuItem } from "@/components/item-menu/menu";
import { itemMenu } from "@/components/item-menu/store";
import { focusScreen } from "@/features/focus/store";
import { projectOptions } from "@/features/projects/lib/options-store";
import { addDaysISO, weekStartOf } from "@/lib/dates";
import type { Placement } from "@/lib/tasks/placement";
import { isTempId, type TaskListCtx, type TaskView } from "../lib/model";
import { projectColor } from "../lib/project-color";
import { useTaskActions } from "../use-task-actions";
import { taskDetail } from "../use-task-detail";
import { currentQuickPlacement, QUICK_PLACEMENTS, type QuickPlacementKind } from "./placement-picker";

/** Keys a full task list answers to; shown next to the matching actions. */
const LIST_KEYS = ["enter", "x", "t", "y", "w", "s", "i", "d", "f", "p", "a", "delete", "alt+↑", "alt+↓"] as const;
export type TaskMenuKey = (typeof LIST_KEYS)[number];

const PLACE_KEY: Record<QuickPlacementKind, TaskMenuKey> = { inbox: "i", today: "t", tomorrow: "y", thisWeek: "w", someday: "s" };

export type TaskMenuOptions = {
  /** Finish or reopen the way this place does it (check animation, done column). Default: the task action. */
  toggle?: () => void;
  /** Show this place's date picker. Default: the date field in the task's details. */
  pickDate?: () => void;
  /** Where the task is in a list that can be reordered, and how to move it to another index. */
  order?: { index: number; count: number; moveTo: (index: number) => void };
  /** Actions only this place has (a board's columns, a follow-up), right below open and done. */
  extra?: MenuEntry[];
  /** Keys that work here (default: none are shown). */
  keys?: "list" | readonly TaskMenuKey[];
};

/** The context menu of a task, the same wherever the task is shown. */
export function useTaskMenu(ctx: TaskListCtx) {
  const t = useTranslations("tasks");
  const tm = useTranslations("tasks.menu");
  const actions = useTaskActions(ctx);

  return function taskMenu(task: TaskView, { toggle, pickDate, order, extra = [], keys = [] }: TaskMenuOptions = {}): MenuContent {
    const key = (k: TaskMenuKey) => ((keys === "list" ? LIST_KEYS : keys).includes(k) ? k : undefined);
    const open = task.status === "open";
    const saved = !isTempId(task.id);
    const focused = task.focusDate === ctx.today;

    const first: MenuEntry[] = [
      { id: "open", label: tm("open"), icon: PanelRightOpen, shortcut: key("enter"), onSelect: () => taskDetail.open(task.id) },
      {
        id: "done",
        label: t(open ? "row.complete" : "row.reopen"),
        icon: open ? CircleCheck : RotateCcw,
        shortcut: key("x"),
        onSelect: toggle ?? (() => void (open ? actions.complete(task) : actions.reopen(task))),
      },
    ];
    const remove: MenuItem = {
      id: "delete",
      label: tm("delete"),
      icon: Trash2,
      destructive: true,
      shortcut: key("delete"),
      onSelect: () => void actions.remove(task),
    };
    if (!open) return { title: task.title, about: task.project?.name, groups: [first, extra, [remove]] };

    const nextWeek = addDaysISO(weekStartOf(ctx.today, ctx.weekStartsOn), 7);
    const isNextWeek = !task.scheduledDate && task.scheduledWeek === nextWeek;
    const here = isNextWeek ? null : currentQuickPlacement(task, ctx);
    const place = (id: string, label: string, icon: MenuItem["icon"], current: boolean, to: Placement, shortcut?: string): MenuItem => ({
      id,
      label,
      icon,
      checked: current,
      shortcut,
      onSelect: () => {
        if (!current) void actions.move(task, to);
      },
    });
    const places: MenuItem[] = QUICK_PLACEMENTS.map(({ kind, icon }) =>
      place(kind, t(`place.${kind}`), icon, here === kind, { kind }, key(PLACE_KEY[kind])),
    );
    places.splice(4, 0, place("nextWeek", tm("nextWeek"), CalendarArrowRight, isNextWeek, { kind: "nextWeek" }));
    places.push({
      id: "date",
      label: tm("pickDate"),
      icon: CalendarDays,
      shortcut: key("d"),
      onSelect: pickDate ?? (() => taskDetail.open(task.id, "date")),
    });

    // The project list loads once per page; the open menu fills in when it is there.
    const known = projectOptions.get();
    if (!known.loaded) void projectOptions.load().then(itemMenu.refresh);
    const projects: MenuItem[] = known.options
      .filter((p) => p.status === "active" || p.id === task.projectId)
      .map((p) => ({
        id: p.id,
        label: p.name,
        dot: projectColor(p.color),
        checked: p.id === task.projectId,
        onSelect: () => {
          if (p.id !== task.projectId) void actions.setProject(task, { id: p.id, name: p.name, color: p.color });
        },
      }));
    if (projects.length > 0) {
      projects.push({
        id: "none",
        label: tm("noProject"),
        icon: Ban,
        checked: !task.projectId,
        onSelect: () => {
          if (task.projectId) void actions.setProject(task, null);
        },
      });
    }
    projects.push({ id: "find", label: tm("findProject"), icon: Search, shortcut: key("p"), onSelect: () => taskDetail.open(task.id, "project") });

    const details: MenuEntry[] = [
      { id: "steps", label: tm("steps"), icon: ListTree, onSelect: () => taskDetail.open(task.id, "steps") },
      { id: "people", label: tm("people"), icon: UserPlus, shortcut: key("a"), onSelect: () => taskDetail.open(task.id, "people") },
      { id: "meeting", label: tm("meeting"), icon: NotebookPen, onSelect: () => taskDetail.open(task.id, "meetings") },
    ];
    const last = order ? order.count - 1 : 0;
    const move: MenuEntry[] =
      order && order.count > 1
        ? [
            {
              id: "move",
              label: tm("move"),
              icon: MoveVertical,
              items: [
                { id: "up", label: tm("up"), icon: ArrowUp, shortcut: key("alt+↑"), disabled: order.index === 0, onSelect: () => order.moveTo(order.index - 1) },
                { id: "down", label: tm("down"), icon: ArrowDown, shortcut: key("alt+↓"), disabled: order.index === last, onSelect: () => order.moveTo(order.index + 1) },
                { id: "top", label: tm("top"), icon: ArrowUpToLine, disabled: order.index === 0, onSelect: () => order.moveTo(0) },
                { id: "bottom", label: tm("bottom"), icon: ArrowDownToLine, disabled: order.index === last, onSelect: () => order.moveTo(last) },
              ],
            },
          ]
        : [];

    return {
      title: task.title,
      about: task.project?.name,
      groups: [
        first,
        extra,
        [
          { id: "schedule", label: tm("schedule"), icon: CalendarPlus, items: places },
          { id: "focus", label: t(focused ? "row.unfocus" : "row.focus"), icon: Star, shortcut: key("f"), onSelect: () => void actions.toggleFocus(task) },
          {
            id: "priority",
            label: tm("priority"),
            icon: Flag,
            items: ([3, 2, 1, 0] as const).map((p) => ({
              id: String(p),
              label: p === 0 ? t("priority.none") : t(`priority.${p}`),
              checked: task.priority === p,
              onSelect: () => {
                if (task.priority !== p) void actions.update(task, { priority: p });
              },
            })),
          },
          { id: "project", label: tm("project"), icon: FolderKanban, items: projects },
          ...move,
        ],
        // A task added a moment ago has no id on the server yet.
        saved ? [...details, { id: "session", label: tm("session"), icon: Timer, onSelect: () => focusScreen.open({ id: task.id, title: task.title }) }] : [],
        [remove],
      ],
    };
  };
}
