/**
 * Quick-add parser: turns one line like
 *   `Review gateway spec fri 14:00 #platform @anna !high ~30m`
 * into structured task fields. `@anna` links a person (and sends the task when Anna is a connected Pebble
 * user, decided by `pickRecipient()`); `!@anna` links her privately, never sent. Pure and deterministic: "now" comes in as `today` (+ `weekStartsOn`),
 * so the same input always gives the same output (and server/client agree).
 *
 * Philosophy: be conservative. A word is only eaten when it is unambiguously a token; anything
 * else stays in the title verbatim. Parser keywords are English.
 */
import * as chrono from "chrono-node";
import { RRule, type Weekday } from "rrule";
import { addDaysISO, weekStartOf, type ISODate } from "@/lib/dates";
import type { Placement } from "@/lib/tasks/placement";

export type TokenKind =
  | "date"
  | "time"
  | "due"
  | "project"
  | "person"
  | "privatePerson"
  | "waiting"
  | "priority"
  | "estimate"
  | "focus"
  | "recurrence";

export type Token = {
  /** Offsets into the input string, `end` exclusive. */
  start: number;
  end: number;
  kind: TokenKind;
  /** Normalized value: ISO date, "HH:MM", project/person name, priority 1-3, minutes, RRULE, … */
  label: string;
};

export type ParsedQuickAdd = {
  title: string;
  placement?: Placement;
  scheduledTime?: string;
  dueDate?: ISODate;
  /** 1 low · 2 medium · 3 high (0 = none is never produced). */
  priority?: number;
  estimateMin?: number;
  projectName?: string;
  /** Everyone mentioned with `@` or `!@` (all get linked to the task). */
  people: string[];
  /** The subset written `!@name`: linked, but never sent to their Pebble. */
  privatePeople?: string[];
  waitingOn?: string[];
  /** RRULE string, e.g. `RRULE:FREQ=WEEKLY;BYDAY=MO`. */
  recurrence?: string;
  focus?: boolean;
  tokens: Token[];
};

export type ParseOptions = { today: ISODate; weekStartsOn: number };

// ── Helpers ──────────────────────────────────────────────────────────────────

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
};
/** Abbreviations that are also common English words: only accepted with a prefix ("on sat", "next sun"). */
const AMBIGUOUS_WEEKDAYS = new Set(["sun", "sat", "wed"]);
const WEEKDAY_WORDS = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join("|");
const RRULE_DAYS: Weekday[] = [RRule.SU, RRule.MO, RRule.TU, RRule.WE, RRule.TH, RRule.FR, RRule.SA];

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";

/** Tokens must stand alone: preceded by start/whitespace/"(" and followed by end/whitespace/punctuation. */
const B = "(?<=^|[\\s(])";
const E = "(?=$|[\\s,.;:!?)])";

function dayOfWeek(day: ISODate) {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function isoFromParts(y: number, m: number, d: number): ISODate | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

/** "anna-lena_b" → "anna lena b"; `"Anna B"` → "Anna B". */
function cleanName(raw: string) {
  const quoted = raw.match(/^"(.*)"$/);
  if (quoted) return quoted[1]!.trim().replace(/\s+/g, " ");
  return raw.replace(/[-_]+/g, " ").trim().replace(/\s+/g, " ");
}

/** Next occurrence of a weekday strictly after today (1–7 days ahead). */
function upcomingWeekday(today: ISODate, wd: number) {
  const diff = (wd - dayOfWeek(today) + 7) % 7 || 7;
  return addDaysISO(today, diff);
}

/** First occurrence on/after today. */
function weekdayOnOrAfter(today: ISODate, wd: number) {
  return addDaysISO(today, (wd - dayOfWeek(today) + 7) % 7);
}

/** That weekday inside next week (respecting the user's week start). */
function weekdayNextWeek(today: ISODate, wd: number, weekStartsOn: number) {
  const nextWeekStart = addDaysISO(weekStartOf(today, weekStartsOn), 7);
  return addDaysISO(nextWeekStart, (wd - weekStartsOn + 7) % 7);
}

function dateToPlacement(date: ISODate, today: ISODate): Placement {
  if (date === today) return { kind: "today" };
  if (date === addDaysISO(today, 1)) return { kind: "tomorrow" };
  return { kind: "date", date };
}

// ── Parser ───────────────────────────────────────────────────────────────────

type Span = { start: number; end: number };

export function parseQuickAdd(input: string, opts: ParseOptions): ParsedQuickAdd {
  const { today, weekStartsOn } = opts;
  const tokens: Token[] = [];
  /** Text with consumed / protected regions blanked out (same length, so offsets stay valid). */
  let masked = input;

  const taken: Span[] = [];
  const isFree = (s: number, e: number) => !taken.some((t) => s < t.end && e > t.start);
  const blank = (s: number, e: number) => {
    masked = masked.slice(0, s) + " ".repeat(e - s) + masked.slice(e);
  };
  const take = (start: number, end: number, kind: TokenKind, label: string) => {
    taken.push({ start, end });
    tokens.push({ start, end, kind, label });
    blank(start, end);
  };
  /** Run a global regex over the masked text; callback returns true to consume the match. */
  const scan = (re: RegExp, fn: (m: RegExpExecArray) => boolean | void) => {
    const src = masked;
    for (const m of src.matchAll(re)) {
      if (m.index === undefined || !isFree(m.index, m.index + m[0].length)) continue;
      fn(m as RegExpExecArray);
    }
  };

  const result: ParsedQuickAdd = { title: "", people: [], tokens };

  // Plain "quoted text" is protected from parsing (kept verbatim in the title).
  for (const m of input.matchAll(/(?<=^|[\s(])"[^"]*"/g)) {
    taken.push({ start: m.index!, end: m.index! + m[0].length });
    blank(m.index!, m.index! + m[0].length);
  }
  const protectedSpans = taken.splice(0);

  const NAME = `("[^"]+"|[\\p{L}\\p{N}][\\p{L}\\p{N}._'-]*[\\p{L}\\p{N}]|[\\p{L}\\p{N}])`;

  // Sigil tokens use the original input (quotes allowed inside #"..." and @"..."), but skip protected spans.
  const scanInput = (re: RegExp, fn: (m: RegExpExecArray) => void) => {
    for (const m of input.matchAll(re)) {
      const s = m.index!;
      const e = s + m[0].length;
      if (!isFree(s, e) || protectedSpans.some((p) => s < p.end && e > p.start)) continue;
      fn(m as RegExpExecArray);
    }
  };

  // Waiting on: "@waiting:anna", "wait @anna", "waiting on @anna", "waiting for @anna".
  scanInput(new RegExp(`${B}@wait(?:ing)?:${NAME}${E}`, "giu"), (m) => {
    const name = cleanName(m[1]!);
    take(m.index!, m.index! + m[0].length, "waiting", name);
    (result.waitingOn ??= []).push(name);
  });
  scanInput(new RegExp(`${B}wait(?:ing)?(?:\\s+(?:on|for))?\\s+@${NAME}${E}`, "giu"), (m) => {
    const name = cleanName(m[1]!);
    take(m.index!, m.index! + m[0].length, "waiting", name);
    (result.waitingOn ??= []).push(name);
  });

  // #project (first one wins, later ones stay in the title).
  scanInput(new RegExp(`${B}#${NAME}${E}`, "gu"), (m) => {
    if (result.projectName) return;
    const name = cleanName(m[1]!);
    result.projectName = name;
    take(m.index!, m.index! + m[0].length, "project", name);
  });

  const samePerson = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

  // !@person: linked privately (never sent). Before @person, which would otherwise not see the "!".
  scanInput(new RegExp(`${B}!@${NAME}${E}`, "gu"), (m) => {
    const name = cleanName(m[1]!);
    if (!result.people.some((p) => samePerson(p, name))) result.people.push(name);
    const priv = (result.privatePeople ??= []);
    if (!priv.some((p) => samePerson(p, name))) priv.push(name);
    take(m.index!, m.index! + m[0].length, "privatePerson", name);
  });

  // @person
  scanInput(new RegExp(`${B}@${NAME}${E}`, "gu"), (m) => {
    const name = cleanName(m[1]!);
    if (!result.people.some((p) => p.toLowerCase() === name.toLowerCase())) result.people.push(name);
    take(m.index!, m.index! + m[0].length, "person", name);
  });

  // !focus / * → focus
  scan(new RegExp(`${B}(?:!focus|\\*)${E}`, "gi"), (m) => {
    result.focus = true;
    take(m.index!, m.index! + m[0].length, "focus", "focus");
  });

  // Priority: !1–!3, !low, !med(ium), !high (also !hi / !lo).
  scan(new RegExp(`${B}!(1|2|3|low|lo|med|medium|high|hi)${E}`, "gi"), (m) => {
    if (result.priority) return;
    const v = m[1]!.toLowerCase();
    const p = /^\d$/.test(v) ? Number(v) : v.startsWith("l") ? 1 : v.startsWith("m") ? 2 : 3;
    result.priority = p;
    take(m.index!, m.index! + m[0].length, "priority", String(p));
  });

  // Estimate: ~30m, ~1h, ~1.5h, ~1h30m, ~45min, ~90 (minutes).
  scan(new RegExp(`${B}~(?:(\\d+(?:[.,]\\d+)?)\\s?(h|hr|hrs|hours?)(?:\\s?(\\d+)\\s?(?:m|min|mins)?)?|(\\d+)\\s?(?:m|min|mins|minutes?)?)${E}`, "gi"), (m) => {
    if (result.estimateMin) return;
    const minutes = m[1]
      ? Math.round(parseFloat(m[1].replace(",", ".")) * 60) + (m[3] ? Number(m[3]) : 0)
      : Number(m[4]);
    if (!minutes || minutes > 24 * 60) return;
    result.estimateMin = minutes;
    take(m.index!, m.index! + m[0].length, "estimate", String(minutes));
  });

  const recurrence: { start?: ISODate } = {};
  // Recurrence: every day / daily / every weekday / weekdays / every monday / every week / weekly / every month / monthly.
  scan(
    new RegExp(`${B}(?:every\\s+(day|weekday|week|month|year|(?:${WEEKDAY_WORDS})s?)|(daily|weekly|monthly|yearly))${E}`, "gi"),
    (m) => {
      if (result.recurrence) return;
      const word = (m[1] ?? m[2]!).toLowerCase();
      let rule: RRule;
      let first: ISODate = today;
      if (word === "day" || word === "daily") rule = new RRule({ freq: RRule.DAILY });
      else if (word === "weekday") {
        rule = new RRule({ freq: RRule.WEEKLY, byweekday: [RRule.MO, RRule.TU, RRule.WE, RRule.TH, RRule.FR] });
        const wd = dayOfWeek(today);
        first = addDaysISO(today, wd === 6 ? 2 : wd === 0 ? 1 : 0);
      } else if (word === "week" || word === "weekly") rule = new RRule({ freq: RRule.WEEKLY });
      else if (word === "month" || word === "monthly") rule = new RRule({ freq: RRule.MONTHLY });
      else if (word === "year" || word === "yearly") rule = new RRule({ freq: RRule.YEARLY });
      else {
        const wd = WEEKDAYS[word.replace(/s$/, "")] ?? WEEKDAYS[word];
        if (wd === undefined) return;
        rule = new RRule({ freq: RRule.WEEKLY, byweekday: [RRULE_DAYS[wd]!] });
        first = weekdayOnOrAfter(today, wd);
      }
      result.recurrence = rule.toString();
      recurrence.start = first;
      take(m.index!, m.index! + m[0].length, "recurrence", result.recurrence);
    },
  );

  // Time: 14:00, 9:30, 2pm, 2:30pm, "at 9", "at 14".
  scan(new RegExp(`${B}(?:at\\s+)?(?:(\\d{1,2}):(\\d{2})\\s?(am|pm)?|(\\d{1,2})\\s?(am|pm))${E}`, "gi"), (m) => {
    if (result.scheduledTime) return;
    let h = Number(m[1] ?? m[4]);
    const min = m[2] ? Number(m[2]) : 0;
    const ampm = (m[3] ?? m[5])?.toLowerCase();
    if (ampm) {
      if (h < 1 || h > 12) return;
      if (ampm === "pm" && h < 12) h += 12;
      if (ampm === "am" && h === 12) h = 0;
    }
    if (h > 23 || min > 59) return;
    result.scheduledTime = `${pad2(h)}:${pad2(min)}`;
    take(m.index!, m.index! + m[0].length, "time", result.scheduledTime);
  });
  // "at 9" (bare hour after "at"): 1–6 are read as afternoon, 7–23 as-is.
  scan(new RegExp(`${B}at\\s+(\\d{1,2})${E}`, "gi"), (m) => {
    if (result.scheduledTime) return;
    let h = Number(m[1]);
    if (h > 23) return;
    if (h >= 1 && h <= 6) h += 12;
    result.scheduledTime = `${pad2(h)}:00`;
    take(m.index!, m.index! + m[0].length, "time", result.scheduledTime);
  });

  // ── Dates ──────────────────────────────────────────────────────────────────
  // Each date candidate may be prefixed by "due"/"by"/"deadline" (→ dueDate) or "on" (just eaten).
  type DateHit = { start: number; end: number; date?: ISODate; placement?: Placement };
  const hits: DateHit[] = [];
  const addHit = (h: DateHit) => {
    if (isFree(h.start, h.end) && !hits.some((x) => h.start < x.end && h.end > x.start)) hits.push(h);
  };

  // Keyword places.
  scan(new RegExp(`${B}(today|tonight|tomorrow|tmrw?|someday|this\\s+week|next\\s+week)${E}`, "gi"), (m) => {
    const w = m[1]!.toLowerCase().replace(/\s+/g, " ");
    const s = m.index!;
    const e = s + m[0].length;
    if (w === "today" || w === "tonight") addHit({ start: s, end: e, date: today });
    else if (w.startsWith("tom") || w.startsWith("tmr")) addHit({ start: s, end: e, date: addDaysISO(today, 1) });
    else if (w === "someday") addHit({ start: s, end: e, placement: { kind: "someday" } });
    else if (w === "this week") addHit({ start: s, end: e, placement: { kind: "thisWeek" } });
    else addHit({ start: s, end: e, placement: { kind: "nextWeek" } });
  });

  // Weekdays: "fri", "friday", "on sat", "this friday", "next monday".
  scan(new RegExp(`${B}(?:(next|this|on)\\s+)?(${WEEKDAY_WORDS})${E}`, "gi"), (m) => {
    const prefix = m[1]?.toLowerCase();
    const word = m[2]!.toLowerCase();
    if (!prefix && AMBIGUOUS_WEEKDAYS.has(word)) return;
    const wd = WEEKDAYS[word]!;
    const date =
      prefix === "next"
        ? weekdayNextWeek(today, wd, weekStartsOn)
        : prefix === "this"
          ? weekdayOnOrAfter(today, wd)
          : upcomingWeekday(today, wd);
    addHit({ start: m.index!, end: m.index! + m[0].length, date });
  });

  // German / European numeric dates: 12.12. · 12.12.2026 · 1.3.27
  scan(new RegExp(`${B}(\\d{1,2})\\.(\\d{1,2})\\.(\\d{2}|\\d{4})?(?=$|[\\s,;:!?)])`, "g"), (m) => {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
    if (m[3]?.length === 2) y += 2000;
    let date = isoFromParts(y, mo, d);
    if (date && !m[3] && date < today) date = isoFromParts(y + 1, mo, d);
    if (date) addHit({ start: m.index!, end: m.index! + m[0].length, date });
  });

  // ISO dates: 2026-12-24
  scan(new RegExp(`${B}(\\d{4})-(\\d{2})-(\\d{2})${E}`, "g"), (m) => {
    const date = isoFromParts(Number(m[1]), Number(m[2]), Number(m[3]));
    if (date) addHit({ start: m.index!, end: m.index! + m[0].length, date });
  });

  // chrono-node for the fuzzier forms, accepted only when the match is clearly a date:
  // "dec 12", "12 december", "december 12th 2027", "in 3 days", "in 2 weeks".
  {
    const [y, mo, d] = today.split("-").map(Number) as [number, number, number];
    const ref = new Date(y, mo - 1, d, 12, 0, 0);
    const accept = new RegExp(
      `^(?:in\\s+(?:\\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten)\\s+(?:days?|weeks?|months?)|(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTHS})\\.?(?:,?\\s+\\d{4})?)$`,
      "i",
    );
    for (const r of chrono.casual.parse(masked, ref, { forwardDate: true })) {
      const text = r.text.trim();
      const start = r.index + r.text.indexOf(text);
      const end = start + text.length;
      // Must stand alone as words.
      if ((start > 0 && !/[\s(]/.test(masked[start - 1]!)) || (end < masked.length && !/[\s,.;:!?)]/.test(masked[end]!))) continue;
      if (!accept.test(text)) continue;
      const date = isoFromParts(r.start.get("year")!, r.start.get("month")!, r.start.get("day")!);
      if (date) addHit({ start, end, date });
    }
  }

  hits.sort((a, b) => a.start - b.start);
  let scheduled = false;
  for (const h of hits) {
    // Look behind for a prefix keyword.
    const before = masked.slice(0, h.start);
    const due = before.match(/(?:^|[\s(])((?:due|by|deadline)(?:\s+on)?\s+)$/i);
    const on = before.match(/(?:^|[\s(])(on\s+)$/i);
    if (due && h.date) {
      if (result.dueDate) continue;
      const s = h.start - due[1]!.length;
      result.dueDate = h.date;
      take(s, h.end, "due", h.date);
      continue;
    }
    if (scheduled) continue;
    scheduled = true;
    const s = on && h.date ? h.start - on[1]!.length : h.start;
    result.placement = h.placement ?? dateToPlacement(h.date!, today);
    take(s, h.end, "date", h.date ?? h.placement!.kind);
  }

  // A recurrence without an explicit date starts at its first occurrence.
  if (!result.placement && recurrence.start) result.placement = dateToPlacement(recurrence.start, today);
  // A time without a date means today.
  if (result.scheduledTime && !result.placement) result.placement = { kind: "today" };
  // Times only make sense on a specific day.
  if (result.scheduledTime && result.placement && !["today", "tomorrow", "date"].includes(result.placement.kind)) {
    // Leave the time text in the title rather than silently dropping it.
    tokens.splice(tokens.findIndex((t) => t.kind === "time"), 1);
    delete result.scheduledTime;
  }
  // Focus means today.
  if (result.focus && !result.placement) result.placement = { kind: "today" };

  // Title: input minus consumed tokens, whitespace collapsed.
  const consumed = tokens.map((t) => [t.start, t.end] as const);
  let title = "";
  for (let i = 0; i < input.length; i++) {
    title += consumed.some(([s, e]) => i >= s && i < e) ? " " : input[i];
  }
  result.title = title.replace(/\s+/g, " ").trim();
  tokens.sort((a, b) => a.start - b.start);
  return result;
}
