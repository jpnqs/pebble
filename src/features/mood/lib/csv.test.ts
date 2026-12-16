import { describe, expect, it } from "vitest";
import { csvCell, moodsToCsv } from "./csv";

describe("mood CSV", () => {
  it("leaves plain cells alone", () => {
    expect(csvCell("slept well")).toBe("slept well");
    expect(csvCell("2026-12-16")).toBe("2026-12-16");
    expect(csvCell("")).toBe("");
  });

  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("tired, but ok")).toBe('"tired, but ok"');
    expect(csvCell('a "good" day')).toBe('"a ""good"" day"');
    expect(csvCell("one\ntwo")).toBe('"one\ntwo"');
  });

  it("defuses cells a spreadsheet would run as a formula", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+49 call mum")).toBe("'+49 call mum");
    expect(csvCell("-ish")).toBe("'-ish");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\t=cmd")).toBe("'\t=cmd");
    expect(csvCell("\r=cmd")).toBe("\"'\r=cmd\"");
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    // Only at the start.
    expect(csvCell("1+1=2")).toBe("1+1=2");
  });

  it("writes one row per check-in under a header", () => {
    const csv = moodsToCsv([
      { date: "2026-12-15", mood: 2, tags: ["tired", "stressed"], note: "=bad" },
      { date: "2026-12-16", mood: 5, tags: [], note: null },
    ]);
    expect(csv.split("\n")).toEqual([
      "date,mood,level,tags,note",
      "2026-12-15,2,low,tired stressed,'=bad",
      "2026-12-16,5,great,,",
    ]);
  });
});
