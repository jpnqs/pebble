"use client";

import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  CalendarCheck,
  CalendarRange,
  ChevronsDownUp,
  ChevronsUpDown,
  CircleCheck,
  Copy,
  Diamond,
  Download,
  Layers,
  ListPlus,
  Maximize2,
  Minimize2,
  MoveVertical,
  Palette,
  PanelRightOpen,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Workflow,
  ZoomIn,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { MenuContent, MenuEntry, MenuItem } from "@/components/item-menu/menu";
import { projectColor } from "@/features/tasks";
import { PROJECT_COLORS } from "../../lib/colors";
import {
  addDays,
  checkDependency,
  DEFAULT_PHASE_DAYS,
  DETAILS,
  moveRange,
  diffDays,
  sortPhases,
  spanDays,
  type DayRange,
  type ISODate,
  type TimelineModel,
  type TimelinePhase,
  type TimelineTask,
  type Zoom,
} from "../../lib/timeline";
import { formatDay } from "../../lib/timeline-labels";

/** What was right-clicked or held: a thing on the chart, or the chart itself. `day` is the day under the pointer. */
export type MenuTarget = { kind: "phase" | "milestone" | "task"; id: string; day: ISODate | null } | { kind: "chart"; day: ISODate | null };

export type MenuActions = {
  edit: (sel: { kind: "phase" | "milestone"; id: string }) => void;
  addTask: (phase: TimelinePhase) => void;
  toggleTasks: (phaseId: string) => void;
  expandAll: (open: boolean) => void;
  addPhase: (want: { name?: string; color?: string; range: DayRange; afterId?: string }) => void;
  addMilestone: (at: { date: ISODate; phaseId: string | null }) => void;
  color: (id: string, color: string) => void;
  link: (id: string, afterId: string, on: boolean) => void;
  reorder: (id: string, index: number) => void;
  movePhase: (id: string, range: DayRange) => void;
  moveMilestone: (id: string, day: ISODate) => void;
  attach: (milestoneId: string, phaseId: string | null) => void;
  removePhase: (id: string) => void;
  removeMilestone: (id: string) => void;
  openTask: (id: string) => void;
  finishTask: (task: TimelineTask, done: boolean) => void;
  phaseTask: (task: TimelineTask, phaseId: string | null) => void;
  today: () => void;
  zoom: (zoom: Zoom) => void;
  full: () => void;
  export: () => void;
};

/** The actions for what the menu was opened on; null while there is nothing (or it is gone by now). */
export function useMenuContent({
  target,
  model,
  today,
  zoom,
  full,
  expanded,
  fmtLocale,
  actions: a,
}: {
  target: MenuTarget | null;
  model: TimelineModel & { tasks: TimelineTask[] };
  today: ISODate;
  zoom: Zoom;
  full: boolean;
  expanded: ReadonlySet<string>;
  fmtLocale: string;
  actions: MenuActions;
}): MenuContent | null {
  const t = useTranslations("projects.timeline");
  const colorName = useTranslations("projects.color");
  if (!target) return null;

  const phases = sortPhases(model.phases);
  const short = (day: ISODate) => formatDay(fmtLocale, day, { day: "numeric", month: "short" });
  const long = (day: ISODate) => formatDay(fmtLocale, day, { dateStyle: "medium" });
  const phaseChoices = (current: string | null, choose: (id: string | null) => void): MenuItem[] => [
    ...phases.map((p) => ({ id: p.id, label: p.name, dot: projectColor(p.color), checked: p.id === current, onSelect: () => p.id !== current && choose(p.id) })),
    { id: "none", label: t("menu.noPhase"), checked: current === null, onSelect: () => current !== null && choose(null) },
  ];

  if (target.kind === "phase") {
    const p = phases.find((x) => x.id === target.id);
    if (!p) return null;
    const row = phases.indexOf(p);
    const last = phases.length - 1;
    const range = { startDate: p.startDate, endDate: p.endDate };
    const after = new Set(model.dependencies.filter((d) => d.phaseId === p.id).map((d) => d.dependsOnId));
    const hasTasks = model.tasks.some((x) => x.phaseId === p.id && x.status !== "cancelled");
    const next = addDays(p.endDate, 1);
    // On the bar the milestone goes where the pointer is, from the name to the end of the phase.
    const day = target.day && target.day >= p.startDate && target.day <= p.endDate ? target.day : p.endDate;
    const move: MenuItem[] = [
      { id: "up", label: t("menu.up"), icon: ArrowUp, shortcut: "alt+↑", disabled: row === 0, onSelect: () => a.reorder(p.id, row - 1) },
      { id: "down", label: t("menu.down"), icon: ArrowDown, shortcut: "alt+↓", disabled: row === last, onSelect: () => a.reorder(p.id, row + 1) },
      { id: "top", label: t("menu.top"), icon: ArrowUpToLine, disabled: row === 0, onSelect: () => a.reorder(p.id, 0) },
      { id: "bottom", label: t("menu.bottom"), icon: ArrowDownToLine, disabled: row === last, onSelect: () => a.reorder(p.id, last) },
      { id: "start-today", label: t("menu.startToday"), icon: CalendarCheck, disabled: p.startDate === today, onSelect: () => a.movePhase(p.id, moveRange(range, diffDays(p.startDate, today))) },
    ];
    const links = phases
      .filter((x) => x.id !== p.id)
      .map((x) => ({
        id: x.id,
        label: x.name,
        dot: projectColor(x.color),
        checked: after.has(x.id),
        disabled: !after.has(x.id) && !checkDependency(model.dependencies, p.id, x.id).ok,
        onSelect: () => a.link(p.id, x.id, !after.has(x.id)),
      }));
    return {
      title: p.name,
      about: `${long(p.startDate)} – ${long(p.endDate)} · ${t("days", { count: spanDays(p.startDate, p.endDate) })}`,
      groups: [
        [
          { id: "edit", label: t("menu.edit"), icon: Pencil, shortcut: "e", onSelect: () => a.edit({ kind: "phase", id: p.id }) },
          { id: "task", label: t("menu.addTask"), icon: ListPlus, onSelect: () => a.addTask(p) },
          ...(hasTasks
            ? [{ id: "tasks", label: t(expanded.has(p.id) ? "menu.hideTasks" : "menu.showTasks"), icon: expanded.has(p.id) ? ChevronsDownUp : ChevronsUpDown, onSelect: () => a.toggleTasks(p.id) }]
            : []),
        ],
        [
          { id: "milestone", label: t("menu.milestoneOn", { day: short(day) }), icon: Diamond, onSelect: () => a.addMilestone({ date: day, phaseId: p.id }) },
          { id: "after", label: t("menu.phaseAfter"), icon: Plus, onSelect: () => a.addPhase({ range: { startDate: next, endDate: addDays(next, DEFAULT_PHASE_DAYS - 1) }, afterId: p.id }) },
          { id: "copy", label: t("menu.duplicate"), icon: Copy, onSelect: () => a.addPhase({ name: t("menu.copyName", { name: p.name.slice(0, 70) }), color: p.color, range, afterId: p.id }) },
        ],
        [
          { id: "color", label: t("menu.color"), icon: Palette, items: PROJECT_COLORS.map((c) => ({ id: c, label: colorName(c), dot: projectColor(c), checked: p.color === c, onSelect: () => a.color(p.id, c) })) },
          ...(links.length ? [{ id: "links", label: t("menu.startsAfter"), icon: Workflow, items: links }] : []),
          { id: "move", label: t("menu.move"), icon: MoveVertical, items: move },
        ],
        [{ id: "delete", label: t("menu.delete"), icon: Trash2, destructive: true, onSelect: () => a.removePhase(p.id) }],
      ],
    };
  }

  if (target.kind === "milestone") {
    const m = model.milestones.find((x) => x.id === target.id);
    if (!m) return null;
    return {
      title: m.name,
      about: long(m.date),
      groups: [
        [
          { id: "edit", label: t("menu.edit"), icon: Pencil, shortcut: "e", onSelect: () => a.edit({ kind: "milestone", id: m.id }) },
          { id: "today", label: t("menu.toToday"), icon: CalendarCheck, disabled: m.date === today, onSelect: () => a.moveMilestone(m.id, today) },
          ...(phases.length ? [{ id: "phase", label: t("menu.belongsTo"), icon: Layers, items: phaseChoices(m.phaseId, (id) => a.attach(m.id, id)) }] : []),
        ],
        [{ id: "delete", label: t("menu.delete"), icon: Trash2, destructive: true, onSelect: () => a.removeMilestone(m.id) }],
      ],
    };
  }

  if (target.kind === "task") {
    const task = model.tasks.find((x) => x.id === target.id);
    if (!task) return null;
    const done = task.status === "done";
    return {
      title: task.title,
      about: phases.find((p) => p.id === task.phaseId)?.name,
      groups: [
        [
          { id: "open", label: t("menu.openTask"), icon: PanelRightOpen, onSelect: () => a.openTask(task.id) },
          { id: "done", label: t(done ? "menu.reopen" : "menu.done"), icon: done ? RotateCcw : CircleCheck, onSelect: () => a.finishTask(task, !done) },
          { id: "phase", label: t("menu.phase"), icon: Layers, items: phaseChoices(task.phaseId, (id) => a.phaseTask(task, id)) },
        ],
      ],
    };
  }

  const day = target.day ?? today;
  const withTasks = phases.filter((p) => model.tasks.some((x) => x.phaseId === p.id && x.status !== "cancelled"));
  const allOpen = withTasks.length > 0 && withTasks.every((p) => expanded.has(p.id));
  const zooms: MenuEntry = {
    id: "zoom",
    label: t("zoom.label"),
    icon: ZoomIn,
    items: (["fit", ...[...DETAILS].reverse()] as const).map((z) => ({ id: z, label: t(`zoom.${z}`), checked: zoom === z, onSelect: () => a.zoom(z) })),
  };
  return {
    title: target.day ? long(target.day) : t("menu.timeline"),
    groups: [
      [
        { id: "phase", label: t("menu.phaseOn", { day: short(day) }), icon: CalendarRange, onSelect: () => a.addPhase({ range: { startDate: day, endDate: addDays(day, DEFAULT_PHASE_DAYS - 1) } }) },
        { id: "milestone", label: t("menu.milestoneOn", { day: short(day) }), icon: Diamond, onSelect: () => a.addMilestone({ date: day, phaseId: null }) },
      ],
      [
        { id: "today", label: t("menu.goToday"), icon: CalendarCheck, onSelect: a.today },
        zooms,
        ...(withTasks.length
          ? [{ id: "expand", label: t(allOpen ? "menu.collapseAll" : "menu.expandAll"), icon: allOpen ? ChevronsDownUp : ChevronsUpDown, onSelect: () => a.expandAll(!allOpen) }]
          : []),
      ],
      [
        { id: "full", label: t(full ? "full.exit" : "full.enter"), icon: full ? Minimize2 : Maximize2, shortcut: "f", onSelect: a.full },
        { id: "export", label: t("menu.export"), icon: Download, shortcut: "shift+e", onSelect: a.export },
      ],
    ],
  };
}
