"use client";

import { ArrowLeft, ArrowRight, ChevronRight, GripVertical } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { projectColor, taskDetail } from "@/features/tasks";
import { cn } from "@/lib/utils";
import {
  addDays,
  daysForDrag,
  diffDays,
  headerCells,
  isWeekend,
  moveRange,
  moveTo,
  phaseProgress,
  planPhaseChange,
  resizeRange,
  sortPhases,
  spanDays,
  taskSpan,
  xOf,
  type DayRange,
  type ISODate,
  type Scale,
  type TimelineChange,
  type TimelineMilestone,
  type TimelineModel,
  type TimelinePhase,
  type TimelineTask,
} from "../../lib/timeline";
import { formatDay, headerLabel } from "../../lib/timeline-labels";
import { usePhaseSort, type SortBlock } from "./use-phase-sort";

export type Selection = { kind: "phase" | "milestone"; id: string } | null;

export const PHASE_H = 46;
const TASK_H = 28;
const MS_H = 38;
const HEAD_TOP_H = 26;
const HEAD_BOTTOM_H = 28;
const HEAD_H = HEAD_TOP_H + HEAD_BOTTOM_H;
/** How far up into the header the "Today" pill starts; the rest hangs over the first row. */
const PILL_DROP = 8;
const BAR_H = 26;
/** Dated tasks shown under an expanded phase before "+ N more". */
const TASK_ROWS_MAX = 25;

export type ChartModel = TimelineModel & { tasks: TimelineTask[] };

type RowBody =
  | { kind: "phase"; phase: TimelinePhase; h: number }
  | { kind: "task"; task: TimelineTask; phase: TimelinePhase; h: number }
  | { kind: "note"; phase: TimelinePhase; undated: number; more: number; h: number }
  | { kind: "milestones"; h: number };
type Row = RowBody & {
  top: number;
  /** Set on the phase being dragged to another row: `top` follows the pointer, `slot` is where it would land. */
  slot?: number;
};

/** Rows slide to their new places while phases are being reordered. */
const SLIDE = "transition-[top] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";

function buildRows(model: ChartModel, expanded: ReadonlySet<string>, order: readonly string[]): Row[] {
  const byId = new Map(model.phases.map((p) => [p.id, p]));
  const rows: Row[] = [];
  let top = 0;
  const push = (row: RowBody) => {
    rows.push({ ...row, top });
    top += row.h;
  };
  for (const id of order) {
    const phase = byId.get(id);
    if (!phase) continue;
    push({ kind: "phase", phase, h: PHASE_H });
    if (!expanded.has(phase.id)) continue;
    const own = model.tasks.filter((t) => t.phaseId === phase.id);
    const dated = own
      .filter((t) => taskSpan(t))
      .sort((a, b) => taskSpan(a)!.start.localeCompare(taskSpan(b)!.start) || a.title.localeCompare(b.title));
    for (const task of dated.slice(0, TASK_ROWS_MAX)) push({ kind: "task", task, phase, h: TASK_H });
    const undated = own.length - dated.length;
    const more = Math.max(0, dated.length - TASK_ROWS_MAX);
    if (undated > 0 || more > 0) push({ kind: "note", phase, undated, more, h: TASK_H });
  }
  if (model.milestones.some((m) => !m.phaseId || !model.phases.some((p) => p.id === m.phaseId))) {
    push({ kind: "milestones", h: MS_H });
  }
  return rows;
}

type Dragging = {
  kind: "move" | "start" | "end" | "milestone";
  id: string;
  pointerId: number;
  startX: number;
  origin: DayRange;
  moved: boolean;
  /** Was it already selected when the press began (then a plain click opens its editor). */
  wasSelected: boolean;
};

export function TimelineChart({
  model,
  baseModel,
  scale,
  today,
  weekStartsOn,
  selected,
  expanded,
  onToggleExpanded,
  onSelect,
  onEdit,
  onPreview,
  onCommitPhase,
  onCommitMilestone,
  onReorderPhase,
  shuffling,
  onShuffle,
  onReveal,
  minHeight = 0,
  editing,
  renderEditor,
  onCloseEditor,
  scrollerRef,
}: {
  /** What is drawn (the committed model with a drag preview applied). */
  model: ChartModel;
  /** The committed model: drags plan against it. */
  baseModel: ChartModel;
  scale: Scale;
  today: ISODate;
  weekStartsOn: number;
  selected: Selection;
  expanded: ReadonlySet<string>;
  onToggleExpanded: (phaseId: string) => void;
  onSelect: (sel: Selection) => void;
  onEdit: (sel: NonNullable<Selection>) => void;
  onPreview: (change: TimelineChange | null) => void;
  onCommitPhase: (id: string, range: DayRange) => void;
  onCommitMilestone: (id: string, date: ISODate) => void;
  /** Moves a phase to another row (0 = first). */
  onReorderPhase: (id: string, index: number) => void;
  /** Rows are on their way to new places: let them slide. */
  shuffling: boolean;
  /** Ask for such a slide (a dragged row going back). */
  onShuffle: () => void;
  /** Scroll this day into view. */
  onReveal: (day: ISODate) => void;
  /** The chart is at least this tall (it fills the window in full-window view). */
  minHeight?: number;
  /** The item whose editor popover is open. */
  editing: Selection;
  renderEditor: (sel: NonNullable<Selection>) => React.ReactNode;
  onCloseEditor: () => void;
  scrollerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const t = useTranslations("projects.timeline");
  const locale = useLocale();
  const areaRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Dragging | null>(null);

  const bodyRef = useRef<HTMLDivElement>(null);
  const { sort, press } = usePhaseSort({ bodyRef, scrollerRef, headHeight: HEAD_H, onDrop: onReorderPhase, onCancel: onShuffle });

  const phaseIds = useMemo(() => sortPhases(model.phases).map((p) => p.id), [model.phases]);
  const sortId = sort?.id;
  const sortIndex = sort?.index;
  // The dragged phase travels alone: its tasks fold away until it lands.
  const slots = useMemo(() => {
    if (sortId === undefined || sortIndex === undefined) return buildRows(model, expanded, phaseIds);
    const folded = new Set(expanded);
    folded.delete(sortId);
    return buildRows(model, folded, moveTo(phaseIds, sortId, sortIndex));
  }, [model, expanded, phaseIds, sortId, sortIndex]);
  const rows = useMemo(
    () => (sort ? slots.map((r) => (r.kind === "phase" && r.phase.id === sort.id ? { ...r, slot: r.top, top: sort.y } : r)) : slots),
    [slots, sort],
  );
  const lifted = rows.find((r) => r.slot !== undefined);

  // Elements keep their place in the DOM while rows slide (moving them would cut the transition short);
  // reading and Tab order catch up once everything has settled.
  const sliding = sort !== null || shuffling;
  const [domIds, setDomIds] = useState(phaseIds);
  if (!sliding && domIds.join() !== phaseIds.join()) setDomIds(phaseIds);
  const domRows = useMemo(() => {
    const rank = new Map(domIds.map((id, i) => [id, i]));
    const of = (r: Row) => (r.kind === "milestones" ? Infinity : (rank.get(r.phase.id) ?? domIds.length));
    return [...rows].sort((a, b) => (of(a) === of(b) ? 0 : of(a) - of(b)));
  }, [rows, domIds]);
  const slide = (row: Row) => sliding && row.slot === undefined && SLIDE;

  const rowsH = slots.reduce((n, r) => n + r.h, 0);
  const bodyH = Math.max(rowsH, minHeight - HEAD_H);

  function sortBlocks(): SortBlock[] {
    return phaseIds.map((id) => {
      const own = rows.filter((r) => r.kind !== "milestones" && r.phase.id === id);
      return { id, top: own[0]?.top ?? 0, h: own.reduce((n, r) => n + r.h, 0) };
    });
  }

  const px = scale.pxPerDay;

  const fmt = useCallback((day: ISODate, opts: Intl.DateTimeFormatOptions) => formatDay(locale, day, opts), [locale]);

  const progress = useMemo(() => {
    const map = new Map<string, ReturnType<typeof phaseProgress>>();
    for (const p of model.phases) map.set(p.id, phaseProgress(model.tasks.filter((x) => x.phaseId === p.id)));
    return map;
  }, [model]);

  const phaseRow = (id: string) => rows.find((r) => r.kind === "phase" && r.phase.id === id);
  const todayX = today >= scale.start && today <= scale.end ? xOf(scale, today) + px / 2 : null;

  // ── Dragging ───────────────────────────────────────────────────────────────

  function pointerX(e: React.PointerEvent) {
    return e.clientX - (areaRef.current?.getBoundingClientRect().left ?? 0);
  }

  function begin(e: React.PointerEvent, kind: Dragging["kind"], id: string, origin: DayRange) {
    // Ctrl + click is a right-click on a Mac.
    if (e.button !== 0 || e.ctrlKey) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const wasSelected = selected?.id === id;
    drag.current = { kind, id, pointerId: e.pointerId, startX: pointerX(e), origin, moved: false, wasSelected };
    if (!wasSelected) onSelect({ kind: kind === "milestone" ? "milestone" : "phase", id });
  }

  function rangeFor(d: Dragging, days: number): DayRange {
    const minStart = scale.start;
    let n = days;
    if (d.kind === "move" || d.kind === "milestone") {
      if (addDays(d.origin.startDate, n) < minStart) n = diffDays(d.origin.startDate, minStart);
      return moveRange(d.origin, n);
    }
    const edge = d.kind;
    const at = edge === "start" ? d.origin.startDate : d.origin.endDate;
    let to = addDays(at, n);
    if (to < minStart) to = minStart;
    return resizeRange(d.origin, edge, to);
  }

  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = pointerX(e) - d.startX;
    if (!d.moved && Math.abs(dx) < 4) return;
    d.moved = true;
    // Near the edges of the chart the view follows the pointer.
    const scroller = scrollerRef.current;
    if (scroller) {
      const r = scroller.getBoundingClientRect();
      if (e.clientX > r.right - 48) scroller.scrollLeft += 18;
      else if (e.clientX < r.left + (areaRef.current?.offsetLeft ?? 0) + 40) scroller.scrollLeft -= 18;
    }
    const range = rangeFor(d, daysForDrag(scale, dx));
    if (d.kind === "milestone") {
      onPreview({ phases: [], milestones: [{ id: d.id, date: range.startDate }] });
    } else {
      onPreview(planPhaseChange(baseModel, d.id, range));
    }
  }

  function finish(e: React.PointerEvent, cancelled = false) {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    onPreview(null);
    if (cancelled) return;
    const sel: NonNullable<Selection> = { kind: d.kind === "milestone" ? "milestone" : "phase", id: d.id };
    const range = rangeFor(d, daysForDrag(scale, pointerX(e) - d.startX));
    if (!d.moved || (range.startDate === d.origin.startDate && range.endDate === d.origin.endDate)) {
      // A click: select; clicking what is already selected opens its editor (the touch path).
      if (d.wasSelected) onEdit(sel);
      return;
    }
    if (d.kind === "milestone") onCommitMilestone(d.id, range.startDate);
    else onCommitPhase(d.id, range);
  }

  const dragHandlers = {
    onPointerMove: move,
    onPointerUp: (e: React.PointerEvent) => finish(e),
    onPointerCancel: (e: React.PointerEvent) => finish(e, true),
    onLostPointerCapture: (e: React.PointerEvent) => finish(e, true),
  };

  function cancelOnEscape(e: React.KeyboardEvent) {
    if (e.key === "Escape" && drag.current) {
      drag.current = null;
      onPreview(null);
    }
  }

  // ── Geometry of things ─────────────────────────────────────────────────────

  const editRect = (() => {
    if (!editing) return null;
    if (editing.kind === "phase") {
      const row = phaseRow(editing.id);
      const p = model.phases.find((x) => x.id === editing.id);
      if (!row || !p) return null;
      return { left: xOf(scale, p.startDate), width: Math.max(spanDays(p.startDate, p.endDate) * px, 6), top: row.top + (PHASE_H - BAR_H) / 2, height: BAR_H };
    }
    const m = model.milestones.find((x) => x.id === editing.id);
    if (!m) return null;
    const row = milestoneRow(m);
    return row ? { left: xOf(scale, m.date) + px / 2 - 8, width: 16, top: row.top + row.h / 2 - 8, height: 16 } : null;
  })();

  function milestoneRow(m: TimelineMilestone) {
    const attached = m.phaseId ? phaseRow(m.phaseId) : undefined;
    return attached ?? rows.find((r) => r.kind === "milestones");
  }

  /** Pixels a milestone's name may take before it runs into the next one. */
  function roomAfter(m: TimelineMilestone) {
    const next = orphanMilestones.filter((x) => x.id !== m.id && x.date >= m.date).reduce<ISODate | null>((d, x) => (d === null || x.date < d ? x.date : d), null);
    return next === null ? Infinity : xOf(scale, next) - xOf(scale, m.date) - 32;
  }

  const orphanMilestones = model.milestones.filter((m) => !m.phaseId || !model.phases.some((p) => p.id === m.phaseId));

  return (
    <div
      className={cn("relative [--label-w:10.5rem] sm:[--label-w:14rem]", minHeight > 0 && "lg:[--label-w:17rem]")}
      style={{ width: `calc(var(--label-w) + ${scale.width}px)` }}
      onKeyDown={cancelOnEscape}
    >
      {/* Header: two rows, by zoom level */}
      <div className="sticky top-0 z-30 flex border-b bg-card" style={{ height: HEAD_H }}>
        <div data-timeline-label-col className="sticky left-0 z-40 -mb-px flex w-(--label-w) shrink-0 items-end border-r border-b bg-card px-3 pb-1.5 text-xs font-medium text-muted-foreground">
          {t("columnPhases")}
        </div>
        <div className="relative shrink-0" style={{ width: scale.width }}>
          <HeaderCells scale={scale} weekStartsOn={weekStartsOn} />
          {todayX !== null && (
            <div className="pointer-events-none absolute inset-x-0 top-0 -bottom-px overflow-hidden">
              <TodayPill x={todayX} top={HEAD_H - PILL_DROP} />
            </div>
          )}
        </div>
      </div>

      {/* Body */}
      <div ref={bodyRef} className={cn("relative", sort && "select-none [&_*]:cursor-grabbing!")} style={{ height: bodyH }}>
        {/* Where a dragged phase would land */}
        {lifted && (
          <div
            aria-hidden
            className={cn("pointer-events-none absolute inset-x-0 z-[21] py-1", SLIDE)}
            style={{ top: lifted.slot, height: lifted.h }}
          >
            <div className="sticky left-1 h-full w-[calc(var(--label-w)-0.5rem)] rounded-lg border border-dashed border-primary/50 bg-primary/8" />
          </div>
        )}
        {/* The label column carries on below the last row */}
        {bodyH > rowsH && (
          <div aria-hidden className="absolute bottom-0 flex w-full" style={{ top: rowsH }}>
            <div className="sticky left-0 z-20 w-(--label-w) shrink-0 border-r bg-card" />
          </div>
        )}
        {/* Left column + row backgrounds */}
        {domRows.map((row) => (
          <div key={rowKey(row)} className={cn("group/row absolute flex w-full", slide(row))} style={{ top: row.top, height: row.h }}>
            <div
              data-timeline-menu={row.kind === "phase" || row.kind === "note" ? `phase:${row.phase.id}` : row.kind === "task" ? `task:${row.task.id}` : undefined}
              className={cn(
                "sticky left-0 z-20 w-(--label-w) shrink-0 border-r bg-card",
                row.kind !== "task" && row.kind !== "note" && "border-b",
                row.slot !== undefined && "z-[26] rounded-r-lg border-transparent shadow-lg ring-1 shadow-foreground/10 ring-primary/30",
              )}
            >
              <RowLabel
                row={row}
                selected={selected}
                expanded={expanded}
                progress={progress}
                onToggle={onToggleExpanded}
                onSelect={onSelect}
                onEdit={onEdit}
                index={row.kind === "phase" ? phaseIds.indexOf(row.phase.id) : 0}
                sortable={phaseIds.length > 1}
                lifted={row.slot !== undefined}
                onReorderPhase={onReorderPhase}
                onPress={(e, id, from) => press(e, id, sortBlocks(), from)}
                onReveal={onReveal}
                fmt={fmt}
                wide={minHeight > 0}
                thisYear={today.slice(0, 4)}
                t={t}
              />
            </div>
            <div
              className={cn(
                "shrink-0 transition-colors",
                (row.kind === "phase" || row.kind === "milestones") && "border-b",
                row.slot !== undefined && "border-transparent bg-primary/8",
              )}
              style={{ width: scale.width }}
            />
          </div>
        ))}

        {/* Chart area */}
        <div
          ref={areaRef}
          className="absolute top-0 bottom-0"
          style={{ left: "var(--label-w)", width: scale.width }}
        >
          {/* Column lines */}
          <GridLines scale={scale} weekStartsOn={weekStartsOn} />
          {todayX !== null && (
            <span className="pointer-events-none absolute top-0 bottom-0 z-[5] w-px bg-primary/70" style={{ left: todayX }} />
          )}
          {/* The part of the pill below the header: in here it slides under the phase names, which the header would paint over. */}
          {todayX !== null && (
            <div aria-hidden className="pointer-events-none sticky z-[8] h-0" style={{ top: HEAD_H }}>
              <TodayPill x={todayX} top={-PILL_DROP} />
            </div>
          )}

          <Arrows model={model} rows={rows} scale={scale} selected={selected} height={bodyH} sliding={sliding} liftedId={sortId} />

          {domRows.map((row) => {
            if (row.kind === "phase") {
              const p = row.phase;
              const pr = progress.get(p.id)!;
              const width = Math.max(spanDays(p.startDate, p.endDate) * px, 6);
              const color = projectColor(p.color);
              const isSelected = selected?.kind === "phase" && selected.id === p.id;
              const handle = Math.min(8, Math.floor(width / 3));
              const range = { startDate: p.startDate, endDate: p.endDate };
              return (
                <div key={p.id} className={cn("absolute", slide(row), row.slot !== undefined && "z-[12] drop-shadow-md")} style={{ left: 0, top: row.top, width: scale.width, height: row.h }}>
                  <div
                    role="button"
                    tabIndex={-1}
                    data-timeline-item={`phase:${p.id}`}
                    data-timeline-menu={`phase:${p.id}`}
                    aria-pressed={isSelected}
                    aria-label={t("barLabel", { name: p.name, start: fmt(p.startDate, { dateStyle: "medium" }), end: fmt(p.endDate, { dateStyle: "medium" }) })}
                    title={`${p.name}\n${fmt(p.startDate, { dateStyle: "medium" })} – ${fmt(p.endDate, { dateStyle: "medium" })}`}
                    onPointerDown={(e) => begin(e, "move", p.id, range)}
                    onDoubleClick={() => onEdit({ kind: "phase", id: p.id })}
                    {...dragHandlers}
                    className={cn(
                      "absolute flex cursor-grab touch-pan-y items-center overflow-clip rounded-md border text-xs outline-none select-none active:cursor-grabbing",
                      isSelected && "z-10 ring-2 ring-ring/70 ring-offset-1 ring-offset-card",
                    )}
                    style={{
                      left: xOf(scale, p.startDate),
                      width,
                      top: (PHASE_H - BAR_H) / 2,
                      height: BAR_H,
                      borderColor: `color-mix(in oklch, ${color} 65%, transparent)`,
                      backgroundColor: `color-mix(in oklch, ${color} 24%, transparent)`,
                      touchAction: isSelected ? "none" : undefined,
                    }}
                  >
                    {pr.total > 0 && (
                      <span
                        aria-hidden
                        className="absolute inset-y-0 left-0"
                        style={{ width: `${pr.ratio * 100}%`, backgroundColor: `color-mix(in oklch, ${color} 78%, transparent)` }}
                      />
                    )}
                    {pr.total > 0 && width >= 52 && (
                      <span
                        className="sticky left-[calc(var(--label-w)+0.5rem)] z-[1] mr-auto ml-2.5 rounded bg-background/85 px-1 text-[11px] leading-4 font-medium text-foreground tabular-nums"
                        title={t("progress", { done: pr.done, total: pr.total })}
                      >
                        {pr.done}/{pr.total}
                      </span>
                    )}
                    {handle >= 3 && (
                      <>
                        <span
                          aria-hidden
                          className="absolute inset-y-0 left-0 z-[2] cursor-ew-resize hover:bg-foreground/15"
                          style={{ width: handle }}
                          onPointerDown={(e) => begin(e, "start", p.id, range)}
                          {...dragHandlers}
                        />
                        <span
                          aria-hidden
                          className="absolute inset-y-0 right-0 z-[2] cursor-ew-resize hover:bg-foreground/15"
                          style={{ width: handle }}
                          onPointerDown={(e) => begin(e, "end", p.id, range)}
                          {...dragHandlers}
                        />
                      </>
                    )}
                  </div>
                  {model.milestones
                    .filter((m) => m.phaseId === p.id)
                    .map((m) => (
                      <Diamond
                        key={m.id}
                        m={m}
                        scale={scale}
                        top={row.h / 2}
                        color={color}
                        selected={selected?.kind === "milestone" && selected.id === m.id}
                        begin={begin}
                        dragHandlers={dragHandlers}
                        onEdit={onEdit}
                        fmt={fmt}
                        label={false}
                      />
                    ))}
                </div>
              );
            }
            if (row.kind === "task") {
              const span = taskSpan(row.task)!;
              const color = projectColor(row.phase.color);
              const done = row.task.status === "done";
              return (
                <div key={`t${row.task.id}`} className={cn("absolute", slide(row))} style={{ left: 0, top: row.top, width: scale.width, height: row.h }}>
                  <button
                    type="button"
                    onClick={() => taskDetail.open(row.task.id)}
                    data-timeline-menu={`task:${row.task.id}`}
                    title={row.task.title}
                    aria-label={row.task.title}
                    className={cn("absolute rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50", span.dot ? "size-2.5" : "h-2.5")}
                    style={{
                      left: span.dot ? xOf(scale, span.start) + px / 2 - 5 : xOf(scale, span.start),
                      width: span.dot ? undefined : Math.max(spanDays(span.start, span.end) * px, 6),
                      top: row.h / 2 - 5,
                      backgroundColor: done ? `color-mix(in oklch, ${color} 35%, transparent)` : color,
                      opacity: done ? 0.8 : 0.9,
                    }}
                  />
                </div>
              );
            }
            if (row.kind === "milestones") {
              return (
                <div key="ms" className={cn("absolute", slide(row))} style={{ left: 0, top: row.top, width: scale.width, height: row.h }}>
                  {orphanMilestones.map((m) => (
                    <Diamond
                      key={m.id}
                      m={m}
                      scale={scale}
                      top={row.h / 2}
                      color={null}
                      selected={selected?.kind === "milestone" && selected.id === m.id}
                      begin={begin}
                      dragHandlers={dragHandlers}
                      onEdit={onEdit}
                      fmt={fmt}
                      label
                      room={roomAfter(m)}
                    />
                  ))}
                </div>
              );
            }
            return null;
          })}

          {!sliding && <OffScreen rows={rows} scale={scale} scrollerRef={scrollerRef} onReveal={onReveal} />}

          {editRect && editing && (
            <Popover open onOpenChange={(open) => !open && onCloseEditor()}>
              <PopoverAnchor asChild>
                <span aria-hidden className="pointer-events-none absolute" style={editRect} />
              </PopoverAnchor>
              <PopoverContent
                align="start"
                side="bottom"
                collisionPadding={12}
                className="w-80 max-w-[calc(100vw-1.5rem)] p-0"
                onOpenAutoFocus={(e) => e.preventDefault()}
              >
                {renderEditor(editing)}
              </PopoverContent>
            </Popover>
          )}
        </div>
      </div>
      <p className="sr-only" role="status">
        {sort && t("sort.position", { name: model.phases.find((p) => p.id === sort.id)?.name ?? "", n: sort.index + 1, total: phaseIds.length })}
      </p>
    </div>
  );
}

/** The two header rows. Memoised: a drag re-renders the chart on every move, these stay the same. */
const HeaderCells = memo(function HeaderCells({ scale, weekStartsOn }: { scale: Scale; weekStartsOn: number }) {
  const t = useTranslations("projects.timeline");
  const locale = useLocale();
  const header = useMemo(() => headerCells(scale, scale.zoom, weekStartsOn), [scale, weekStartsOn]);
  const px = scale.pxPerDay;
  const quarter = (n: number) => t("quarter", { n });
  return (
    <>
      {header.top.map((c) => {
        const width = c.days * px;
        return (
          <div
            key={`t${c.start}`}
            className="absolute top-0 flex items-center overflow-clip border-l px-2 text-xs font-medium whitespace-nowrap text-foreground/80"
            style={{ left: xOf(scale, c.start), width, height: HEAD_TOP_H }}
          >
            {width >= 42 && (
              <span className="sticky left-[calc(var(--label-w)+0.5rem)]">
                {headerLabel(locale, quarter, scale.zoom, "top", c.start, width > 120)}
              </span>
            )}
          </div>
        );
      })}
      {header.bottom.map((c) => {
        const width = c.days * px;
        const tight = width < 40;
        return (
          <div
            key={`b${c.start}`}
            className={cn(
              "absolute flex items-center overflow-hidden border-t border-l text-[11px] whitespace-nowrap text-muted-foreground tabular-nums",
              tight ? "justify-center" : "px-2",
              scale.zoom === "days" && "justify-center px-0",
              scale.zoom === "days" && isWeekend(c.start) && "bg-muted/60",
            )}
            style={{ left: xOf(scale, c.start), width, top: HEAD_TOP_H, height: HEAD_BOTTOM_H }}
          >
            {width >= 20 && headerLabel(locale, quarter, scale.zoom, "bottom", c.start, width >= 40)}
          </div>
        );
      })}
    </>
  );
});

/** A line at the start of every header cell; weekends are shaded when single days are shown. */
const GridLines = memo(function GridLines({ scale, weekStartsOn }: { scale: Scale; weekStartsOn: number }) {
  const cells = useMemo(() => headerCells(scale, scale.zoom, weekStartsOn).bottom, [scale, weekStartsOn]);
  return cells.map((c) => (
    <span
      key={c.start}
      className={cn("pointer-events-none absolute top-0 bottom-0 border-l border-border/60", scale.zoom === "days" && isWeekend(c.start) && "bg-muted/50")}
      style={{ left: xOf(scale, c.start), width: scale.zoom === "days" ? scale.pxPerDay : 0 }}
    />
  ));
});

/** Small arrows at the edge of the chart for phases whose bar is scrolled out of view; a click goes there. */
function OffScreen({
  rows,
  scale,
  scrollerRef,
  onReveal,
}: {
  rows: Row[];
  scale: Scale;
  scrollerRef: React.RefObject<HTMLDivElement | null>;
  onReveal: (day: ISODate) => void;
}) {
  const t = useTranslations("projects.timeline");
  const [view, setView] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    let frame = 0;
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const label = el.querySelector<HTMLElement>("[data-timeline-label-col]")?.offsetWidth ?? 0;
        setView((v) => {
          const next = { left: el.scrollLeft, width: el.clientWidth - label };
          return v && v.left === next.left && v.width === next.width ? v : next;
        });
      });
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", read);
      observer.disconnect();
    };
  }, [scrollerRef, scale]);

  if (!view) return null;
  return rows.map((row) => {
    if (row.kind !== "phase") return null;
    const p = row.phase;
    const before = xOf(scale, p.endDate) + scale.pxPerDay < view.left + 4;
    const after = xOf(scale, p.startDate) > view.left + view.width - 4;
    if (!before && !after) return null;
    const Arrow = before ? ArrowLeft : ArrowRight;
    const color = projectColor(p.color);
    return (
      // The button is pinned with `sticky`, so it stands still while the chart scrolls under it.
      <div key={p.id} className="pointer-events-none absolute z-[7] flex w-full" style={{ top: row.top + PHASE_H / 2 - 12 }}>
        <button
          type="button"
          tabIndex={-1}
          onClick={() => onReveal(p.startDate)}
          aria-label={t("goTo", { name: p.name })}
          title={t("goTo", { name: p.name })}
          className={cn(
            "pointer-events-auto sticky grid size-6 animate-in place-items-center rounded-full border bg-card outline-none fade-in-0 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/40",
            before ? "left-[calc(var(--label-w)+0.5rem)]" : "right-2 ml-auto",
          )}
          style={{ color, borderColor: `color-mix(in oklch, ${color} 45%, transparent)` }}
        >
          <Arrow className="size-3.5" />
        </button>
      </div>
    );
  });
}

function rowKey(row: Row) {
  return row.kind === "phase" ? row.phase.id : row.kind === "task" ? `t${row.task.id}` : row.kind === "note" ? `n${row.phase.id}` : "ms";
}

type Fmt = (day: ISODate, opts: Intl.DateTimeFormatOptions) => string;

/** "Dec 5" in the current year, "Sep 1, 2027" otherwise. */
const shortDay = (day: ISODate, thisYear: string): Intl.DateTimeFormatOptions =>
  day.startsWith(thisYear) ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" };
type T = ReturnType<typeof useTranslations<"projects.timeline">>;

function RowLabel({
  row,
  selected,
  expanded,
  progress,
  onToggle,
  onSelect,
  onEdit,
  index,
  sortable,
  lifted,
  onReorderPhase,
  onPress,
  onReveal,
  fmt,
  wide,
  thisYear,
  t,
}: {
  row: Row;
  selected: Selection;
  expanded: ReadonlySet<string>;
  progress: Map<string, { done: number; total: number }>;
  onToggle: (id: string) => void;
  onSelect: (sel: Selection) => void;
  onEdit: (sel: NonNullable<Selection>) => void;
  /** Row number of a phase (0 = first). */
  index: number;
  sortable: boolean;
  /** This row is being dragged. */
  lifted: boolean;
  onReorderPhase: (id: string, index: number) => void;
  onPress: (e: React.PointerEvent, id: string, from: "grip" | "label") => void;
  /** Scroll this day into view. */
  onReveal: (day: ISODate) => void;
  fmt: Fmt;
  /** Room for the length next to dates that name both years. */
  wide: boolean;
  /** The user's current year: other years are spelled out so a phase next September isn't read as last one. */
  thisYear: string;
  t: T;
}) {
  if (row.kind === "phase") {
    const p = row.phase;
    const pr = progress.get(p.id)!;
    const isOpen = expanded.has(p.id);
    const isSelected = selected?.kind === "phase" && selected.id === p.id;
    const days = spanDays(p.startDate, p.endDate);
    // "Feb 15 – Jun 30, 2027": the year once, at the end, when both days share it.
    const sameYear = p.startDate.slice(0, 4) === p.endDate.slice(0, 4);
    return (
      <div className={cn("relative flex h-full items-center gap-0.5 pr-1.5 pl-1", isSelected && "bg-accent/60", lifted && "rounded-r-lg")}>
        <button
          type="button"
          onClick={() => onToggle(p.id)}
          disabled={pr.total === 0}
          aria-expanded={isOpen}
          aria-label={isOpen ? t("hideTasks", { name: p.name }) : t("showTasks", { name: p.name })}
          className="grid h-6 w-5 shrink-0 place-items-center rounded text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-30 disabled:hover:bg-transparent sm:w-6"
        >
          <ChevronRight className={cn("size-3.5 transition-transform", isOpen && "rotate-90")} />
        </button>
        <button
          type="button"
          data-timeline-label={`phase:${p.id}`}
          onPointerDown={(e) => sortable && onPress(e, p.id, "label")}
          onClick={() => {
            if (isSelected) return onEdit({ kind: "phase", id: p.id });
            onSelect({ kind: "phase", id: p.id });
            onReveal(p.startDate);
          }}
          onDoubleClick={() => onEdit({ kind: "phase", id: p.id })}
          title={p.name}
          className="flex min-w-0 flex-1 flex-col rounded px-1 py-0.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          <span className="truncate text-sm leading-5 font-medium">{p.name}</span>
          <span className="truncate text-[11px] leading-4 text-muted-foreground tabular-nums">
            {fmt(p.startDate, sameYear ? { day: "numeric", month: "short" } : shortDay(p.startDate, thisYear))} – {fmt(p.endDate, shortDay(p.endDate, thisYear))}
            {(sameYear || wide) && <span className="hidden sm:inline"> · {t("days", { count: days })}</span>}
          </span>
        </button>
        {sortable && (
          <button
            type="button"
            data-timeline-grip
            onPointerDown={(e) => onPress(e, p.id, "grip")}
            onClick={() => onSelect({ kind: "phase", id: p.id })}
            onKeyDown={(e) => {
              if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
              e.preventDefault();
              e.stopPropagation();
              onReorderPhase(p.id, index + (e.key === "ArrowUp" ? -1 : 1));
            }}
            aria-label={t("sort.grip", { name: p.name })}
            title={t("sort.hint")}
            className={cn(
              // Floats over the end of the name on hover, so names get the full width; always there on touch screens.
              "absolute top-1/2 right-1 grid h-8 w-6 -translate-y-1/2 cursor-grab! touch-none place-items-center rounded-md bg-card text-muted-foreground opacity-0 shadow-[-8px_0_8px_-2px_var(--card)] transition-[opacity,color,background-color] outline-none group-hover/row:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/40 pointer-coarse:static pointer-coarse:h-10 pointer-coarse:w-6 pointer-coarse:shrink-0 pointer-coarse:translate-y-0 pointer-coarse:bg-transparent pointer-coarse:opacity-100 pointer-coarse:shadow-none",
              lifted && "text-primary opacity-100",
            )}
          >
            <GripVertical className="size-3.5" />
          </button>
        )}
      </div>
    );
  }
  if (row.kind === "task") {
    return (
      <button
        type="button"
        onClick={() => taskDetail.open(row.task.id)}
        title={row.task.title}
        className={cn(
          "block h-full w-full truncate pr-2 pl-9 text-left text-xs outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40",
          row.task.status === "done" ? "text-muted-foreground line-through decoration-muted-foreground/50" : "text-foreground/80",
        )}
      >
        {row.task.title}
      </button>
    );
  }
  if (row.kind === "note") {
    return (
      <p className="flex h-full items-center truncate pr-2 pl-9 text-[11px] text-muted-foreground">
        {[row.undated > 0 ? t("undatedTasks", { count: row.undated }) : null, row.more > 0 ? t("moreTasks", { count: row.more }) : null]
          .filter(Boolean)
          .join(" · ")}
      </p>
    );
  }
  return (
    <p className="flex h-full items-center pl-9 text-xs text-muted-foreground">{t("milestonesRow")}</p>
  );
}

function Diamond({
  m,
  scale,
  top,
  color,
  selected,
  begin,
  dragHandlers,
  onEdit,
  fmt,
  label,
  room = Infinity,
}: {
  m: TimelineMilestone;
  scale: Scale;
  top: number;
  color: string | null;
  selected: boolean;
  begin: (e: React.PointerEvent, kind: "milestone", id: string, origin: DayRange) => void;
  dragHandlers: Record<string, (e: React.PointerEvent) => void>;
  onEdit: (sel: NonNullable<Selection>) => void;
  fmt: Fmt;
  label: boolean;
  room?: number;
}) {
  const x = xOf(scale, m.date) + scale.pxPerDay / 2;
  return (
    <div className="absolute z-[6]" style={{ left: x - 8, top: top - 8 }}>
      <div
        role="button"
        tabIndex={-1}
        data-timeline-item={`milestone:${m.id}`}
        data-timeline-menu={`milestone:${m.id}`}
        aria-pressed={selected}
        aria-label={`${m.name}, ${fmt(m.date, { dateStyle: "medium" })}`}
        title={`${m.name}\n${fmt(m.date, { dateStyle: "medium" })}`}
        onPointerDown={(e) => begin(e, "milestone", m.id, { startDate: m.date, endDate: m.date })}
        onDoubleClick={() => onEdit({ kind: "milestone", id: m.id })}
        {...dragHandlers}
        className={cn("grid size-4 cursor-grab place-items-center outline-none select-none active:cursor-grabbing", selected && "drop-shadow-md")}
        style={{ touchAction: selected ? "none" : undefined }}
      >
        <span
          className={cn(
            "size-3 rotate-45 rounded-[3px] border-2 border-card",
            color ? "" : "bg-primary",
            selected && "ring-2 ring-ring/70 ring-offset-1 ring-offset-card",
          )}
          style={color ? { backgroundColor: color } : undefined}
        />
      </div>
      {label && room >= 20 && (
        <span
          className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 truncate text-xs whitespace-nowrap text-foreground/80"
          style={{ maxWidth: Math.min(176, room) }}
        >
          {m.name}
        </span>
      )}
    </div>
  );
}

const GLIDE: React.CSSProperties = { transition: "d 250ms cubic-bezier(0.22, 1, 0.36, 1)" };

/** Finish-to-start links as elbow arrows from the end of one bar to the start of the next. */
function Arrows({
  model,
  rows,
  scale,
  selected,
  height,
  sliding,
  liftedId,
}: {
  model: ChartModel;
  rows: Row[];
  scale: Scale;
  selected: Selection;
  height: number;
  /** Rows are changing places: the arrows glide along (browsers that can't animate `d` just jump). */
  sliding: boolean;
  /** The dragged phase; its arrows follow the pointer without easing. */
  liftedId: string | undefined;
}) {
  const byId = new Map(model.phases.map((p) => [p.id, p]));
  const top = new Map(rows.flatMap((r) => (r.kind === "phase" ? [[r.phase.id, r.top] as const] : [])));
  const px = scale.pxPerDay;
  const paths = model.dependencies.flatMap((d) => {
    const from = byId.get(d.dependsOnId);
    const to = byId.get(d.phaseId);
    const fromTop = top.get(d.dependsOnId);
    const toTop = top.get(d.phaseId);
    if (!from || !to || fromTop === undefined || toTop === undefined) return [];
    const x1 = xOf(scale, from.endDate) + px - 5;
    const x2 = xOf(scale, to.startDate) - 1;
    const down = toTop > fromTop;
    const y1 = fromTop + PHASE_H / 2 + (down ? BAR_H / 2 : -BAR_H / 2);
    const y2 = toTop + PHASE_H / 2;
    const active = selected?.kind === "phase" && (selected.id === d.phaseId || selected.id === d.dependsOnId);
    return [{ key: `${d.phaseId}:${d.dependsOnId}`, d: `M${x1} ${y1} V${y2} H${Math.max(x2 - 4, x1)}`, head: `M${x2} ${y2} l-5 -3.5 v7 z`, active, held: liftedId === d.phaseId || liftedId === d.dependsOnId }];
  });
  if (paths.length === 0) return null;
  return (
    <svg className="pointer-events-none absolute top-0 left-0 z-[4] overflow-visible" width={scale.width} height={height} aria-hidden>
      {paths.map((p) => (
        <g
          key={p.key}
          style={sliding && !p.held ? GLIDE : undefined}
          className={cn("[&>path]:[transition:inherit] motion-reduce:[&>path]:transition-none", p.active ? "text-foreground" : "text-muted-foreground")}
          opacity={p.active ? 0.9 : 0.55}
        >
          <path d={p.d} fill="none" stroke="currentColor" strokeWidth={p.active ? 1.75 : 1.25} strokeLinejoin="round" />
          <path d={p.head} fill="currentColor" />
        </g>
      ))}
    </svg>
  );
}

/** Drawn twice at the same spot: once cut off at the header's edge, once below it (see the chart area). */
function TodayPill({ x, top }: { x: number; top: number }) {
  const t = useTranslations("projects.timeline");
  return (
    <span
      className="absolute z-[8] -translate-x-1/2 rounded-full bg-primary px-1.5 py-px text-[10px] leading-4 font-medium whitespace-nowrap text-primary-foreground shadow-xs"
      style={{ left: x, top }}
    >
      {t("today")}
    </span>
  );
}
