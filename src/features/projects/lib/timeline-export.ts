/**
 * Draws a timeline for export: one or more pages of plain shapes (rectangles, lines, text, diamonds,
 * arrow heads) that the canvas (preview, PNG), PDF and PowerPoint writers all render the same way.
 * Pure: text measuring, colours and labels come in from outside. Tested in timeline-export.test.ts.
 */
import {
  addDays,
  diffDays,
  headerCells,
  isWeekend,
  phaseProgress,
  sortPhases,
  spanDays,
  taskSpan,
  type Detail,
  type ISODate,
  type TimelineMilestone,
  type TimelineModel,
  type TimelinePhase,
  type TimelineTask,
} from "./timeline";

export const EXPORT_STYLES = ["soft", "classic", "bold", "dark", "mono", "lanes", "minimal", "business", "pastel", "midnight", "paper", "blueprint"] as const;
export type ExportStyle = (typeof EXPORT_STYLES)[number];

export const EXPORT_PARTS = ["dates", "progress", "milestones", "links", "today", "tasks"] as const;
export type ExportPart = (typeof EXPORT_PARTS)[number];

export type DayWindow = { start: ISODate; end: ISODate };

export type Shape =
  | { t: "rect"; x: number; y: number; w: number; h: number; r: number; fill: string; stroke?: string; name?: string }
  | { t: "line"; x1: number; y1: number; x2: number; y2: number; color: string; w: number }
  /** `y` is the middle of the line; `w` the measured width. */
  | { t: "text"; x: number; y: number; w: number; size: number; text: string; color: string; bold: boolean; align: "left" | "center" | "right" }
  | { t: "diamond"; x: number; y: number; r: number; fill: string; stroke: string }
  /** An arrow head pointing right; `x`, `y` is its tip. */
  | { t: "head"; x: number; y: number; size: number; color: string };

/** Only fonts that every PDF reader and PowerPoint have, with the same letter widths everywhere. */
export type ExportFont = "sans" | "serif" | "mono";

export type ExportPage = { w: number; h: number; bg: string; font: ExportFont; shapes: Shape[] };

export type ExportOptions = {
  title: string;
  style: ExportStyle;
  range: DayWindow;
  /** The days named under the title, when that isn't the drawn range (which has some air around the plan). */
  caption?: DayWindow;
  detail: Detail;
  /** Phases left out (with their tasks, milestones and links). */
  hidden: ReadonlySet<string>;
  parts: ReadonlySet<ExportPart>;
  /** Page size. `grow` makes one page as tall as it needs to be; otherwise rows that don't fit go on further pages. */
  page: { w: number; h: number; grow: boolean };
};

export type ExportEnv = {
  measure: (text: string, size: number, bold: boolean, font: ExportFont) => number;
  /** A phase colour as "#rrggbb". */
  color: (name: string) => string;
  header: (detail: Detail, row: "top" | "bottom", day: ISODate, wide: boolean) => string;
  /** "Feb 10" or, with the year, "Feb 10, 2026". */
  day: (day: ISODate, year: boolean) => string;
  text: { today: string; milestones: string; page: (n: number, total: number) => string };
  today: ISODate;
  weekStartsOn: number;
};

// ── Zoom (how fine the header is) ────────────────────────────────────────────

/** The longest range each level is still readable for on one page. */
const MAX_DAYS: Record<Detail, number> = { days: 92, weeks: 740, months: 3700, quarters: 3700, years: Infinity };

export function detailFits(detail: Detail, days: number): boolean {
  return days <= MAX_DAYS[detail];
}

/** A good header for a range; `wanted` is kept while it is readable. */
export function exportDetail(wanted: Detail | "auto", range: DayWindow): Detail {
  const days = spanDays(range.start, range.end);
  if (wanted !== "auto" && detailFits(wanted, days)) return wanted;
  if (wanted === "auto" && days <= 35) return "days";
  if (days <= (wanted === "auto" ? 190 : MAX_DAYS.weeks)) return "weeks";
  return days <= (wanted === "auto" ? 1100 : MAX_DAYS.months) ? "months" : "years";
}

export function inRange(range: DayWindow, start: ISODate, end: ISODate = start): boolean {
  return start <= range.end && end >= range.start;
}

// ── Colours ──────────────────────────────────────────────────────────────────

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `amount` of `a` over `b` (1 = all `a`). */
export function mix(a: string, b: string, amount: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v * amount + y[i]! * (1 - amount)).toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** White or near-black, whichever reads better on `hex`. */
export function inkOn(hex: string): string {
  const l = luminance(hex);
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.06 ? "#ffffff" : "#1f1d1a";
}

type Theme = {
  bg: string;
  ink: string;
  muted: string;
  grid: string;
  rule: string;
  /** Behind the header rows. */
  band?: string;
  /** Behind every other row. */
  zebra?: string;
  weekend: string;
  today: string;
  link: string;
  milestone: string;
  radius: number;
  barH: number;
  /** Names sit on the bars instead of in a column. */
  onBars: boolean;
  bar: (color: string) => { fill: string; done: string; stroke?: string };
  font?: ExportFont;
  /** A banner across the page behind the title. */
  banner?: { fill: string; ink: string; muted: string };
  /** Each phase and its tasks sit on a card in this colour. */
  lane?: (color: string) => string;
  /** No lines between the rows or the columns of the lower header row. */
  bare?: boolean;
  /** Task colours of a style that doesn't use the phase colours; its milestones are all `milestone`. */
  plain?: { open: string; done: string };
  ruleW?: number;
};

const THEMES: Record<ExportStyle, Theme> = {
  soft: {
    bg: "#fbfaf7", ink: "#2b2723", muted: "#78726b", grid: "#ebe7e0", rule: "#ddd8cf", weekend: "#f4f1eb",
    today: "#3f7d63", link: "#a39c93", milestone: "#3f7d63", radius: 7, barH: 0.54, onBars: false,
    bar: (c) => ({ fill: mix(c, "#fbfaf7", 0.28), done: mix(c, "#fbfaf7", 0.82), stroke: mix(c, "#fbfaf7", 0.6) }),
  },
  classic: {
    bg: "#ffffff", ink: "#1f2430", muted: "#5d6575", grid: "#e4e7ec", rule: "#c9ced8", band: "#eef1f5", zebra: "#f8f9fb", weekend: "#f1f3f7",
    today: "#c2413b", link: "#7b8494", milestone: "#1f2430", radius: 2, barH: 0.5, onBars: false,
    bar: (c) => ({ fill: mix(c, "#ffffff", 0.5), done: mix(c, "#000000", 0.92) }),
  },
  bold: {
    bg: "#ffffff", ink: "#1d1b19", muted: "#6d6862", grid: "#f0eeea", rule: "#1d1b19", weekend: "#faf9f7",
    today: "#1d1b19", link: "#a8a29a", milestone: "#1d1b19", radius: 99, barH: 0.72, onBars: true, ruleW: 1.5,
    bar: (c) => ({ fill: mix(c, "#ffffff", 0.78), done: mix(c, "#000000", 0.8) }),
  },
  dark: {
    bg: "#1b1a18", ink: "#efece6", muted: "#a49e95", grid: "#2b2927", rule: "#3b3835", weekend: "#211f1d",
    today: "#86c9a9", link: "#7d776f", milestone: "#86c9a9", radius: 7, barH: 0.54, onBars: false,
    bar: (c) => ({ fill: mix(c, "#1b1a18", 0.35), done: mix(c, "#1b1a18", 0.95), stroke: mix(c, "#1b1a18", 0.7) }),
  },
  mono: {
    bg: "#ffffff", ink: "#111111", muted: "#555555", grid: "#e6e6e6", rule: "#111111", weekend: "#f5f5f5",
    today: "#111111", link: "#666666", milestone: "#111111", radius: 0, barH: 0.46, onBars: false, ruleW: 1.5,
    plain: { open: "#555555", done: "#bbbbbb" },
    bar: () => ({ fill: "#ffffff", done: "#8c8c8c", stroke: "#111111" }),
  },
  lanes: {
    bg: "#ffffff", ink: "#23262b", muted: "#626872", grid: "#e9ebee", rule: "#d5d9de", weekend: "#f5f6f8",
    today: "#23262b", link: "#8b919b", milestone: "#23262b", radius: 6, barH: 0.46, onBars: false,
    lane: (c) => mix(c, "#ffffff", 0.13),
    bar: (c) => ({ fill: mix(c, "#ffffff", 0.5), done: mix(c, "#000000", 0.9) }),
  },
  minimal: {
    bg: "#ffffff", ink: "#18181b", muted: "#71717a", grid: "#f1f1f3", rule: "#e4e4e7", weekend: "#fafafa",
    today: "#cf3036", link: "#c4c4cb", milestone: "#18181b", radius: 99, barH: 0.15, onBars: false, bare: true,
    bar: (c) => ({ fill: mix(c, "#ffffff", 0.4), done: mix(c, "#000000", 0.92) }),
  },
  business: {
    bg: "#ffffff", ink: "#1b2a3d", muted: "#5a6a7e", grid: "#e3e8ee", rule: "#17365d", band: "#e4ebf3", weekend: "#f1f4f8",
    today: "#c8502b", link: "#8496ab", milestone: "#d98a1f", radius: 2, barH: 0.5, onBars: false, ruleW: 1.5,
    banner: { fill: "#17365d", ink: "#ffffff", muted: "#c3d2e4" },
    plain: { open: "#3b6ea5", done: "#a9bfd7" },
    bar: () => ({ fill: "#a3bbd6", done: "#24578f" }),
  },
  pastel: {
    bg: "#fff8f3", ink: "#463c4a", muted: "#80727f", grid: "#f5eae4", rule: "#ecdcd6", weekend: "#fcf1ea",
    today: "#ad5470", link: "#c6b4bd", milestone: "#ad5470", radius: 10, barH: 0.76, onBars: true,
    bar: (c) => ({ fill: mix(c, "#ffffff", 0.32), done: mix(c, "#ffffff", 0.55) }),
  },
  midnight: {
    bg: "#0e1628", ink: "#eef2fb", muted: "#97a5c2", grid: "#1a2540", rule: "#33426a", weekend: "#131d34",
    today: "#ffb454", link: "#5f7099", milestone: "#ffb454", radius: 8, barH: 0.74, onBars: true,
    bar: (c) => ({ fill: mix(c, "#0e1628", 0.62), done: mix(c, "#ffffff", 0.82) }),
  },
  paper: {
    bg: "#f7f1e3", ink: "#38291c", muted: "#7b6853", grid: "#e9dfca", rule: "#6d5840", weekend: "#f1e9d7",
    today: "#9c3d2a", link: "#a8957a", milestone: "#9c3d2a", radius: 1, barH: 0.4, onBars: false, font: "serif",
    bar: (c) => ({ fill: mix(mix(c, "#8a6f4d", 0.7), "#f7f1e3", 0.35), done: mix(c, "#8a6f4d", 0.7), stroke: mix(mix(c, "#5a452e", 0.6), "#f7f1e3", 0.85) }),
  },
  blueprint: {
    bg: "#123a63", ink: "#eef6fd", muted: "#adc9e2", grid: "#25507b", rule: "#8fb4d6", weekend: "#17436f",
    today: "#ffd166", link: "#8fb4d6", milestone: "#ffd166", radius: 0, barH: 0.46, onBars: false, font: "mono",
    plain: { open: "#d3e6f7", done: "#6d97bf" },
    bar: () => ({ fill: "#1a4a79", done: "#78aad8", stroke: "#d3e6f7" }),
  },
};

// ── Rows and pages ───────────────────────────────────────────────────────────

type Row =
  | { kind: "phase"; phase: TimelinePhase; weight: number }
  | { kind: "task"; task: TimelineTask; phase: TimelinePhase; weight: number }
  | { kind: "milestones"; items: TimelineMilestone[]; weight: number };

type Model = TimelineModel & { tasks: TimelineTask[] };

function rowsOf(model: Model, o: ExportOptions): Row[] {
  const rows: Row[] = [];
  for (const phase of sortPhases(model.phases)) {
    if (o.hidden.has(phase.id) || !inRange(o.range, phase.startDate, phase.endDate)) continue;
    rows.push({ kind: "phase", phase, weight: 1 });
    if (!o.parts.has("tasks")) continue;
    const dated = model.tasks
      .flatMap((task) => {
        const span = task.phaseId === phase.id && task.status !== "cancelled" ? taskSpan(task) : null;
        return span && inRange(o.range, span.start, span.end) ? [{ task, span }] : [];
      })
      .sort((a, b) => a.span.start.localeCompare(b.span.start) || a.task.title.localeCompare(b.task.title));
    for (const { task } of dated) rows.push({ kind: "task", task, phase, weight: 0.6 });
  }
  if (o.parts.has("milestones")) {
    const ids = new Set(model.phases.map((p) => p.id));
    const items = model.milestones.filter((m) => (!m.phaseId || !ids.has(m.phaseId)) && inRange(o.range, m.date)).sort((a, b) => a.date.localeCompare(b.date));
    if (items.length) rows.push({ kind: "milestones", items, weight: 0.9 });
  }
  return rows;
}

/** Is there anything to draw with these options? */
export function hasRows(model: Model, o: ExportOptions): boolean {
  return rowsOf(model, o).length > 0;
}

const MARGIN = 48;
const HEAD_TOP = 26;
const HEAD_BOTTOM = 24;
const ROW_MIN = 28;
/** Rows this tall have room for a second line with dates and progress. */
const ROW_TWO_LINES = 36;
const ROW_MAX = 66;

/** Splits rows into pages of at most `room` (in row weights); a task never starts a page without need. */
function paginate(rows: Row[], room: number): Row[][] {
  const pages: Row[][] = [];
  let page: Row[] = [];
  let used = 0;
  for (const row of rows) {
    if (page.length && used + row.weight > room + 1e-6) {
      pages.push(page);
      page = [];
      used = 0;
    }
    page.push(row);
    used += row.weight;
  }
  if (page.length) pages.push(page);
  return pages;
}

export function drawTimeline(model: Model, o: ExportOptions, env: ExportEnv): ExportPage[] {
  const rows = rowsOf(model, o);
  const top = MARGIN + 68;
  const bodyTop = top + HEAD_TOP + HEAD_BOTTOM;
  const total = rows.reduce((n, r) => n + r.weight, 0);
  const room = o.page.h - bodyTop - MARGIN;

  if (o.page.grow) {
    const unit = Math.min(ROW_MAX, Math.max(40, room / Math.max(total, 1)));
    return [drawPage(model, rows, unit, { ...o, page: { ...o.page, h: Math.max(320, Math.round(bodyTop + unit * total + MARGIN)) } }, env, 1, 1)];
  }
  // Dates that were asked for are shown, even if that takes another page.
  const secondLine = !THEMES[o.style].onBars && (o.parts.has("dates") || o.parts.has("progress"));
  const pages = paginate(rows, Math.max(1, room / (secondLine ? ROW_TWO_LINES : ROW_MIN)));
  if (pages.length === 0) pages.push([]);
  // Every page uses the same row height, so a phase looks the same wherever it lands.
  const fullest = Math.max(...pages.map((p) => p.reduce((n, r) => n + r.weight, 0)), 1);
  const unit = Math.min(ROW_MAX, room / fullest);
  return pages.map((page, i) => drawPage(model, page, unit, o, env, i + 1, pages.length));
}

function drawPage(model: Model, rows: Row[], unit: number, o: ExportOptions, env: ExportEnv, n: number, total: number): ExportPage {
  const theme = THEMES[o.style];
  const shapes: Shape[] = [];
  const { w: W, h: H } = o.page;
  const font = theme.font ?? "sans";
  const measure = (value: string, size: number, bold: boolean) => env.measure(value, size, bold, font);

  const fit = (text: string, size: number, bold: boolean, max: number): string => {
    if (measure(text, size, bold) <= max) return text;
    const chars = [...text];
    while (chars.length > 1 && measure(`${chars.join("").trimEnd()}…`, size, bold) > max) chars.pop();
    return `${chars.join("").trimEnd()}…`;
  };
  const text = (
    value: string,
    x: number,
    y: number,
    size: number,
    color: string,
    { bold = false, max = Infinity, align = "left" as "left" | "center" | "right" } = {},
  ) => {
    const shown = max === Infinity ? value : fit(value, size, bold, max);
    if (!shown || shown === "…") return;
    shapes.push({ t: "text", x, y, w: measure(shown, size, bold), size, text: shown, color, bold, align });
  };
  const line = (x1: number, y1: number, x2: number, y2: number, color: string, w = 1) => shapes.push({ t: "line", x1, y1, x2, y2, color, w });

  // Title and the days shown.
  const head = theme.banner ?? theme;
  if (theme.banner) shapes.push({ t: "rect", x: 0, y: 0, w: W, h: MARGIN + 58, r: 0, fill: theme.banner.fill });
  const pageLabel = total > 1 ? env.text.page(n, total) : "";
  const pageLabelW = pageLabel ? measure(pageLabel, 13, false) + 24 : 0;
  text(o.title, MARGIN, MARGIN + 12, 28, head.ink, { bold: true, max: W - 2 * MARGIN - pageLabelW });
  const caption = o.caption ?? o.range;
  text(`${env.day(caption.start, true)} – ${env.day(caption.end, true)}`, MARGIN, MARGIN + 42, 14, head.muted);
  if (pageLabel) text(pageLabel, W - MARGIN, MARGIN + 12, 13, head.muted, { align: "right" });

  // Label column: as wide as the names need, within reason (measured over all rows so pages line up).
  const sameYear = o.range.start.slice(0, 4) === o.range.end.slice(0, 4);
  const datesOf = (p: TimelinePhase) => {
    // The year only where it is needed, and once when both days share it.
    const twoYears = p.startDate.slice(0, 4) !== p.endDate.slice(0, 4);
    return `${env.day(p.startDate, twoYears)} – ${env.day(p.endDate, twoYears || !sameYear)}`;
  };
  const progress = new Map(model.phases.map((p) => [p.id, phaseProgress(model.tasks.filter((t) => t.phaseId === p.id))]));
  const detailLine = (p: TimelinePhase) => {
    const pr = progress.get(p.id)!;
    return [o.parts.has("dates") ? datesOf(p) : null, o.parts.has("progress") && pr.total > 0 ? `${pr.done}/${pr.total}` : null].filter(Boolean).join("  ·  ");
  };
  const twoLines = unit >= ROW_TWO_LINES;
  // Where names start; a lane has a coloured edge to clear.
  const inset = theme.lane ? 18 : 6;
  let labelW = 0;
  if (!theme.onBars) {
    for (const r of rowsOf(model, o)) {
      if (r.kind === "phase") labelW = Math.max(labelW, measure(r.phase.name, 14, true), twoLines ? measure(detailLine(r.phase), 11, false) : 0);
      if (r.kind === "task") labelW = Math.max(labelW, measure(r.task.title, 11, false) + 14);
      if (r.kind === "milestones") labelW = Math.max(labelW, measure(env.text.milestones, 13, false));
    }
    labelW = Math.min(300, Math.max(120, labelW)) + 14 + inset;
  }

  const x0 = MARGIN + labelW;
  const x1 = W - MARGIN;
  const days = spanDays(o.range.start, o.range.end);
  const px = (x1 - x0) / days;
  const xAt = (day: ISODate) => x0 + diffDays(o.range.start, day) * px;
  const top = MARGIN + 68;
  const bodyTop = top + HEAD_TOP + HEAD_BOTTOM;
  const bodyH = rows.reduce((s, r) => s + r.weight * unit, 0);
  const bottom = bodyTop + bodyH;

  // Backgrounds and grid.
  if (theme.band) shapes.push({ t: "rect", x: MARGIN, y: top, w: x1 - MARGIN, h: HEAD_TOP + HEAD_BOTTOM, r: 0, fill: theme.band });
  if (theme.zebra) {
    let y = bodyTop;
    let odd = false;
    for (const r of rows) {
      if (r.kind !== "task") odd = !odd;
      if (!odd) shapes.push({ t: "rect", x: MARGIN, y, w: x1 - MARGIN, h: r.weight * unit, r: 0, fill: theme.zebra });
      y += r.weight * unit;
    }
  }
  if (theme.lane) {
    let y = bodyTop;
    for (let i = 0; i < rows.length; ) {
      const r = rows[i]!;
      let h = 0;
      do h += rows[i++]!.weight * unit;
      while (rows[i]?.kind === "task");
      if (r.kind !== "milestones") {
        const color = env.color(r.phase.color);
        shapes.push({ t: "rect", x: MARGIN, y: y + 2, w: x1 - MARGIN, h: h - 4, r: 6, fill: theme.lane(color) });
        shapes.push({ t: "rect", x: MARGIN + 6, y: y + 8, w: 4, h: h - 16, r: 2, fill: color });
      }
      y += h;
    }
  }
  const header = headerCells(o.range, o.detail, env.weekStartsOn);
  if (o.detail === "days") {
    for (const c of header.bottom) if (isWeekend(c.start)) shapes.push({ t: "rect", x: xAt(c.start), y: top + HEAD_TOP, w: px, h: HEAD_BOTTOM + bodyH, r: 0, fill: theme.weekend });
  }
  if (!theme.bare) for (const c of header.bottom) if (c.days * px >= 5 || c === header.bottom[0]) line(xAt(c.start), top + HEAD_TOP, xAt(c.start), bottom, theme.grid);
  for (const c of header.top) {
    const x = xAt(c.start);
    const w = c.days * px;
    line(x, top, x, bottom, mix(theme.muted, theme.bg, 0.28));
    const wide = env.header(o.detail, "top", c.start, true);
    const label = measure(wide, 13, true) + 14 <= w ? wide : env.header(o.detail, "top", c.start, false);
    if (measure(label, 13, true) + 10 <= w) text(label, x + 7, top + HEAD_TOP / 2, 13, theme.ink, { bold: true });
  }
  // Labels that would touch are thinned out evenly (every 2nd, 3rd, …).
  const labels = header.bottom.map((c) => {
    const wide = env.header(o.detail, "bottom", c.start, true);
    return c.days * px >= measure(wide, 11, false) + 8 ? wide : env.header(o.detail, "bottom", c.start, false);
  });
  const cellW = Math.max(...header.bottom.map((c) => c.days * px));
  const every = Math.max(1, Math.ceil((Math.max(...labels.map((l) => measure(l, 11, false))) + 8) / cellW));
  header.bottom.forEach((c, i) => {
    if (i % every !== 0) return;
    const x = xAt(c.start);
    const space = every === 1 ? c.days * px : Math.min(cellW * every, x1 - x);
    if (measure(labels[i]!, 11, false) + 4 > space) return;
    if (o.detail === "days" && every === 1) text(labels[i]!, x + (c.days * px) / 2, top + HEAD_TOP + HEAD_BOTTOM / 2, 11, theme.muted, { align: "center" });
    else text(labels[i]!, x + Math.min(7, (space - measure(labels[i]!, 11, false)) / 2), top + HEAD_TOP + HEAD_BOTTOM / 2, 11, theme.muted);
  });
  line(MARGIN, bodyTop, x1, bodyTop, theme.rule, theme.ruleW ?? 1);
  if (!theme.onBars && !theme.lane && !theme.bare) {
    let y = bodyTop;
    rows.forEach((r, i) => {
      y += r.weight * unit;
      if (rows[i + 1]?.kind !== "task") line(MARGIN, y, x1, y, theme.grid);
    });
  }

  // Today.
  const showToday = o.parts.has("today") && inRange(o.range, env.today);
  const todayX = xAt(env.today) + px / 2;
  if (showToday) line(todayX, bodyTop, todayX, bottom, theme.today, 1.5);

  // Where the bars are.
  const barH = Math.min(unit * theme.barH, 38);
  type Bar = { x: number; w: number; y: number; mid: number; clipped: boolean; startsHere: boolean; endsHere: boolean };
  const bars = new Map<string, Bar>();
  {
    let y = bodyTop;
    for (const r of rows) {
      if (r.kind === "phase") {
        const from = r.phase.startDate < o.range.start ? o.range.start : r.phase.startDate;
        const to = r.phase.endDate > o.range.end ? o.range.end : r.phase.endDate;
        const mid = y + unit / 2;
        const startsHere = from === r.phase.startDate;
        const endsHere = to === r.phase.endDate;
        const x = xAt(from);
        bars.set(r.phase.id, { x, w: Math.max(4, Math.min(spanDays(from, to) * px, x1 - x)), y: mid - barH / 2, mid, clipped: !startsHere || !endsHere, startsHere, endsHere });
      }
      y += r.weight * unit;
    }
  }

  // Text beside a bar may cross the today line: give it a clear background there.
  const clear = (x: number, w: number, mid: number, h: number, row: number) => {
    if (showToday && todayX > x - 3 && todayX < x + w + 3) shapes.push({ t: "rect", x: x - 3, y: mid - h / 2, w: w + 6, h, r: 0, fill: rowFill(row) });
  };
  const rowFill = (row: number) => {
    const r = rows[row]!;
    if (theme.lane && r.kind !== "milestones") return theme.lane(env.color(r.phase.color));
    if (!theme.zebra) return theme.bg;
    return rows.slice(0, row + 1).filter((r) => r.kind !== "task").length % 2 === 0 ? theme.zebra : theme.bg;
  };

  // Links, under the bars.
  if (o.parts.has("links")) {
    for (const d of model.dependencies) {
      const from = bars.get(d.dependsOnId);
      const to = bars.get(d.phaseId);
      if (!from || !to || !from.endsHere || !to.startsHere) continue;
      const down = to.mid > from.mid;
      const tip = to.x - 1;
      const x = Math.max(from.x + 2, Math.min(from.x + from.w - 5, tip - 8));
      const edge = from.mid + (down ? barH / 2 : -barH / 2);
      line(x, edge, x, to.mid, theme.link, 1.25);
      if (tip - 5 > x) line(x, to.mid, tip - 5, to.mid, theme.link, 1.25);
      shapes.push({ t: "head", x: tip, y: to.mid, size: 6, color: theme.link });
    }
  }

  // Rows.
  let y = bodyTop;
  for (const [at, r] of rows.entries()) {
    const h = r.weight * unit;
    const mid = y + h / 2;
    if (r.kind === "phase") {
      const p = r.phase;
      const b = bars.get(p.id)!;
      const paint = theme.bar(env.color(p.color));
      const radius = b.clipped ? 0 : Math.min(theme.radius, barH / 2, b.w / 2);
      const pr = progress.get(p.id)!;
      shapes.push({ t: "rect", x: b.x, y: b.y, w: b.w, h: barH, r: radius, fill: paint.fill, ...(paint.stroke && { stroke: paint.stroke }), name: p.name });
      let doneW = 0;
      if (o.parts.has("progress") && pr.done > 0 && b.w > 6) {
        // Progress covers the whole phase; on a clipped bar only the part that is on the page shows.
        const whole = spanDays(p.startDate, p.endDate) * px;
        const before = diffDays(p.startDate, b.startsHere ? p.startDate : o.range.start) * px;
        doneW = Math.max(0, Math.min(b.w, whole * pr.ratio - before));
        if (doneW > 1) shapes.push({ t: "rect", x: b.x, y: b.y, w: doneW, h: barH, r: Math.min(radius, doneW / 2), fill: paint.done, ...(paint.stroke && { stroke: paint.stroke }) });
      }
      const own = o.parts.has("milestones") ? model.milestones.filter((m) => m.phaseId === p.id && inRange(o.range, m.date)) : [];
      let labelEnd = b.x + b.w;
      const info = detailLine(p);
      if (theme.onBars) {
        const size = Math.min(14, barH * 0.55);
        const nameW = measure(p.name, size, true);
        const marks = own.map((m) => xAt(m.date) + px / 2).sort((a, c) => a - c);
        // A milestone right at the start pushes the name along; any later one ends its space.
        const pad = Math.max(10, radius * 0.7, ...marks.filter((x) => x < b.x + 14).map((x) => x - b.x + 14));
        const free = Math.min(b.x + b.w - 10, ...marks.filter((x) => x >= b.x + 14).map((x) => x - 12));
        if (b.x + pad + nameW <= free) {
          // The name lies over the finished part first; that decides its colour.
          const ink = inkOn(doneW > pad + nameW / 2 ? paint.done : paint.fill);
          text(p.name, b.x + pad, b.mid, size, ink, { bold: true });
          const infoX = b.x + pad + nameW + 12;
          if (info && infoX + measure(info, 11, false) <= free && (doneW <= infoX - b.x || doneW >= b.w - 10)) {
            text(info, infoX, b.mid, 11, inkOn(doneW > infoX - b.x ? paint.done : paint.fill));
          }
        } else {
          const outsideW = measure(p.name, 12, true);
          const right = Math.max(b.x + b.w, ...marks.map((x) => x + 10)) + 8;
          const left = Math.min(b.x, ...marks.map((x) => x - 10)) - 8;
          if (outsideW <= x1 - right || x1 - right >= left - x0) {
            const w = Math.min(outsideW, x1 - right);
            const infoX = right + w + 10;
            const withInfo = info && infoX + measure(info, 11, false) <= x1;
            clear(right, withInfo ? infoX - right + measure(info, 11, false) : w, b.mid, 18, at);
            text(p.name, right, b.mid, 12, theme.ink, { bold: true, max: x1 - right });
            if (withInfo) text(info, infoX, b.mid, 11, theme.muted);
            labelEnd = Infinity;
          } else {
            clear(left - outsideW, outsideW, b.mid, 18, at);
            text(p.name, left, b.mid, 12, theme.ink, { bold: true, max: left - x0, align: "right" });
          }
        }
      } else {
        const max = labelW - 14 - inset;
        if (info && twoLines) {
          text(p.name, MARGIN + inset, mid - 8, 14, theme.ink, { bold: true, max });
          text(info, MARGIN + inset, mid + 9, 11, theme.muted, { max });
        } else text(p.name, MARGIN + inset, mid, Math.min(14, h * 0.45), theme.ink, { bold: true, max });
      }
      const marks = [...own].sort((a, c) => a.date.localeCompare(c.date));
      marks.forEach((m, i) => {
        const x = xAt(m.date) + px / 2;
        const color = theme.plain ? theme.milestone : mix(env.color(p.color), theme.ink, 0.75);
        shapes.push({ t: "diamond", x, y: b.mid, r: 7, fill: color, stroke: theme.bg });
        // Its name only where it is free: past the end of the bar and before the next one.
        const until = Math.min(x1, marks[i + 1] ? xAt(marks[i + 1]!.date) + px / 2 - 12 : x1);
        if (x + 10 >= labelEnd && x + 12 + measure(m.name, 11, false) <= until) {
          clear(x + 12, measure(m.name, 11, false), b.mid, 16, at);
          text(m.name, x + 12, b.mid, 11, theme.muted);
        }
      });
    } else if (r.kind === "task") {
      const span = taskSpan(r.task)!;
      const from = span.start < o.range.start ? o.range.start : span.start;
      const to = span.end > o.range.end ? o.range.end : span.end;
      const done = r.task.status === "done";
      const color = theme.plain ? theme.plain[done ? "done" : "open"] : mix(env.color(r.phase.color), theme.bg, done ? 0.4 : 0.9);
      const th = Math.min(8, h * 0.4);
      const x = span.dot ? xAt(from) + px / 2 - th / 2 : xAt(from);
      const w = span.dot ? th : Math.max(th, spanDays(from, to) * px);
      shapes.push({ t: "rect", x, y: mid - th / 2, w, h: th, r: th / 2, fill: color, name: r.task.title });
      if (theme.onBars) {
        const right = x + w + 8;
        clear(right, Math.min(measure(r.task.title, 11, false), x1 - right), mid, 14, at);
        text(r.task.title, right, mid, 11, theme.muted, { max: x1 - right });
      } else text(r.task.title, MARGIN + inset + 14, mid, 11, theme.muted, { max: labelW - 28 - inset });
    } else {
      if (!theme.onBars) text(env.text.milestones, MARGIN + inset, mid, 13, theme.muted, { max: labelW - 14 - inset });
      r.items.forEach((m, i) => {
        const x = xAt(m.date) + px / 2;
        shapes.push({ t: "diamond", x, y: mid, r: 8, fill: theme.milestone, stroke: theme.bg });
        const next = r.items[i + 1];
        const until = next ? xAt(next.date) + px / 2 - 12 : x1;
        const label = o.parts.has("dates") ? `${m.name}  ·  ${env.day(m.date, !sameYear)}` : m.name;
        const max = until - x - 13;
        const short = measure(label, 12, false) <= max ? label : m.name;
        const w = measure(short, 12, false);
        // The last one near the right edge gets its name on the left, when that side is free.
        const prev = r.items[i - 1];
        if (w > max && !next && !prev && x - 13 - w >= x0) {
          clear(x - 13 - w, w, mid, 18, at);
          text(short, x - 13, mid, 12, theme.ink, { align: "right" });
        } else if (max >= 24) {
          clear(x + 13, Math.min(w, max), mid, 18, at);
          text(short, x + 13, mid, 12, theme.ink, { max });
        }
      });
    }
    y += h;
  }

  // Today's label hangs under the chart, where it covers nothing.
  if (showToday) {
    const w = measure(env.text.today, 10, true) + 12;
    const x = Math.max(x0, Math.min(x1 - w, todayX - w / 2));
    shapes.push({ t: "rect", x, y: bottom, w, h: 16, r: theme.radius === 0 ? 0 : 8, fill: theme.today });
    text(env.text.today, x + w / 2, bottom + 8, 10, inkOn(theme.today), { bold: true, align: "center" });
  }

  return { w: W, h: H, bg: theme.bg, font, shapes };
}

/** A safe file name from the title ("Website relaunch" -> "website-relaunch-timeline.pdf"). */
export function exportFileName(title: string, ext: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug ? `${slug}-` : ""}timeline.${ext}`;
}

/** The range a preset stands for; a custom range is put in order and kept to at least a week. */
export function customRange(start: ISODate, end: ISODate): DayWindow {
  const [a, b] = start <= end ? [start, end] : [end, start];
  return spanDays(a, b) < 7 ? { start: a, end: addDays(a, 6) } : { start: a, end: b };
}
