"use client";

import { CalendarRange, Diamond, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { followsGoKey, trackKeys } from "@/features/tasks/lib/go-keys";
import { useTaskErrorMessage } from "@/features/tasks/use-task-error";
import { useHotkeys, type Hotkey } from "@/lib/keyboard/use-hotkeys";
import { restoreTaskPhases } from "@/server/tasks/actions";
import { cn } from "@/lib/utils";
import { nextColor } from "../../lib/colors";
import {
  addDays,
  applyChange,
  checkDependency,
  defaultPhaseRange,
  diffDays,
  fitRange,
  invertChange,
  makeScale,
  moveRange,
  nudgeKeys,
  nudgeRange,
  phaseProgress,
  planDependency,
  planPhaseChange,
  resizeRange,
  sortPhases,
  stepId,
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
  updateMilestone,
  updatePhase,
  type PhaseSnapshot,
  type TimelineErrorCode,
  type TimelineResult,
} from "../../timeline-actions";
import { TimelineChart, type Selection } from "./timeline-chart";
import { MilestoneEditor, PhaseEditor } from "./timeline-editor";

/** Arrow keys on a focused tab switch tabs; once the chart takes over the keys, the tab lets go of focus. */
function releaseTabFocus() {
  const el = document.activeElement;
  if (el instanceof HTMLElement && el.getAttribute("role") === "tab") el.blur();
}

function dialogOpen() {
  return document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
}

/**
 * The project's Gantt chart: phases as bars (with their tasks underneath when expanded), milestones as
 * diamonds, finish-to-start arrows, a today line and per-phase progress. Drag to plan; every change is
 * optimistic with an undo toast, and moving a phase later pushes the phases after it along.
 */
export function ProjectTimeline({
  projectId,
  data,
  today,
  weekStartsOn,
}: {
  projectId: string;
  data: TimelineData;
  today: ISODate;
  weekStartsOn: number;
}) {
  const t = useTranslations("projects.timeline");
  const taskError = useTaskErrorMessage();
  const [zoom, setZoom] = useTimelineZoom();

  const [model, setModel] = useState(data);
  const [seen, setSeen] = useState(data);
  const [busy, setBusy] = useState(0);
  const [selected, setSelected] = useState<Selection>(null);
  const [editing, setEditing] = useState<{ sel: NonNullable<Selection>; fresh: boolean } | null>(null);
  const [preview, setPreview] = useState<TimelineChange | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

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
  const scrollerRef = useRef<HTMLDivElement>(null);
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
    return fitRange(items, today, zoom, weekStartsOn);
  }, [model.phases, model.milestones, today, zoom, weekStartsOn]);

  const display = useMemo(() => (preview ? applyChange(model, preview) : model), [model, preview]);
  const scale = useMemo(() => {
    // While dragging, the chart grows to the right so a bar can be pulled past the end.
    let end = baseScale.end;
    if (preview) {
      for (const p of preview.phases) if (addDays(p.endDate, 14) > end) end = addDays(p.endDate, 14);
      for (const m of preview.milestones) if (addDays(m.date, 14) > end) end = addDays(m.date, 14);
    }
    return makeScale({ start: baseScale.start, end }, zoom);
  }, [baseScale, preview, zoom]);

  // Keep what is on screen in place when the chart's start moves (a phase added or moved before it).
  const lastStart = useRef<{ start: ISODate; zoom: Zoom } | null>(null);
  useLayoutEffect(() => {
    const prev = lastStart.current;
    lastStart.current = { start: scale.start, zoom };
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (!prev) {
      // First paint: show the start of the plan, or today when the plan is already well under way.
      const labelW = scroller.querySelector<HTMLElement>("[data-timeline-label-col]")?.offsetWidth ?? 0;
      const visible = scroller.clientWidth - labelW;
      const starts = modelRef.current.phases.map((p) => p.startDate).sort();
      const planStart = starts[0] ? xOf(scale, starts[0]) - 2 * scale.pxPerDay : 0;
      const inRange = today >= scale.start && today <= scale.end;
      const todayX = inRange ? xOf(scale, today) : null;
      const target = todayX !== null && todayX > planStart + visible * 0.8 ? todayX - visible * 0.3 : planStart;
      scroller.scrollLeft = Math.max(0, target);
    } else if (prev.zoom !== zoom) {
      const inRange = today >= scale.start && today <= scale.end;
      scroller.scrollLeft = Math.max(0, inRange ? xOf(scale, today) - 7 * scale.pxPerDay : 0);
    } else if (prev.start !== scale.start) {
      scroller.scrollLeft += diffDays(scale.start, prev.start) * scale.pxPerDay;
    }
  }, [scale, zoom, today]);

  // Scroll a day into view after something was added or moved with the keyboard.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!revealAsk || !scroller || revealed.current === revealAsk) return;
    revealed.current = revealAsk;
    const x = xOf(scale, revealAsk.day);
    const labelW = scroller.querySelector<HTMLElement>("[data-timeline-label-col]")?.offsetWidth ?? 0;
    const visibleStart = scroller.scrollLeft;
    const visibleEnd = scroller.scrollLeft + scroller.clientWidth - labelW;
    if (x < visibleStart + 20 || x > visibleEnd - 120) scroller.scrollTo({ left: Math.max(0, x - 120), behavior: "smooth" });
  }, [revealAsk, scale]);

  function scrollToToday() {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (today < scale.start || today > scale.end) return void toast(t("todayOutside"));
    scroller.scrollTo({ left: Math.max(0, xOf(scale, today) - 7 * scale.pxPerDay), behavior: "smooth" });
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

  const addPhaseNow = useCallback(async () => {
    const before = modelRef.current;
    const range = defaultPhaseRange(before.phases, today);
    const res = await run(() =>
      addPhase(projectId, {
        name: t("defaultPhase", { n: before.phases.length + 1 }),
        color: nextColor(before.phases.map((p) => p.color)),
        ...range,
      }),
    );
    if (!res.ok) return fail(res);
    const phase = res.data;
    setModel((m) => ({ ...m, phases: [...m.phases, phase] }));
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
  }, [projectId, today, run, fail, t]);

  const addMilestoneNow = useCallback(async () => {
    const before = modelRef.current;
    const phase = selected?.kind === "phase" ? before.phases.find((p) => p.id === selected.id) : undefined;
    const date = phase ? phase.endDate : today;
    const res = await run(() => addMilestone(projectId, { name: t("defaultMilestone"), date, phaseId: phase?.id ?? null }));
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

  // ── Palette requests ───────────────────────────────────────────────────────

  const handleRequest = useCallback(
    (kind: TimelineRequest) => {
      if (kind === "phase") void addPhaseNow();
      else void addMilestoneNow();
    },
    [addPhaseNow, addMilestoneNow],
  );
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
      ...(selected
        ? ([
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
            { keys: "escape", handler: () => setSelected(null) },
          ] satisfies Hotkey[])
        : []),
    ]),
  );

  // ── Render ─────────────────────────────────────────────────────────────────

  const empty = model.phases.length === 0 && model.milestones.length === 0;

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
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => void addPhaseNow()}>
          <Plus />
          {t("addPhase")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void addMilestoneNow()}>
          <Diamond />
          {t("addMilestone")}
        </Button>
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={scrollToToday}>
            {t("today")}
          </Button>
          <div role="group" aria-label={t("zoom.label")} className="inline-flex shrink-0 rounded-lg bg-muted p-0.5">
            {(["weeks", "months"] as const).map((z) => (
              <button
                key={z}
                type="button"
                aria-pressed={zoom === z}
                onClick={() => setZoom(z)}
                className={cn(
                  "inline-flex h-7 items-center rounded-md px-2.5 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30",
                  zoom === z && "bg-background text-foreground shadow-xs",
                )}
              >
                {t(`zoom.${z}`)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div ref={scrollerRef} className="overflow-x-auto overscroll-x-contain rounded-xl border bg-card" data-timeline-scroller>
        <TimelineChart
          model={display}
          baseModel={model}
          scale={scale}
          today={today}
          weekStartsOn={weekStartsOn}
          selected={selected}
          expanded={expanded}
          onToggleExpanded={(id) =>
            setExpanded((prev) => {
              const next = new Set(prev);
              if (!next.delete(id)) next.add(id);
              return next;
            })
          }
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
      <p className="hidden text-xs text-muted-foreground pointer-fine:block">{t("hint")}</p>
    </div>
  );
}
