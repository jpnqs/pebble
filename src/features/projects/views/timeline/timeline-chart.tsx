"use client";

import { ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useMemo, useRef } from "react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { projectColor, taskDetail } from "@/features/tasks";
import { cn } from "@/lib/utils";
import {
  addDays,
  daysForDrag,
  diffDays,
  headerCells,
  moveRange,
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

export type Selection = { kind: "phase" | "milestone"; id: string } | null;

export const PHASE_H = 46;
const TASK_H = 28;
const MS_H = 38;
const HEAD_TOP_H = 26;
const HEAD_BOTTOM_H = 28;
const HEAD_H = HEAD_TOP_H + HEAD_BOTTOM_H;
const BAR_H = 26;
/** Dated tasks shown under an expanded phase before "+ N more". */
const TASK_ROWS_MAX = 25;

export type ChartModel = TimelineModel & { tasks: TimelineTask[] };

const formatters = new Map<string, Intl.DateTimeFormat>();

/** A day ("YYYY-MM-DD") in the locale's format; days have no timezone, so they format as UTC. */
function formatDay(locale: string, day: ISODate, opts: Intl.DateTimeFormatOptions) {
  const key = `${locale}|${JSON.stringify(opts)}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" });
    formatters.set(key, f);
  }
  return f.format(new Date(`${day}T12:00:00Z`));
}

type RowBody =
  | { kind: "phase"; phase: TimelinePhase; h: number }
  | { kind: "task"; task: TimelineTask; phase: TimelinePhase; h: number }
  | { kind: "note"; phase: TimelinePhase; undated: number; more: number; h: number }
  | { kind: "milestones"; h: number };
type Row = RowBody & { top: number };

function buildRows(model: ChartModel, expanded: ReadonlySet<string>): Row[] {
  const rows: Row[] = [];
  let top = 0;
  const push = (row: RowBody) => {
    rows.push({ ...row, top });
    top += row.h;
  };
  for (const phase of sortPhases(model.phases)) {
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

  const rows = useMemo(() => buildRows(model, expanded), [model, expanded]);
  const bodyH = rows.reduce((n, r) => n + r.h, 0);
  const header = useMemo(() => headerCells(scale, scale.zoom, weekStartsOn), [scale, weekStartsOn]);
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
    if (e.button !== 0) return;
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

  const orphanMilestones = model.milestones.filter((m) => !m.phaseId || !model.phases.some((p) => p.id === m.phaseId));

  return (
    <div
      className="relative [--label-w:9.5rem] sm:[--label-w:13rem]"
      style={{ width: `calc(var(--label-w) + ${scale.width}px)` }}
      onKeyDown={cancelOnEscape}
    >
      {/* Header: months over weeks (or years over months) */}
      <div className="sticky top-0 z-30 flex border-b bg-card" style={{ height: HEAD_H }}>
        <div data-timeline-label-col className="sticky left-0 z-40 flex w-(--label-w) shrink-0 items-end border-r bg-card px-3 pb-1.5 text-xs font-medium text-muted-foreground">
          {t("columnPhases")}
        </div>
        <div className="relative shrink-0" style={{ width: scale.width }}>
          {header.top.map((c) => (
            <div
              key={`t${c.start}`}
              className="absolute top-0 flex items-center overflow-clip border-l px-2 text-xs font-medium whitespace-nowrap text-foreground/80"
              style={{ left: xOf(scale, c.start), width: c.days * px, height: HEAD_TOP_H }}
            >
              <span className="sticky left-(--label-w)">
                {scale.zoom === "weeks"
                  ? fmt(c.start, c.days * px > 120 ? { month: "long", year: "numeric" } : { month: "short" })
                  : fmt(c.start, { year: "numeric" })}
              </span>
            </div>
          ))}
          {header.bottom.map((c) => (
            <div
              key={`b${c.start}`}
              className="absolute flex items-center overflow-hidden border-t border-l px-2 text-[11px] whitespace-nowrap text-muted-foreground tabular-nums"
              style={{ left: xOf(scale, c.start), width: c.days * px, top: HEAD_TOP_H, height: HEAD_BOTTOM_H }}
            >
              {scale.zoom === "weeks" ? fmt(c.start, { day: "numeric", month: "short" }) : fmt(c.start, { month: "short" })}
            </div>
          ))}
          {todayX !== null && (
            <span
              className="absolute z-[8] -translate-x-1/2 rounded-full bg-primary px-1.5 py-px text-[10px] leading-4 font-medium text-primary-foreground shadow-xs"
              style={{ left: todayX, top: HEAD_H - 8 }}
            >
              {t("today")}
            </span>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="relative" style={{ height: bodyH }}>
        {/* Left column + row backgrounds */}
        {rows.map((row) => (
          <div key={rowKey(row)} className="absolute flex w-full" style={{ top: row.top, height: row.h }}>
            <div
              className={cn(
                "sticky left-0 z-20 w-(--label-w) shrink-0 border-r bg-card",
                row.kind !== "task" && row.kind !== "note" && "border-b",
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
                fmt={fmt}
                thisYear={today.slice(0, 4)}
                t={t}
              />
            </div>
            <div className={cn("shrink-0", row.kind === "phase" || row.kind === "milestones" ? "border-b" : "")} style={{ width: scale.width }} />
          </div>
        ))}

        {/* Chart area */}
        <div
          ref={areaRef}
          className="absolute top-0 bottom-0"
          style={{ left: "var(--label-w)", width: scale.width }}
        >
          {/* Column lines */}
          {header.bottom.map((c) => (
            <span key={`g${c.start}`} className="pointer-events-none absolute top-0 bottom-0 w-px bg-border/60" style={{ left: xOf(scale, c.start) }} />
          ))}
          {todayX !== null && (
            <span className="pointer-events-none absolute top-0 bottom-0 z-[5] w-px bg-primary/70" style={{ left: todayX }} />
          )}

          <Arrows model={model} rows={rows} scale={scale} selected={selected} height={bodyH} />

          {rows.map((row) => {
            if (row.kind === "phase") {
              const p = row.phase;
              const pr = progress.get(p.id)!;
              const width = Math.max(spanDays(p.startDate, p.endDate) * px, 6);
              const color = projectColor(p.color);
              const isSelected = selected?.kind === "phase" && selected.id === p.id;
              const handle = Math.min(8, Math.floor(width / 3));
              const range = { startDate: p.startDate, endDate: p.endDate };
              return (
                <div key={p.id} className="absolute" style={{ left: 0, top: row.top, width: scale.width, height: row.h }}>
                  <div
                    role="button"
                    tabIndex={-1}
                    data-timeline-item={`phase:${p.id}`}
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
                <div key={`t${row.task.id}`} className="absolute" style={{ left: 0, top: row.top, width: scale.width, height: row.h }}>
                  <button
                    type="button"
                    onClick={() => taskDetail.open(row.task.id)}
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
                <div key="ms" className="absolute" style={{ left: 0, top: row.top, width: scale.width, height: row.h }}>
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
                    />
                  ))}
                </div>
              );
            }
            return null;
          })}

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
    </div>
  );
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
  fmt,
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
  fmt: Fmt;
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
    return (
      <div className={cn("flex h-full items-center gap-0.5 pr-2 pl-1", isSelected && "bg-accent/60")}>
        <button
          type="button"
          onClick={() => onToggle(p.id)}
          disabled={pr.total === 0}
          aria-expanded={isOpen}
          aria-label={isOpen ? t("hideTasks", { name: p.name }) : t("showTasks", { name: p.name })}
          className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <ChevronRight className={cn("size-3.5 transition-transform", isOpen && "rotate-90")} />
        </button>
        <button
          type="button"
          data-timeline-label={`phase:${p.id}`}
          onClick={() => (isSelected ? onEdit({ kind: "phase", id: p.id }) : onSelect({ kind: "phase", id: p.id }))}
          onDoubleClick={() => onEdit({ kind: "phase", id: p.id })}
          title={p.name}
          className="flex min-w-0 flex-1 flex-col rounded px-1 py-0.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          <span className="line-clamp-1 text-sm leading-5 font-medium break-words sm:line-clamp-1">{p.name}</span>
          <span className="truncate text-[11px] leading-4 text-muted-foreground tabular-nums">
            {fmt(p.startDate, shortDay(p.startDate, thisYear))} – {fmt(p.endDate, shortDay(p.endDate, thisYear))}
            <span className="hidden sm:inline"> · {t("days", { count: days })}</span>
          </span>
        </button>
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
}) {
  const x = xOf(scale, m.date) + scale.pxPerDay / 2;
  return (
    <div className="absolute z-[6]" style={{ left: x - 8, top: top - 8 }}>
      <div
        role="button"
        tabIndex={-1}
        data-timeline-item={`milestone:${m.id}`}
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
      {label && (
        <span className="pointer-events-none absolute top-1/2 left-5 max-w-44 -translate-y-1/2 truncate text-xs whitespace-nowrap text-foreground/80">
          {m.name}
        </span>
      )}
    </div>
  );
}

/** Finish-to-start links as elbow arrows from the end of one bar to the start of the next. */
function Arrows({
  model,
  rows,
  scale,
  selected,
  height,
}: {
  model: ChartModel;
  rows: Row[];
  scale: Scale;
  selected: Selection;
  height: number;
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
    return [{ key: `${d.phaseId}:${d.dependsOnId}`, d: `M${x1} ${y1} V${y2} H${Math.max(x2 - 4, x1)}`, head: `M${x2} ${y2} l-5 -3.5 v7 z`, active }];
  });
  if (paths.length === 0) return null;
  return (
    <svg className="pointer-events-none absolute top-0 left-0 z-[4] overflow-visible" width={scale.width} height={height} aria-hidden>
      {paths.map((p) => (
        <g key={p.key} className={p.active ? "text-foreground" : "text-muted-foreground"} opacity={p.active ? 0.9 : 0.55}>
          <path d={p.d} fill="none" stroke="currentColor" strokeWidth={p.active ? 1.75 : 1.25} strokeLinejoin="round" />
          <path d={p.head} fill="currentColor" />
        </g>
      ))}
    </svg>
  );
}
