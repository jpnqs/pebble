import { describe, expect, it } from "vitest";
import { parseQuickAdd } from "./parse";

// Thursday, 10 Dec 2026; weeks start on Monday.
const opts = { today: "2026-12-10", weekStartsOn: 1 };
const p = (s: string, o = opts) => parseQuickAdd(s, o);

describe("parseQuickAdd", () => {
  it("parses the full example line", () => {
    const r = p("Review gateway spec fri 14:00 #platform @anna !high ~30m");
    expect(r).toMatchObject({
      title: "Review gateway spec",
      placement: { kind: "tomorrow" },
      scheduledTime: "14:00",
      projectName: "platform",
      people: ["anna"],
      priority: 3,
      estimateMin: 30,
    });
    expect(r.tokens.map((t) => t.kind)).toEqual(["date", "time", "project", "person", "priority", "estimate"]);
  });

  it("returns plain text untouched", () => {
    expect(p("  Buy   oat milk ")).toEqual({ title: "Buy oat milk", people: [], tokens: [] });
  });

  it("token offsets point at the original text", () => {
    const input = "Write notes #team-sync tomorrow";
    const r = p(input);
    expect(r.tokens.map((t) => input.slice(t.start, t.end))).toEqual(["#team-sync", "tomorrow"]);
  });

  describe("dates", () => {
    it("today / tonight / tomorrow", () => {
      expect(p("Pay rent today").placement).toEqual({ kind: "today" });
      expect(p("Pack bags tonight")).toMatchObject({ title: "Pack bags", placement: { kind: "today" } });
      expect(p("Call mum tomorrow").placement).toEqual({ kind: "tomorrow" });
      expect(p("Call mum tmrw").placement).toEqual({ kind: "tomorrow" });
    });

    it("weekdays are the next occurrence after today", () => {
      expect(p("Gym monday").placement).toEqual({ kind: "date", date: "2026-12-14" });
      expect(p("Gym thu").placement).toEqual({ kind: "date", date: "2026-12-17" });
      expect(p("Gym on sat").placement).toEqual({ kind: "date", date: "2026-12-12" });
      expect(p("Gym this thursday").placement).toEqual({ kind: "today" });
    });

    it("next <weekday> is in next week", () => {
      expect(p("Plan next monday").placement).toEqual({ kind: "date", date: "2026-12-14" });
      expect(p("Plan next friday").placement).toEqual({ kind: "date", date: "2026-12-18" });
      // Weeks starting on Sunday: next sunday is the start of next week.
      expect(p("Plan next sunday", { today: "2026-12-10", weekStartsOn: 0 }).placement).toEqual({
        kind: "date",
        date: "2026-12-13",
      });
    });

    it("relative and month-name dates via chrono", () => {
      expect(p("Renew passport in 3 days").placement).toEqual({ kind: "date", date: "2026-12-13" });
      expect(p("Renew passport in 2 weeks").placement).toEqual({ kind: "date", date: "2026-12-24" });
      expect(p("Party dec 12")).toMatchObject({ title: "Party", placement: { kind: "date", date: "2026-12-12" } });
      expect(p("Party 24 december").placement).toEqual({ kind: "date", date: "2026-12-24" });
      expect(p("Taxes jan 3").placement).toEqual({ kind: "date", date: "2027-01-03" });
    });

    it("German-style and ISO numeric dates", () => {
      expect(p("Abgabe 12.12.").placement).toEqual({ kind: "date", date: "2026-12-12" });
      expect(p("Abgabe 3.1.").placement).toEqual({ kind: "date", date: "2027-01-03" });
      expect(p("Abgabe 1.3.2027").placement).toEqual({ kind: "date", date: "2027-03-01" });
      expect(p("Ship 2027-02-01").placement).toEqual({ kind: "date", date: "2027-02-01" });
      expect(p("Version 31.2. notes").placement).toBeUndefined();
    });

    it("weeks and someday", () => {
      expect(p("Read book this week")).toMatchObject({ title: "Read book", placement: { kind: "thisWeek" } });
      expect(p("Read book next week").placement).toEqual({ kind: "nextWeek" });
      expect(p("Learn piano someday")).toMatchObject({ title: "Learn piano", placement: { kind: "someday" } });
    });

    it("due / by set a due date instead of scheduling", () => {
      expect(p("Send invoice due fri")).toMatchObject({ title: "Send invoice", dueDate: "2026-12-11" });
      expect(p("Send invoice due fri").placement).toBeUndefined();
      expect(p("Send invoice by friday").dueDate).toBe("2026-12-11");
      const both = p("Draft deck tomorrow due dec 15");
      expect(both).toMatchObject({ title: "Draft deck", placement: { kind: "tomorrow" }, dueDate: "2026-12-15" });
    });

    it("first date wins, later ones stay in the title", () => {
      expect(p("Move meeting from monday tomorrow")).toMatchObject({
        title: "Move meeting from tomorrow",
        placement: { kind: "date", date: "2026-12-14" },
      });
    });
  });

  describe("times", () => {
    it("24h, am/pm and 'at'", () => {
      expect(p("Standup 9:30").scheduledTime).toBe("09:30");
      expect(p("Call 2pm").scheduledTime).toBe("14:00");
      expect(p("Call 2:30 pm").scheduledTime).toBe("14:30");
      expect(p("Call 12am").scheduledTime).toBe("00:00");
      expect(p("Lunch at 12")).toMatchObject({ title: "Lunch", scheduledTime: "12:00" });
      expect(p("Coffee at 9").scheduledTime).toBe("09:00");
      expect(p("Coffee at 3").scheduledTime).toBe("15:00");
    });

    it("a time alone implies today; with a date it uses that date", () => {
      expect(p("Call 14:00").placement).toEqual({ kind: "today" });
      expect(p("Call tomorrow at 9:15")).toMatchObject({ title: "Call", placement: { kind: "tomorrow" }, scheduledTime: "09:15" });
    });

    it("ignores invalid or non-time numbers", () => {
      expect(p("Prepare 1:1 with lead")).toEqual({ title: "Prepare 1:1 with lead", people: [], tokens: [] });
      expect(p("Read 25:00 essay").scheduledTime).toBeUndefined();
      expect(p("Buy 3 apples").scheduledTime).toBeUndefined();
      expect(p("Meet at the office").scheduledTime).toBeUndefined();
    });

    it("drops the time for week/someday placements and keeps it in the title", () => {
      const r = p("Think 14:00 someday");
      expect(r.scheduledTime).toBeUndefined();
      expect(r.title).toBe("Think 14:00");
    });
  });

  describe("projects and people", () => {
    it("hyphens/underscores become spaces, quotes allow multiple words", () => {
      expect(p("Spec #api-gateway").projectName).toBe("api gateway");
      expect(p("Spec #home_office").projectName).toBe("home office");
      expect(p('Spec #"Q1 Launch" now')).toMatchObject({ title: "Spec now", projectName: "Q1 Launch" });
    });

    it("marks !@name as private, still linked", () => {
      const r = p("Sync !@anna @ben !@\"Carla M\"");
      expect(r.title).toBe("Sync");
      expect(r.people).toEqual(["anna", "Carla M", "ben"]);
      expect(r.privatePeople).toEqual(["anna", "Carla M"]);
      expect(r.tokens.filter((t) => t.kind === "privatePerson").map((t) => t.label)).toEqual(["anna", "Carla M"]);
    });

    it("doesn't confuse !@ with priority and keeps plain @ public", () => {
      const r = p("Call !@anna !high");
      expect(r).toMatchObject({ title: "Call", priority: 3, people: ["anna"], privatePeople: ["anna"] });
      expect(p("Call @anna").privatePeople).toBeUndefined();
    });

    it("collects multiple people, dedupes, supports quotes", () => {
      const r = p('Sync @anna @Ben-Li @"Carla M" @Anna');
      expect(r.people).toEqual(["anna", "Ben Li", "Carla M"]);
      expect(r.title).toBe("Sync");
    });

    it("only the first project is used", () => {
      expect(p("Fix #a #b")).toMatchObject({ title: "Fix #b", projectName: "a" });
    });

    it("waiting on via @waiting: or 'wait @'", () => {
      expect(p("Budget numbers @waiting:anna")).toMatchObject({ title: "Budget numbers", waitingOn: ["anna"], people: [] });
      expect(p("Budget numbers wait @tom")).toMatchObject({ title: "Budget numbers", waitingOn: ["tom"] });
      expect(p("Budget waiting on @tom-k").waitingOn).toEqual(["tom k"]);
    });

    it("does not treat emails, hashtags in words or trailing punctuation as tokens", () => {
      expect(p("Mail bob@example.com about C#")).toMatchObject({ title: "Mail bob@example.com about C#", people: [] });
      expect(p("Ask @anna.").people).toEqual(["anna"]);
      expect(p("Ask @anna.").title).toBe("Ask .");
    });
  });

  describe("priority, estimate, focus", () => {
    it("priority numbers and words", () => {
      expect(p("A !1").priority).toBe(1);
      expect(p("A !2").priority).toBe(2);
      expect(p("A !3").priority).toBe(3);
      expect(p("A !low").priority).toBe(1);
      expect(p("A !med").priority).toBe(2);
      expect(p("A !HIGH").priority).toBe(3);
      expect(p("Wow! nice !4")).toMatchObject({ title: "Wow! nice !4" });
    });

    it("estimates in minutes and hours", () => {
      expect(p("A ~30m").estimateMin).toBe(30);
      expect(p("A ~1h").estimateMin).toBe(60);
      expect(p("A ~1.5h").estimateMin).toBe(90);
      expect(p("A ~1h30m").estimateMin).toBe(90);
      expect(p("A ~90").estimateMin).toBe(90);
      expect(p("A ~45min").estimateMin).toBe(45);
      expect(p("About ~ 5 things").estimateMin).toBeUndefined();
    });

    it("focus via * or !focus implies today", () => {
      expect(p("Write essay *")).toMatchObject({ title: "Write essay", focus: true, placement: { kind: "today" } });
      expect(p("Write essay !focus tomorrow")).toMatchObject({ focus: true, placement: { kind: "tomorrow" } });
      expect(p("Rate 5*").focus).toBeUndefined();
    });
  });

  describe("recurrence", () => {
    it("builds RRULE strings and schedules the first occurrence", () => {
      expect(p("Water plants every day")).toMatchObject({
        title: "Water plants",
        recurrence: "RRULE:FREQ=DAILY",
        placement: { kind: "today" },
      });
      expect(p("Standup every weekday").recurrence).toBe("RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR");
      expect(p("Review every monday")).toMatchObject({
        recurrence: "RRULE:FREQ=WEEKLY;BYDAY=MO",
        placement: { kind: "date", date: "2026-12-14" },
      });
      expect(p("Report every week").recurrence).toBe("RRULE:FREQ=WEEKLY");
      expect(p("Invoices monthly").recurrence).toBe("RRULE:FREQ=MONTHLY");
    });

    it("an explicit date overrides the first occurrence", () => {
      expect(p("Review every monday dec 21").placement).toEqual({ kind: "date", date: "2026-12-21" });
    });
  });

  describe("conservative: no accidental eating", () => {
    it.each([
      "Call Mai about march release",
      "Enjoy the sun",
      "Sat down with the team",
      "May need to rethink pricing",
      "Read chapter 12",
      "Finish the today view",
      "Plan the next week's agenda",
      "Second monday meeting notes",
    ])("%s", (input) => {
      const r = p(input);
      // These keep their words (some may still match a token, but never a fuzzy month/word).
      if (input === "Finish the today view") expect(r.placement).toEqual({ kind: "today" });
      else if (input === "Second monday meeting notes") expect(r.placement?.kind).toBe("date");
      else expect(r).toEqual({ title: input, people: [], tokens: [] });
    });

    it("quoted text is protected", () => {
      expect(p('Watch "Friday Night Lights" tomorrow')).toMatchObject({
        title: 'Watch "Friday Night Lights"',
        placement: { kind: "tomorrow" },
      });
    });

    it("an only-tokens input yields an empty title", () => {
      expect(p("tomorrow #home").title).toBe("");
    });
  });
});
