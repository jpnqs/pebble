import { describe, expect, it } from "vitest";
import {
  customRange,
  drawTimeline,
  EXPORT_STYLES,
  exportDetail,
  exportFileName,
  hasRows,
  inkOn,
  mix,
  type ExportEnv,
  type ExportOptions,
  type ExportPart,
} from "./timeline-export";
import type { TimelineModel, TimelineTask } from "./timeline";

const env: ExportEnv = {
  measure: (text, size) => text.length * size * 0.5,
  color: () => "#5b9b7d",
  header: (_d, _r, day) => day.slice(5),
  day: (day) => day,
  text: { today: "Today", milestones: "Milestones", page: (n, total) => `${n} / ${total}` },
  today: "2026-02-01",
  weekStartsOn: 1,
};
const phase = (id: string, startDate: string, endDate: string, position = 0) => ({ id, name: `Phase ${id}`, startDate, endDate, color: "sage", position });
const model: TimelineModel & { tasks: TimelineTask[] } = {
  phases: [phase("a", "2026-01-01", "2026-01-31"), phase("b", "2026-02-01", "2026-03-15", 1), phase("c", "2026-06-01", "2026-06-30", 2)],
  milestones: [
    { id: "m1", name: "Kickoff", date: "2026-01-05", phaseId: "a" },
    { id: "m2", name: "Launch", date: "2026-03-20", phaseId: null },
  ],
  dependencies: [{ phaseId: "b", dependsOnId: "a" }],
  tasks: [{ id: "t", title: "Write copy", phaseId: "a", status: "done", scheduledDate: "2026-01-03", dueDate: "2026-01-09" }],
};
const parts = new Set<ExportPart>(["dates", "progress", "milestones", "links", "today"]);
const options = (o: Partial<ExportOptions> = {}): ExportOptions => ({
  title: "Relaunch",
  style: "soft",
  range: { start: "2026-01-01", end: "2026-03-31" },
  detail: "weeks",
  hidden: new Set(),
  parts,
  page: { w: 1280, h: 720, grow: false },
  ...o,
});
const texts = (o: ExportOptions, m = model) => drawTimeline(m, o, env).flatMap((p) => p.shapes.flatMap((s) => (s.t === "text" ? [s.text] : [])));
const count = (o: ExportOptions, t: string, m = model) => drawTimeline(m, o, env).flatMap((p) => p.shapes).filter((s) => s.t === t).length;

describe("drawTimeline", () => {
  it("shows the phases in range and leaves out the rest", () => {
    const shown = texts(options());
    expect(shown).toContain("Phase a");
    expect(shown).toContain("Phase b");
    expect(shown).not.toContain("Phase c");
  });
  it("leaves out hidden phases with their milestones and links", () => {
    const o = options({ hidden: new Set(["a"]) });
    expect(texts(o)).not.toContain("Phase a");
    expect(count(options(), "diamond")).toBe(2);
    expect(count(o, "diamond")).toBe(1);
    expect(count(options(), "head")).toBe(1);
    expect(count(o, "head")).toBe(0);
  });
  it("draws only the parts asked for", () => {
    const bare = options({ parts: new Set() });
    expect(count(bare, "diamond") + count(bare, "head")).toBe(0);
    expect(texts(bare)).not.toContain("Today");
    expect(texts(options())).toContain("Today");
    expect(texts(options({ parts: new Set<ExportPart>(["tasks"]) })).some((t) => t.startsWith("Write"))).toBe(true);
  });
  it("keeps every shape on the page, in every style, also when phases are cut off", () => {
    for (const style of EXPORT_STYLES) {
      const [page] = drawTimeline(model, options({ style, range: { start: "2026-01-15", end: "2026-02-20" } }), env);
      for (const s of page!.shapes) {
        if (s.t === "rect") {
          expect(s.x).toBeGreaterThanOrEqual(0);
          expect(s.x + s.w).toBeLessThanOrEqual(page!.w);
          expect(s.y + s.h).toBeLessThanOrEqual(page!.h);
        }
        if (s.t === "text") expect(s.align === "left" ? s.x + s.w : s.x).toBeLessThanOrEqual(page!.w);
      }
    }
  });
  it("puts a phase and its tasks on one lane", () => {
    const o = options({ style: "lanes", parts: new Set<ExportPart>(["tasks"]) });
    const lanes = drawTimeline(model, o, env)[0]!.shapes.filter((s) => s.t === "rect" && s.x === 48 && s.fill === mix("#5b9b7d", "#ffffff", 0.13));
    expect(lanes).toHaveLength(2);
    expect(lanes[0]!.t === "rect" && lanes[1]!.t === "rect" && lanes[0]!.h > lanes[1]!.h).toBe(true);
  });
  it("measures in the font it is drawn in", () => {
    const fonts = new Set<string>();
    const [page] = drawTimeline(model, options({ style: "paper" }), { ...env, measure: (t, size, _b, font) => (fonts.add(font), t.length * size * 0.5) });
    expect(page!.font).toBe("serif");
    expect([...fonts]).toEqual(["serif"]);
  });
  it("continues on further pages, or grows into one tall image", () => {
    const many = { ...model, dependencies: [], phases: Array.from({ length: 45 }, (_, i) => phase(`p${i}`, "2026-01-01", "2026-02-01", i)) };
    const pages = drawTimeline(many, options(), env);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flatMap((p) => p.shapes).filter((s) => s.t === "text" && s.text.startsWith("Phase ")).length).toBe(45);
    // Every phase keeps its dates.
    expect(pages.flatMap((p) => p.shapes).filter((s) => s.t === "text" && s.text.startsWith("2026-01-01 – 2026-02-01")).length).toBe(45);
    const image = drawTimeline(many, options({ page: { w: 1280, h: 720, grow: true } }), env);
    expect(image).toHaveLength(1);
    expect(image[0]!.h).toBeGreaterThan(720);
  });
  it("knows when nothing is left", () => {
    expect(hasRows(model, options())).toBe(true);
    expect(hasRows(model, options({ range: { start: "2030-01-01", end: "2030-02-01" } }))).toBe(false);
    expect(drawTimeline(model, options({ range: { start: "2030-01-01", end: "2030-02-01" } }), env)).toHaveLength(1);
  });
});

describe("export options", () => {
  it("keeps the zoom while it is readable", () => {
    const year = { start: "2026-01-01", end: "2026-12-31" };
    expect(exportDetail("weeks", year)).toBe("weeks");
    expect(exportDetail("days", year)).toBe("weeks");
    expect(exportDetail("auto", year)).toBe("months");
    expect(exportDetail("auto", { start: "2026-01-01", end: "2026-01-20" })).toBe("days");
    expect(exportDetail("months", { start: "2020-01-01", end: "2040-01-01" })).toBe("years");
  });
  it("orders and widens a custom range", () => {
    expect(customRange("2026-03-01", "2026-01-01")).toEqual({ start: "2026-01-01", end: "2026-03-01" });
    expect(customRange("2026-03-01", "2026-03-01")).toEqual({ start: "2026-03-01", end: "2026-03-07" });
  });
  it("mixes colours and picks readable ink", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(inkOn("#222222")).toBe("#ffffff");
    expect(inkOn("#f0e0a0")).toBe("#1f1d1a");
  });
  it("names the file after the title", () => {
    expect(exportFileName("Größe & Café: Q1", "pdf")).toBe("große-cafe-q1-timeline.pdf");
    expect(exportFileName("  ", "png")).toBe("timeline.png");
  });
});
