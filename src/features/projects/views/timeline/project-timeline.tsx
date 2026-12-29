"use client";

import { CalendarRange, Diamond, Download, Ellipsis, Maximize2, Minimize2, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { followsGoKey, trackKeys } from "@/features/tasks/lib/go-keys";
import { buddy } from "@/features/buddy/store";
import { openQuickAdd } from "@/features/quick-add/use-quick-add";
import { taskDetail } from "@/features/tasks";
import { useTaskErrorMessage } from "@/features/tasks/use-task-error";
import { useHotkeys, type Hotkey } from "@/lib/keyboard/use-hotkeys";
import type { TaskErrorCode } from "@/lib/tasks/errors";
import { restoreTaskPhases, setTaskPhase, setTaskStatus } from "@/server/tasks/actions";
import { cn } from "@/lib/utils";
import { nextColor } from "../../lib/colors";
import {
  addDays,
  applyChange,
  checkDependency,
  dayAt,
  dayNumber,
  defaultPhaseRange,
  DETAILS,
  diffDays,
  invertChange,
  makeScale,
  moveRange,
  nudgeKeys,
  nudgeRange,
  phaseProgress,
  planDependency,
  planPhaseChange,
  resizeRange,
  movePhaseTo,
  scaleFor,
  sortPhases,
  stepId,
  stepZoom,
  xOf,
  type DayRange,
  type ISODate,
  type TimelineChange,
  type TimelineMilestone,
  type Zoom,
} from "../../lib/timeline";
import { timelineOffer, useTimelineZoom, type TimelineRequest } from "../../lib/timeline-view";
import type { TimelineData } from "../../queries";
import {
  addDependency,
  addMilestone,
  addPhase,
  deleteMilestone,
  deletePhase,
  removeDependency,
  restoreMilestone,
  restorePhase,
  restoreTimeline,
  setPhaseDates,
  setPhaseOrder,
  updateMilestone,
  updatePhase,
  type PhaseSnapshot,
  type TimelineErrorCode,
  type TimelineResult,
} from "../../timeline-actions";
import { ItemMenu, type MenuState } from "@/components/item-menu/menu";
import { useMenuGesture } from "@/components/item-menu/use-menu-gesture";
import { TimelineChart, type Selection } from "./timeline-chart";
import { MilestoneEditor, PhaseEditor } from "./timeline-editor";
import { useFullWindow } from "./use-full-window";
import { useMenuContent, type MenuTarget } from "./use-menu-content";
import { useDragScroll } from "./use-drag-scroll";

type ChartTask = TimelineData["tasks"][number];

/** Loaded on first use: the export brings its own drawing code. */
const TimelineExportDialog = dynamic(() => import("./export/export-dialog").then((m) => m.TimelineExportDialog), { ssr: false });

/** Rows slide this long after a phase changed its place (a little more than the CSS transition). */
const SHUFFLE_MS = 300;

/** Arrow keys on a focused tab switch tabs; once the chart takes over the keys, the tab lets go of focus. */
function releaseTabFocus() {
  const el = document.activeElement;
  if (el instanceof HTMLElement && el.getAttribute("role") === "tab") el.blur();
}

function labelWidth(scroller: HTMLElement) {
  return scroller.querySelector<HTMLElement>("[data-timeline-label-col]")?.offsetWidth ?? 0;
}

/** The phase, milestone or task an element belongs to. */
function menuTargetOf(el: Element, day: ISODate | null): MenuTarget | null {
  const [kind, id] = el.closest<HTMLElement>("[data-timeline-menu]")?.dataset.timelineMenu?.split(":") ?? [];
  return id && (kind === "phase" || kind === "milestone" || kind === "task") ? { kind, id, day } : null;
}

function dialogOpen() {
  return document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]') !== null;
}

/**
 * The project's Gantt chart: phases as bars (with their tasks underneath when expanded), milestones as
 * diamonds, finish-to-start arrows, a today line and per-phase progress. Drag to plan; every change is
 * optimistic with an undo toast, and moving a phase later pushes the phases after it along.
 */
export function ProjectTimeline({
  projectId,
  projectName,
  data,
  today,
  weekStartsOn,
}: {
  projectId: string;
  projectName: string;
  data: TimelineData;
  today: ISODate;
  weekStartsOn: number;
}) {
  const t = useTranslations("projects.timeline");
  const locale = useLocale();
  const taskError = useTaskErrorMessage();
  const [zoom, setZoom] = useTimelineZoom();

  const [model, setModel] = useState(data);
  const [seen, setSeen] = useState(data);
  const [busy, setBusy] = useState(0);
  const [selected, setSelected] = useState<Selection>(null);
  const [editing, setEditing] = useState<{ sel: NonNullable<Selection>; fresh: boolean } | null>(null);
  const [preview, setPreview] = useState<TimelineChange | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [full, setFull] = useState(false);
  /** The days on screen when the export was opened, or null while it is closed. */
  const [exporting, setExporting] = useState<{ start: ISODate; end: ISODate } | null>(null);
  const [shuffling, setShuffling] = useState(false);
  const shuffleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Fresh data from the server replaces ours, unless a change of ours is still on its way.
  if (seen !== data && busy === 0 && preview === null) {
    setSeen(data);
    setModel(data);
  }

  const modelRef = useRef(model);
  useEffect(() => {
    modelRef.current = model;
  });
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  /** Room for the chart: width without the label column, height of the scroller (0 until measured). */
  const [view, setView] = useState({ width: 0, height: 0 });
  const wheelZoom = useRef<(dir: 1 | -1, clientX: number) => void>(() => {});
  const attachScroller = useCallback((el: HTMLDivElement | null) => {
    scrollerRef.current = el;
    if (!el) return;
    const measure = () => {
      const width = el.clientWidth - labelWidth(el);
      setView((v) => (v.width === width && v.height === el.clientHeight ? v : { width, height: el.clientHeight }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // Ctrl + wheel (and pinching a trackpad) steps through the zoom levels around the pointer.
    let turned = 0;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (e.timeStamp - last > 400) turned = 0;
      turned += e.deltaY;
      if (Math.abs(turned) < 50 || (e.timeStamp - last < 160 && Math.abs(e.deltaY) < 50)) return;
      last = e.timeStamp;
      wheelZoom.current(turned < 0 ? 1 : -1, e.clientX);
      turned = 0;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", onWheel);
      scrollerRef.current = null;
    };
  }, []);
  const [revealAsk, reveal] = useState<{ day: ISODate } | null>(null);
  const revealed = useRef<object | null>(null);

  const run = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    setBusy((b) => b + 1);
    const result = queue.current.then(fn);
    queue.current = result.then(
      () => undefined,
      () => undefined,
    );
    const done = () => setBusy((b) => b - 1);
    void result.then(done, done);
    return result;
  }, []);

  const failure = useCallback(
    (code: TimelineErrorCode) => {
      if (code === "cycle") return t("errors.cycle");
      if (code === "duplicate") return t("errors.duplicate");
      if (code === "too_many") return t("errors.tooMany");
      return taskError(code);
    },
    [t, taskError],
  );
  const fail = useCallback((res: Extract<TimelineResult<unknown>, { ok: false }>) => toast.error(failure(res.error)), [failure]);

  // ── Scale ──────────────────────────────────────────────────────────────────

  const baseScale = useMemo(() => {
    const items = [
      ...model.phases.map((p) => ({ startDate: p.startDate, endDate: p.endDate })),
      ...model.milestones.map((m) => ({ startDate: m.date, endDate: m.date })),
    ];
    return scaleFor(items, today, zoom, weekStartsOn, view.width);
  }, [model.phases, model.milestones, today, zoom, weekStartsOn, view.width]);

  const display = useMemo(() => (preview ? applyChange(model, preview) : model), [model, preview]);
  const scale = useMemo(() => {
    // While dragging, the chart grows to the right so a bar can be pulled past the end.
    let end = baseScale.end;
    if (preview) {
      for (const p of preview.phases) if (addDays(p.endDate, 14) > end) end = addDays(p.endDate, 14);
      for (const m of preview.milestones) if (addDays(m.date, 14) > end) end = addDays(m.date, 14);
    }
    return end === baseScale.end ? baseScale : makeScale({ start: baseScale.start, end }, baseScale.zoom, baseScale.pxPerDay);
  }, [baseScale, preview]);

  // Keep what is on screen in place when the zoom changes or the chart's start moves (a phase added before it).
  const lastScale = useRef<{ start: ISODate; px: number } | null>(null);
  /** The point in time that stays where it is (`x` from the left of the chart) through a zoom. */
  const anchor = useRef<{ at: number; x: number } | null>(null);
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || view.width === 0) return;
    const prev = lastScale.current;
    lastScale.current = { start: scale.start, px: scale.pxPerDay };
    if (!prev) {
      // First paint: show the start of the plan, or today when the plan is already well under way.
      const starts = modelRef.current.phases.map((p) => p.startDate).sort();
      const planStart = starts[0] ? xOf(scale, starts[0]) - 2 * scale.pxPerDay : 0;
      const inRange = today >= scale.start && today <= scale.end;
      const todayX = inRange ? xOf(scale, today) : null;
      const target = todayX !== null && todayX > planStart + view.width * 0.8 ? todayX - view.width * 0.3 : planStart;
      scroller.scrollLeft = Math.max(0, target);
    } else if (prev.px !== scale.pxPerDay) {
      const keep = anchor.current ?? { at: dayNumber(today), x: view.width * 0.3 };
      scroller.scrollLeft = Math.max(0, (keep.at - dayNumber(scale.start)) * scale.pxPerDay - keep.x);
      anchor.current = null;
    } else if (prev.start !== scale.start) {
      scroller.scrollLeft += diffDays(scale.start, prev.start) * scale.pxPerDay;
    }
  }, [scale, view.width, today]);

  /** Changes the zoom around a point: the pointer, else the selected phase, today or the middle, whichever is in view. */
  function zoomTo(next: Zoom, clientX?: number) {
    const scroller = scrollerRef.current;
    if (next === zoom) return;
    if (scroller) {
      const left = scroller.scrollLeft;
      const inView = (day: ISODate | undefined) => {
        if (!day) return null;
        const x = xOf(scale, day) - left;
        return x >= 0 && x <= view.width ? x : null;
      };
      const chosen = selected?.kind === "phase" ? model.phases.find((p) => p.id === selected.id)?.startDate : model.milestones.find((m) => m.id === selected?.id)?.date;
      const x =
        clientX !== undefined
          ? Math.max(0, clientX - scroller.getBoundingClientRect().left - labelWidth(scroller))
          : (inView(chosen) ?? inView(today) ?? view.width / 2);
      anchor.current = { at: dayNumber(scale.start) + (left + x) / scale.pxPerDay, x };
    }
    setZoom(next);
  }
  const zoomBy = (dir: 1 | -1, clientX?: number) => zoomTo(stepZoom(zoom, dir, scale.pxPerDay), clientX);
  useEffect(() => {
    wheelZoom.current = zoomBy;
  });

  function openExport() {
    const scroller = scrollerRef.current;
    const left = scroller?.scrollLeft ?? 0;
    const last = dayAt(scale, left + Math.max(view.width, scale.pxPerDay) - 1);
    setExporting({ start: dayAt(scale, left), end: last > scale.end ? scale.end : last });
  }

  useFullWindow(frameRef, full);

  // ── Context menu ───────────────────────────────────────────────────────────

  const [menu, setMenu] = useState<(MenuState & { target: MenuTarget }) | null>(null);

  function openMenu(target: MenuTarget, x: number, y: number, touch: boolean) {
    // The menu acts on what is highlighted, so highlight what it acts on.
    if (target.kind === "phase" || target.kind === "milestone") setSelected({ kind: target.kind, id: target.id });
    setEditing(null);
    setMenu((m) => ({ open: true, nonce: (m?.nonce ?? 0) + 1, x, y, touch, target }));
  }

  const dragScroll = useDragScroll();
  const menuGesture = useMenuGesture(({ el, x, y, touch }) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const inChart = x - scroller.getBoundingClientRect().left - labelWidth(scroller);
    const day = inChart >= 0 ? dayAt(scale, scroller.scrollLeft + inChart) : null;
    openMenu(menuTargetOf(el, day) ?? { kind: "chart", day }, x, y, touch);
  });

  /** The menu without a pointer: for the focused row, else the selection, else the chart. */
  function openMenuFor(button?: HTMLElement) {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const focused = document.activeElement && scroller.contains(document.activeElement) ? menuTargetOf(document.activeElement, null) : null;
    const target: MenuTarget = focused ?? (selected ? { ...selected, day: null } : { kind: "chart", day: null });
    const box = scroller.getBoundingClientRect();
    const el = target.kind === "chart" ? null : scroller.querySelector(`[data-timeline-item="${target.kind}:${target.id}"], [data-timeline-menu="${target.kind}:${target.id}"]`);
    const at = (button ?? el)?.getBoundingClientRect();
    const x = at ? Math.max(box.left + labelWidth(scroller), Math.min(box.right - 40, at.left)) : box.left + labelWidth(scroller) + 24;
    openMenu(target, button && at ? at.left : x, at ? at.bottom + 2 : box.top + 60, window.matchMedia("(pointer: coarse)").matches);
  }

  // The keyboard's menu key also makes the browser open its own menu a moment later.
  const menuKeyAt = useRef(0);
  useEffect(() => {
    const onNative = (e: MouseEvent) => {
      if (e.timeStamp - menuKeyAt.current < 600) e.preventDefault();
    };
    window.addEventListener("contextmenu", onNative, true);
    return () => window.removeEventListener("contextmenu", onNative, true);
  }, []);
  function menuKey(e: KeyboardEvent) {
    menuKeyAt.current = e.timeStamp;
    openMenuFor();
  }

  // Scroll a day into view after something was added or moved with the keyboard.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!revealAsk || !scroller || revealed.current === revealAsk) return;
    revealed.current = revealAsk;
    const x = xOf(scale, revealAsk.day);
    const visibleStart = scroller.scrollLeft;
    const visibleEnd = scroller.scrollLeft + scroller.clientWidth - labelWidth(scroller);
    if (x < visibleStart + 20 || x > visibleEnd - 120) scroller.scrollTo({ left: Math.max(0, x - 120), behavior: "smooth" });
  }, [revealAsk, scale]);

  function toggleExpanded(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function scrollToToday() {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (today < scale.start || today > scale.end) return void toast(t("todayOutside"));
    scroller.scrollTo({ left: Math.max(0, xOf(scale, today) - Math.min(7 * scale.pxPerDay, view.width * 0.3)), behavior: "smooth" });
  }

  // ── Changes (all optimistic, with undo) ────────────────────────────────────

  const applyUndo = useCallback(
    async (undo: TimelineChange, forward: TimelineChange) => {
      setModel((m) => applyChange(m, undo));
      const res = await run(() => restoreTimeline(projectId, undo));
      if (!res.ok) {
        setModel((m) => applyChange(m, forward));
        fail(res);
      }
    },
    [projectId, run, fail],
  );

  /** Moves or resizes a phase (pushing what follows) and offers one undo for all of it. */
  const commitPhase = useCallback(
    async (id: string, range: DayRange) => {
      const before = modelRef.current;
      const phase = before.phases.find((p) => p.id === id);
      const change = planPhaseChange(before, id, range);
      if (!phase || !change || (!change.phases.length && !change.milestones.length)) return;
      const localUndo = invertChange(before, change);
      setModel(applyChange(before, change));
      const res = await run(() => setPhaseDates(id, range));
      if (!res.ok) {
        setModel((m) => applyChange(m, localUndo));
        return fail(res);
      }
      // The server's answer is the truth (it planned against the stored data).
      setModel((m) => applyChange(applyChange(m, localUndo), res.data.change));
      const pushed = res.data.change.phases.filter((p) => p.id !== id).length;
      toast(pushed > 0 ? t("toast.movedPushed", { name: phase.name, count: pushed }) : t("toast.moved", { name: phase.name }), {
        id: "timeline-change",
        action: { label: t("toast.undo"), onClick: () => void applyUndo(res.data.undo, res.data.change) },
      });
    },
    [run, fail, t, applyUndo],
  );

  const shuffle = useCallback(() => {
    setShuffling(true);
    clearTimeout(shuffleTimer.current);
    shuffleTimer.current = setTimeout(() => setShuffling(false), SHUFFLE_MS);
  }, []);
  useEffect(() => () => clearTimeout(shuffleTimer.current), []);

  const applyOrder = useCallback((order: { id: string; position: number }[]) => {
    shuffle();
    const at = new Map(order.map((o) => [o.id, o.position]));
    setModel((m) => ({ ...m, phases: m.phases.map((p) => (at.has(p.id) ? { ...p, position: at.get(p.id)! } : p)) }));
  }, [shuffle]);

  /** Puts a phase into row `index` (dragged, or one step with the keyboard). */
  const reorderPhase = useCallback(
    async (id: string, index: number) => {
      const before = modelRef.current;
      const phase = before.phases.find((p) => p.id === id);
      const order = movePhaseTo(before.phases, id, index);
      if (!phase || !order) return;
      const previous = before.phases.map((p) => ({ id: p.id, position: p.position }));
      const up = index < sortPhases(before.phases).findIndex((p) => p.id === id);
      applyOrder(order);
      const res = await run(() => setPhaseOrder(projectId, order));
      if (!res.ok) {
        applyOrder(previous);
        return fail(res);
      }
      toast(t(up ? "toast.movedUp" : "toast.movedDown", { name: phase.name }), {
        id: "timeline-change",
        action: {
          label: t("toast.undo"),
          onClick: () => {
            applyOrder(previous);
            void run(() => setPhaseOrder(projectId, previous)).then((r) => !r.ok && fail(r));
          },
        },
      });
    },
    [projectId, run, fail, t, applyOrder],
  );

  const movePhase = useCallback(
    (id: string, dir: -1 | 1) => {
      const at = sortPhases(modelRef.current.phases).findIndex((p) => p.id === id);
      if (at !== -1) void reorderPhase(id, at + dir);
    },
    [reorderPhase],
  );

  const commitMilestoneDate = useCallback(
    async (id: string, date: ISODate) => {
      const m = modelRef.current.milestones.find((x) => x.id === id);
      if (!m || m.date === date) return;
      setModel((cur) => ({ ...cur, milestones: cur.milestones.map((x) => (x.id === id ? { ...x, date } : x)) }));
      const res = await run(() => updateMilestone(id, { date }));
      if (!res.ok) {
        setModel((cur) => ({ ...cur, milestones: cur.milestones.map((x) => (x.id === id ? { ...x, date: m.date } : x)) }));
        return fail(res);
      }
      toast(t("toast.milestoneMoved", { name: m.name }), {
        id: "timeline-change",
        action: {
          label: t("toast.undo"),
          onClick: () => {
            setModel((cur) => ({ ...cur, milestones: cur.milestones.map((x) => (x.id === id ? { ...x, date: m.date } : x)) }));
            void run(() => updateMilestone(id, { date: m.date })).then((r) => !r.ok && fail(r));
          },
        },
      });
    },
    [run, fail, t],
  );

  const renamePhase = useCallback(
    async (id: string, name: string) => {
      const phase = modelRef.current.phases.find((p) => p.id === id);
      if (!phase || phase.name === name) return;
      setModel((m) => ({ ...m, phases: m.phases.map((p) => (p.id === id ? { ...p, name } : p)) }));
      const res = await run(() => updatePhase(id, { name }));
      if (!res.ok) {
        setModel((m) => ({ ...m, phases: m.phases.map((p) => (p.id === id ? { ...p, name: phase.name } : p)) }));
        return fail(res);
      }
      toast(t("toast.renamed", { name }), {
        id: "timeline-rename",
        action: {
          label: t("toast.undo"),
          onClick: () => {
            setModel((m) => ({ ...m, phases: m.phases.map((p) => (p.id === id ? { ...p, name: phase.name } : p)) }));
            void run(() => updatePhase(id, { name: phase.name })).then((r) => !r.ok && fail(r));
          },
        },
      });
    },
    [run, fail, t],
  );

  const recolorPhase = useCallback(
    async (id: string, color: string) => {
      const phase = modelRef.current.phases.find((p) => p.id === id);
      if (!phase || phase.color === color) return;
      setModel((m) => ({ ...m, phases: m.phases.map((p) => (p.id === id ? { ...p, color } : p)) }));
      const res = await run(() => updatePhase(id, { color }));
      if (!res.ok) {
        setModel((m) => ({ ...m, phases: m.phases.map((p) => (p.id === id ? { ...p, color: phase.color } : p)) }));
        fail(res);
      }
    },
    [run, fail],
  );

  const renameMilestone = useCallback(
    async (id: string, name: string) => {
      const ms = modelRef.current.milestones.find((x) => x.id === id);
      if (!ms || ms.name === name) return;
      setModel((m) => ({ ...m, milestones: m.milestones.map((x) => (x.id === id ? { ...x, name } : x)) }));
      const res = await run(() => updateMilestone(id, { name }));
      if (!res.ok) {
        setModel((m) => ({ ...m, milestones: m.milestones.map((x) => (x.id === id ? { ...x, name: ms.name } : x)) }));
        fail(res);
      }
    },
    [run, fail],
  );

  const attachMilestone = useCallback(
    async (id: string, phaseId: string | null) => {
      const ms = modelRef.current.milestones.find((x) => x.id === id);
      if (!ms || ms.phaseId === phaseId) return;
      setModel((m) => ({ ...m, milestones: m.milestones.map((x) => (x.id === id ? { ...x, phaseId } : x)) }));
      const res = await run(() => updateMilestone(id, { phaseId }));
      if (!res.ok) {
        setModel((m) => ({ ...m, milestones: m.milestones.map((x) => (x.id === id ? { ...x, phaseId: ms.phaseId } : x)) }));
        fail(res);
      }
    },
    [run, fail],
  );

  /** Adds a phase (after the last one unless told otherwise) and opens its editor. */
  const addPhaseNow = useCallback(async (want: { name?: string; color?: string; range?: DayRange; afterId?: string } = {}) => {
    const before = modelRef.current;
    const range = want.range ?? defaultPhaseRange(before.phases, today);
    const res = await run(() =>
      addPhase(projectId, {
        name: want.name ?? t("defaultPhase", { n: before.phases.length + 1 }),
        color: want.color ?? nextColor(before.phases.map((p) => p.color)),
        ...range,
      }),
    );
    if (!res.ok) return fail(res);
    const phase = res.data;
    setModel((m) => ({ ...m, phases: [...m.phases, phase] }));
    if (want.afterId) {
      // New phases come last; this one belongs right under its neighbour.
      const all = [...modelRef.current.phases.filter((p) => p.id !== phase.id), phase];
      const order = movePhaseTo(all, phase.id, sortPhases(all).findIndex((p) => p.id === want.afterId) + 1);
      if (order) {
        applyOrder(order);
        void run(() => setPhaseOrder(projectId, order)).then((r) => !r.ok && fail(r));
      }
    }
    reveal({ day: phase.startDate });
    setSelected({ kind: "phase", id: phase.id });
    setEditing({ sel: { kind: "phase", id: phase.id }, fresh: true });
    toast(t("toast.phaseAdded", { name: phase.name }), {
      id: "timeline-change",
      action: {
        label: t("toast.undo"),
        onClick: () => {
          setModel((m) => ({ ...m, phases: m.phases.filter((p) => p.id !== phase.id) }));
          setEditing(null);
          setSelected(null);
          void run(() => deletePhase(phase.id)).then((r) => !r.ok && fail(r));
        },
      },
    });
  }, [projectId, today, run, fail, t, applyOrder]);

  const addMilestoneNow = useCallback(async (at?: { date: ISODate; phaseId: string | null }) => {
    const before = modelRef.current;
    const phase = !at && selected?.kind === "phase" ? before.phases.find((p) => p.id === selected.id) : undefined;
    const date = at?.date ?? (phase ? phase.endDate : today);
    const phaseId = at ? at.phaseId : (phase?.id ?? null);
    const res = await run(() => addMilestone(projectId, { name: t("defaultMilestone"), date, phaseId }));
    if (!res.ok) return fail(res);
    const ms = res.data;
    setModel((m) => ({ ...m, milestones: [...m.milestones, ms] }));
    reveal({ day: ms.date });
    setSelected({ kind: "milestone", id: ms.id });
    setEditing({ sel: { kind: "milestone", id: ms.id }, fresh: true });
    toast(t("toast.milestoneAdded"), {
      id: "timeline-change",
      action: {
        label: t("toast.undo"),
        onClick: () => {
          setModel((m) => ({ ...m, milestones: m.milestones.filter((x) => x.id !== ms.id) }));
          setEditing(null);
          setSelected(null);
          void run(() => deleteMilestone(ms.id)).then((r) => !r.ok && fail(r));
        },
      },
    });
  }, [projectId, today, selected, run, fail, t]);

  const removePhase = useCallback(
    async (id: string) => {
      const before = modelRef.current;
      const phase = before.phases.find((p) => p.id === id);
      if (!phase) return;
      const tasksOfPhase = before.tasks.filter((x) => x.phaseId === id);
      const milestoneIds = before.milestones.filter((m) => m.phaseId === id).map((m) => m.id);
      const links = before.dependencies.filter((d) => d.phaseId === id || d.dependsOnId === id);
      setEditing(null);
      setSelected(null);
      setModel((m) => ({
        ...m,
        phases: m.phases.filter((p) => p.id !== id),
        dependencies: m.dependencies.filter((d) => d.phaseId !== id && d.dependsOnId !== id),
        milestones: m.milestones.map((x) => (x.phaseId === id ? { ...x, phaseId: null } : x)),
        tasks: m.tasks.filter((x) => x.phaseId !== id),
      }));
      const res = await run(() => deletePhase(id));
      if (!res.ok) {
        setModel(before);
        return fail(res);
      }
      const snapshot: PhaseSnapshot = res.data;
      toast(t("toast.phaseDeleted", { name: phase.name }), {
        id: "timeline-change",
        action: {
          label: t("toast.undo"),
          onClick: () => {
            setModel((m) => ({
              ...m,
              phases: [...m.phases, phase],
              dependencies: [...m.dependencies, ...links.filter((d) => m.phases.some((p) => p.id === (d.phaseId === id ? d.dependsOnId : d.phaseId)))],
              milestones: m.milestones.map((x) => (milestoneIds.includes(x.id) ? { ...x, phaseId: id } : x)),
              tasks: [...m.tasks, ...tasksOfPhase],
            }));
            void run(async () => {
              const restored = await restorePhase(snapshot);
              if (!restored.ok) return restored;
              if (snapshot.taskIds.length) await restoreTaskPhases(id, snapshot.taskIds);
              return restored;
            }).then((r) => {
              if (!r.ok) {
                setModel(before);
                fail(r);
              }
            });
          },
        },
      });
    },
    [run, fail, t],
  );

  const removeMilestone = useCallback(
    async (id: string) => {
      const before = modelRef.current;
      const ms = before.milestones.find((x) => x.id === id);
      if (!ms) return;
      setEditing(null);
      setSelected(null);
      setModel((m) => ({ ...m, milestones: m.milestones.filter((x) => x.id !== id) }));
      const res = await run(() => deleteMilestone(id));
      if (!res.ok) {
        setModel((m) => ({ ...m, milestones: [...m.milestones, ms] }));
        return fail(res);
      }
      toast(t("toast.milestoneDeleted", { name: ms.name }), {
        id: "timeline-change",
        action: {
          label: t("toast.undo"),
          onClick: () => {
            setModel((m) => ({ ...m, milestones: [...m.milestones, ms] }));
            void run(() => restoreMilestone(res.data)).then((r) => !r.ok && fail(r));
          },
        },
      });
    },
    [run, fail, t],
  );

  const linkPhases = useCallback(
    async (phaseId: string, dependsOnId: string) => {
      const before = modelRef.current;
      const verdict = checkDependency(before.dependencies, phaseId, dependsOnId);
      if (!verdict.ok) return void toast.error(verdict.reason === "cycle" ? t("errors.cycle") : verdict.reason === "self" ? t("errors.self") : t("errors.duplicate"));
      const change = planDependency(before, phaseId, dependsOnId);
      const localUndo = invertChange(before, change);
      setModel((m) => ({ ...applyChange(m, change), dependencies: [...m.dependencies, { phaseId, dependsOnId }] }));
      const res = await run(() => addDependency(phaseId, dependsOnId));
      if (!res.ok) {
        setModel((m) => ({ ...applyChange(m, localUndo), dependencies: m.dependencies.filter((d) => !(d.phaseId === phaseId && d.dependsOnId === dependsOnId)) }));
        return fail(res);
      }
      setModel((m) => applyChange(applyChange(m, localUndo), res.data.change));
      const name = before.phases.find((p) => p.id === phaseId)?.name ?? "";
      const after = before.phases.find((p) => p.id === dependsOnId)?.name ?? "";
      toast(t("toast.linked", { name, after }), {
        id: "timeline-change",
        action: {
          label: t("toast.undo"),
          onClick: () => {
            setModel((m) => ({ ...applyChange(m, res.data.undo), dependencies: m.dependencies.filter((d) => !(d.phaseId === phaseId && d.dependsOnId === dependsOnId)) }));
            void run(() => removeDependency(phaseId, dependsOnId, res.data.undo)).then((r) => !r.ok && fail(r));
          },
        },
      });
    },
    [run, fail, t],
  );

  const unlinkPhases = useCallback(
    async (phaseId: string, dependsOnId: string) => {
      const link = { phaseId, dependsOnId };
      setModel((m) => ({ ...m, dependencies: m.dependencies.filter((d) => !(d.phaseId === phaseId && d.dependsOnId === dependsOnId)) }));
      const res = await run(() => removeDependency(phaseId, dependsOnId));
      if (!res.ok) {
        setModel((m) => ({ ...m, dependencies: [...m.dependencies, link] }));
        return fail(res);
      }
      toast(t("toast.unlinked"), {
        id: "timeline-change",
        action: {
          label: t("toast.undo"),
          onClick: () => {
            setModel((m) => ({ ...m, dependencies: [...m.dependencies, link] }));
            void run(() => addDependency(phaseId, dependsOnId)).then((r) => {
              if (!r.ok) {
                setModel((m) => ({ ...m, dependencies: m.dependencies.filter((d) => !(d.phaseId === phaseId && d.dependsOnId === dependsOnId)) }));
                fail(r);
              }
            });
          },
        },
      });
    },
    [run, fail, t],
  );

  /** Tasks change through the shared task actions; the chart only mirrors it (`patch` null takes the task off). */
  const changeTask = useCallback(
    async (id: string, patch: Partial<ChartTask> | null, save: () => Promise<{ ok: true } | { ok: false; error: TaskErrorCode }>, undo: () => Promise<{ ok: true } | { ok: false; error: TaskErrorCode }>, message: string) => {
      const task = modelRef.current.tasks.find((x) => x.id === id);
      if (!task) return false;
      const put = (next: ChartTask | null) =>
        setModel((m) => {
          const at = m.tasks.findIndex((x) => x.id === id);
          if (!next) return { ...m, tasks: m.tasks.filter((x) => x.id !== id) };
          return { ...m, tasks: at === -1 ? [...m.tasks, next] : m.tasks.map((x) => (x.id === id ? next : x)) };
        });
      put(patch && { ...task, ...patch });
      const res = await run(save);
      if (!res.ok) {
        put(task);
        toast.error(taskError(res.error));
        return false;
      }
      toast(message, {
        id: "timeline-change",
        action: {
          label: t("toast.undo"),
          onClick: () => {
            put(task);
            void run(undo).then((r) => !r.ok && toast.error(taskError(r.error)));
          },
        },
      });
      return true;
    },
    [run, t, taskError],
  );

  const empty = model.phases.length === 0 && model.milestones.length === 0;
  // Nothing left to show: the page comes back.
  if (empty && full) setFull(false);

  // ── Palette requests ───────────────────────────────────────────────────────

  const handleRequest = (kind: TimelineRequest) => {
    if (kind === "phase") void addPhaseNow();
    else if (kind === "milestone") void addMilestoneNow();
    else if (empty) return;
    else if (kind === "menu") openMenuFor();
    else if (kind === "fit") zoomTo("fit");
    else if (kind === "zoomIn") zoomBy(1);
    else if (kind === "zoomOut") zoomBy(-1);
    else if (kind === "full") setFull(true);
    else openExport();
  };
  const handleRef = useRef(handleRequest);
  useEffect(() => {
    handleRef.current = handleRequest;
  });
  useEffect(() => {
    const check = () => {
      const kind = timelineOffer.take();
      if (kind) handleRef.current(kind);
    };
    check();
    const off = timelineOffer.subscribe(check);
    return () => void off();
  }, []);

  // ── Keyboard ───────────────────────────────────────────────────────────────

  const items = useMemo(
    () => [
      ...sortPhases(model.phases).map((p) => `phase:${p.id}`),
      ...[...model.milestones].sort((a, b) => a.date.localeCompare(b.date)).map((m) => `milestone:${m.id}`),
    ],
    [model.phases, model.milestones],
  );

  function step(dir: 1 | -1) {
    releaseTabFocus();
    const current = selected ? `${selected.kind}:${selected.id}` : null;
    const next = stepId(items, current, dir);
    if (!next) return;
    const [kind, id] = next.split(":") as ["phase" | "milestone", string];
    setSelected({ kind, id });
    const day = kind === "phase" ? model.phases.find((p) => p.id === id)?.startDate : model.milestones.find((m) => m.id === id)?.date;
    if (day) reveal({ day: day });
  }

  function nudge(e: KeyboardEvent, dir: 1 | -1) {
    if (!selected) return;
    const { mode, days } = nudgeKeys(e, dir);
    if (selected.kind === "phase") {
      const p = model.phases.find((x) => x.id === selected.id);
      if (!p) return;
      const range = nudgeRange({ startDate: p.startDate, endDate: p.endDate }, mode, days);
      reveal({ day: mode === "resize" ? range.endDate : range.startDate });
      void commitPhase(p.id, range);
    } else if (mode === "move") {
      const m = model.milestones.find((x) => x.id === selected.id);
      if (!m) return;
      const date = moveRange({ startDate: m.date, endDate: m.date }, days).startDate;
      reveal({ day: date });
      void commitMilestoneDate(m.id, date);
    }
  }

  useEffect(trackKeys, []);
  // Esc closes what is on top first. By the time the hotkey runs, a popover has already closed itself,
  // so whether the key is ours is decided before anyone else sees it.
  const escIsOurs = useRef(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") escIsOurs.current = !dialogOpen();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const active = () => !editing && !dialogOpen();
  const guard = (list: Hotkey[]): Hotkey[] =>
    list.map((hk) => ({ ...hk, handler: (e) => !followsGoKey(e) && active() && hk.handler(e) }));
  // The handlers only run on key presses; they read the latest model through a ref.
  useHotkeys(
    // eslint-disable-next-line react-hooks/refs
    guard([
      { keys: "j", handler: () => step(1) },
      { keys: "k", handler: () => step(-1) },
      { keys: "arrowdown", handler: () => step(1) },
      { keys: "arrowup", handler: () => step(-1) },
      ...(empty
        ? []
        : [
            { keys: "+", handler: () => zoomBy(1) },
            { keys: "=", handler: () => zoomBy(1) },
            { keys: "-", handler: () => zoomBy(-1) },
            { keys: "0", handler: () => zoomTo("fit") },
            { keys: "f", handler: () => setFull(!full) },
            { keys: "shift+e", handler: openExport },
            { keys: "contextmenu", handler: menuKey },
            { keys: "shift+f10", handler: menuKey },
          ]),
      ...(selected
        ? ([
            { keys: "alt+arrowup", handler: () => selected.kind === "phase" && movePhase(selected.id, -1) },
            { keys: "alt+arrowdown", handler: () => selected.kind === "phase" && movePhase(selected.id, 1) },
            { keys: "alt+arrowright", handler: (e) => nudge(e, 1) },
            { keys: "alt+arrowleft", handler: (e) => nudge(e, -1) },
            { keys: "shift+arrowright", handler: (e) => nudge(e, 1) },
            { keys: "shift+arrowleft", handler: (e) => nudge(e, -1) },
            { keys: "arrowright", handler: (e) => nudge(e, 1) },
            { keys: "arrowleft", handler: (e) => nudge(e, -1) },
            {
              keys: "enter",
              handler: (e) => {
                const target = e.target as HTMLElement | null;
                if (target && ["BUTTON", "A", "INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)) return;
                setEditing({ sel: selected, fresh: false });
              },
            },
            { keys: "e", handler: () => setEditing({ sel: selected, fresh: false }) },
            { keys: "delete", handler: () => void (selected.kind === "phase" ? removePhase(selected.id) : removeMilestone(selected.id)) },
            { keys: "backspace", handler: () => void (selected.kind === "phase" ? removePhase(selected.id) : removeMilestone(selected.id)) },
          ] satisfies Hotkey[])
        : []),
      ...(selected || full
        ? [
            {
              keys: "escape",
              handler: () => {
                if (!escIsOurs.current) return;
                if (selected) setSelected(null);
                else setFull(false);
              },
            },
          ]
        : []),
    ]),
  );

  // ── Render ─────────────────────────────────────────────────────────────────


  const menuContent = useMenuContent({
    target: menu?.target ?? null,
    model,
    today,
    zoom,
    full,
    expanded,
    fmtLocale: locale,
    actions: {
      edit: (sel) => {
        setSelected(sel);
        setEditing({ sel, fresh: false });
      },
      addTask: (phase) => openQuickAdd(`#"${`${projectName}-${phase.name}`.replaceAll('"', "")}" `),
      toggleTasks: toggleExpanded,
      expandAll: (open) => setExpanded(open ? new Set(model.phases.map((p) => p.id)) : new Set()),
      addPhase: (want) => void addPhaseNow(want),
      addMilestone: (at) => void addMilestoneNow(at),
      color: (id, color) => void recolorPhase(id, color),
      link: (id, afterId, on) => void (on ? linkPhases(id, afterId) : unlinkPhases(id, afterId)),
      reorder: (id, index) => void reorderPhase(id, index),
      movePhase: (id, range) => void commitPhase(id, range),
      moveMilestone: (id, day) => void commitMilestoneDate(id, day),
      attach: (id, phaseId) => void attachMilestone(id, phaseId),
      removePhase: (id) => void removePhase(id),
      removeMilestone: (id) => void removeMilestone(id),
      openTask: (id) => taskDetail.open(id),
      finishTask: (task, done) =>
        void changeTask(
          task.id,
          { status: done ? "done" : "open" },
          () => setTaskStatus(task.id, done ? "done" : "open"),
          () => setTaskStatus(task.id, done ? "open" : "done"),
          t(done ? "toast.taskDone" : "toast.taskReopened", { name: task.title }),
        ).then((ok) => ok && done && buddy.celebrate()),
      phaseTask: (task, phaseId) =>
        void changeTask(
          task.id,
          phaseId ? { phaseId } : null,
          () => setTaskPhase(task.id, phaseId),
          () => setTaskPhase(task.id, task.phaseId),
          t("toast.moved", { name: task.title }),
        ),
      today: scrollToToday,
      zoom: (z) => zoomTo(z),
      full: () => setFull(!full),
      export: openExport,
    },
  });

  if (empty) {
    return (
      <div className="mx-auto max-w-md py-10">
        <EmptyState icon={CalendarRange}>
          <span className="block text-foreground">{t("empty.title")}</span>
          <span className="mt-1 block">{t("empty.body")}</span>
        </EmptyState>
        <div className="mt-4 text-center">
          <Button onClick={() => void addPhaseNow()}>
            <Plus />
            {t("addPhase")}
          </Button>
        </div>
      </div>
    );
  }

  const phase = editing?.sel.kind === "phase" ? model.phases.find((p) => p.id === editing.sel.id) : undefined;
  const milestone: TimelineMilestone | undefined =
    editing?.sel.kind === "milestone" ? model.milestones.find((m) => m.id === editing.sel.id) : undefined;

  return (
    <div
      ref={frameRef}
      role={full ? "region" : undefined}
      aria-label={full ? t("full.label", { name: projectName }) : undefined}
      data-timeline-full={full || undefined}
      className={cn(
        full
          ? "fixed inset-0 z-[45] flex animate-in flex-col gap-3 bg-background p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] duration-200 fade-in-0 sm:p-4"
          : "space-y-3",
      )}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {full && <h2 className="mr-2 max-w-64 truncate text-base font-semibold max-sm:w-full max-sm:max-w-none">{projectName}</h2>}
        <Button size="sm" variant="outline" onClick={() => void addPhaseNow()}>
          <Plus />
          {t("addPhase")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void addMilestoneNow()}>
          <Diamond />
          {t("addMilestone")}
        </Button>
        <div className="ml-auto flex flex-wrap items-center gap-2 max-sm:w-full">
          <Button size="sm" variant="ghost" onClick={scrollToToday}>
            {t("today")}
          </Button>
          <div
            role="group"
            aria-label={t("zoom.label")}
            title={t("zoom.hint")}
            className="inline-flex shrink-0 rounded-lg bg-muted p-0.5 max-sm:order-last max-sm:w-full"
          >
            {(["fit", ...[...DETAILS].reverse()] as const).map((z) => (
              <button
                key={z}
                type="button"
                aria-pressed={zoom === z}
                onClick={() => zoomTo(z)}
                className={cn(
                  "inline-flex h-7 items-center justify-center rounded-md px-2.5 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 max-sm:flex-1 max-sm:px-1 max-sm:text-xs",
                  zoom === z && "bg-background text-foreground shadow-xs",
                )}
              >
                {t(`zoom.${z}`)}
              </button>
            ))}
          </div>
          <Button size="sm" variant="ghost" onClick={openExport}>
            <Download />
            {t("export.open")}
          </Button>
          {/* Holding a phase opens the same menu; this is the way to find it on a touch screen. */}
          <Button size="icon-sm" variant="ghost" className="hidden pointer-coarse:inline-flex max-sm:ml-auto" onClick={(e) => openMenuFor(e.currentTarget)} aria-label={t("menu.open")} title={t("menu.open")}>
            <Ellipsis />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            className="max-sm:pointer-fine:ml-auto"
            onClick={() => setFull(!full)}
            aria-label={t(full ? "full.exit" : "full.enter")}
            title={t(full ? "full.exitHint" : "full.enterHint")}
          >
            {full ? <Minimize2 /> : <Maximize2 />}
          </Button>
        </div>
      </div>

      <div
        ref={attachScroller}
        {...menuGesture}
        {...dragScroll}
        className={cn("overflow-x-auto data-[pan=on]:cursor-grabbing data-[pan=ready]:cursor-grab data-[pan=on]:[&_*]:cursor-grabbing! pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none] overscroll-x-contain rounded-xl border bg-card", full && "min-h-0 flex-1 overflow-y-auto overscroll-contain")}
        data-timeline-scroller
      >
        <TimelineChart
          model={display}
          baseModel={model}
          scale={scale}
          today={today}
          weekStartsOn={weekStartsOn}
          selected={selected}
          expanded={expanded}
          onToggleExpanded={toggleExpanded}
          onSelect={(sel) => {
            setSelected(sel);
            setEditing(null);
          }}
          onEdit={(sel) => {
            setSelected(sel);
            setEditing({ sel, fresh: false });
          }}
          onPreview={setPreview}
          onCommitPhase={(id, range) => void commitPhase(id, range)}
          onCommitMilestone={(id, date) => void commitMilestoneDate(id, date)}
          onReorderPhase={(id, index) => void reorderPhase(id, index)}
          shuffling={shuffling}
          onShuffle={shuffle}
          onReveal={(day) => reveal({ day })}
          minHeight={full ? view.height : 0}
          editing={editing ? editing.sel : null}
          onCloseEditor={() => setEditing(null)}
          scrollerRef={scrollerRef}
          renderEditor={() => {
            if (phase) {
              const range = { startDate: phase.startDate, endDate: phase.endDate };
              return (
                <PhaseEditor
                  phase={phase}
                  phases={sortPhases(model.phases)}
                  dependsOn={model.dependencies.filter((d) => d.phaseId === phase.id).map((d) => d.dependsOnId)}
                  progress={phaseProgress(model.tasks.filter((x) => x.phaseId === phase.id))}
                  fresh={editing?.fresh ?? false}
                  onMove={(dir) => movePhase(phase.id, dir)}
                  onRename={(name) => void renamePhase(phase.id, name)}
                  onColor={(color) => void recolorPhase(phase.id, color)}
                  onStart={(day) =>
                    void commitPhase(phase.id, day <= range.endDate ? resizeRange(range, "start", day) : moveRange(range, diffDays(range.startDate, day)))
                  }
                  onEnd={(day) => (day < range.startDate ? toast.error(t("errors.endBeforeStart")) : void commitPhase(phase.id, resizeRange(range, "end", day)))}
                  onAddDependency={(id) => void linkPhases(phase.id, id)}
                  onRemoveDependency={(id) => void unlinkPhases(phase.id, id)}
                  onAddMilestone={() => void addMilestoneNow()}
                  onDelete={() => void removePhase(phase.id)}
                />
              );
            }
            if (milestone) {
              return (
                <MilestoneEditor
                  milestone={milestone}
                  phases={sortPhases(model.phases)}
                  fresh={editing?.fresh ?? false}
                  onRename={(name) => void renameMilestone(milestone.id, name)}
                  onDate={(day) => void commitMilestoneDate(milestone.id, day)}
                  onPhase={(id) => void attachMilestone(milestone.id, id)}
                  onDelete={() => void removeMilestone(milestone.id)}
                />
              );
            }
            return null;
          }}
        />
      </div>
      <p className={cn("hidden text-xs text-muted-foreground pointer-fine:block", full && "shrink-0 max-md:hidden!")}>{t("hint")}</p>
      {menu && menuContent && <ItemMenu state={menu} content={menuContent} onClose={() => setMenu((m) => m && { ...m, open: false })} />}
      {exporting && (
        <TimelineExportDialog
          title={projectName}
          model={model}
          visible={exporting}
          zoom={scale.zoom}
          today={today}
          weekStartsOn={weekStartsOn}
          onClose={() => setExporting(null)}
        />
      )}
    </div>
  );
}
