/**
 * Pure helpers for meeting notes: turning a markdown line into a task (or a `!decision` line into a
 * project decision) and marking it as converted. No React, no server imports: unit-tested in lines.test.ts.
 */

/** Marker written into a note line once it became a task: `- [→] Send the spec to @anna`. */
export const CONVERTED_MARKER = "[→]";
/** Marker written into a `!decision` line once it was recorded: `- [!] Go with Postgres`. */
export const DECISION_MARKER = "[!]";

export type PersonMention = { name: string; role: "related" | "waiting_on" };

export type ActionLine = {
  /** Task title: the line without list markers and `@` sigils. */
  title: string;
  /** People mentioned with `@name` (related) or `@waiting:name` / `wait @name` (waiting on). */
  mentions: PersonMention[];
};

// Leading list syntax: indentation, bullet / number, optional checkbox ([ ], [x], [→]).
const LIST_PREFIX = /^(\s*)(?:(?:[-*+]|\d+[.)])\s+)?(?:\[(?: |x|X|→|!)\]\s*)?/;
const CONVERTED = /^\s*(?:(?:[-*+]|\d+[.)])\s+)?\[(?:→|!)\]/;
const DECISION = /^!decision\b[\s:–—-]*/i;
const HEADING = /^\s*#{1,6}\s/;

/** Splits a line into its indentation and the text after list markers / checkboxes. */
export function stripListMarker(line: string): { indent: string; text: string } {
  const m = LIST_PREFIX.exec(line)!;
  return { indent: m[1] ?? "", text: line.slice(m[0].length).trim() };
}

/** Whether the line was already turned into a task or recorded as a decision. */
export function isConverted(line: string) {
  return CONVERTED.test(line);
}

/** Whether a line can become a task: has text, is not a heading and was not converted yet. */
export function isConvertible(line: string) {
  if (isConverted(line) || HEADING.test(line)) return false;
  return parseActionLine(line).title.length > 0;
}

/** Rewrites a line as converted: `  * [ ] Do it` → `  - [→] Do it`. */
export function markConverted(line: string) {
  const { indent, text } = stripListMarker(line);
  return `${indent}- ${CONVERTED_MARKER} ${text}`;
}

/** Whether a (not yet converted) line starts with `!decision` after its list marker. */
export function isDecisionLine(line: string) {
  return !isConverted(line) && DECISION.test(stripListMarker(line).text);
}

/** The decision a `!decision` line records (`- !decision: Go with Postgres` → `Go with Postgres`), "" if none. */
export function parseDecisionLine(line: string) {
  return stripListMarker(line).text.replace(DECISION, "").replace(/\s+/g, " ").trim();
}

/** Rewrites a recorded decision line: `- !decision Go with Postgres` → `- [!] Go with Postgres`. */
export function markDecision(line: string) {
  const { indent } = stripListMarker(line);
  return `${indent}- ${DECISION_MARKER} ${parseDecisionLine(line)}`;
}

/** What Ctrl+Enter does with a line: record a decision, create a task, or nothing. */
export function lineKind(line: string): "decision" | "task" | null {
  if (isDecisionLine(line)) return parseDecisionLine(line) ? "decision" : null;
  return isConvertible(line) ? "task" : null;
}

const NAME = `("[^"]+"|[\\p{L}\\p{N}][\\p{L}\\p{N}._'-]*[\\p{L}\\p{N}]|[\\p{L}\\p{N}])`;
const B = "(?<=^|[\\s(])";
const E = "(?=$|[\\s,.;:!?)])";

function cleanName(raw: string) {
  return raw.replace(/^"|"$/g, "").trim();
}

/**
 * Parses a note line into a task title plus people mentions. Deliberately small:
 * - list markers and checkboxes are stripped (`- `, `* `, `1. `, `[ ]`, `[x]`)
 * - `@anna` → related, `@waiting:anna`, `wait @anna`, `waiting on/for @anna` → waiting on
 * - the names stay readable in the title (`Ask @anna about X` → `Ask anna about X`)
 */
export function parseActionLine(line: string): ActionLine {
  const { text } = stripListMarker(line);
  const mentions: PersonMention[] = [];
  const add = (name: string, role: PersonMention["role"]) => {
    const existing = mentions.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (!existing) mentions.push({ name, role });
    else if (role === "waiting_on") existing.role = "waiting_on";
  };

  // Waiting-on phrases first so their names get the stronger role.
  for (const m of text.matchAll(new RegExp(`${B}wait(?:ing)?(?:\\s+(?:on|for))?\\s+@${NAME}${E}`, "giu"))) {
    add(cleanName(m[1]!), "waiting_on");
  }
  const title = text
    .replace(new RegExp(`${B}@wait(?:ing)?:${NAME}${E}`, "giu"), (_, name: string) => {
      add(cleanName(name), "waiting_on");
      return cleanName(name);
    })
    .replace(new RegExp(`${B}@${NAME}${E}`, "gu"), (_, name: string) => {
      add(cleanName(name), "related");
      return cleanName(name);
    })
    .replace(/\s+/g, " ")
    .trim();

  return { title, mentions };
}

// ── Lines in a textarea ──────────────────────────────────────────────────────

export type LineRange = { start: number; end: number };

/** Character range of the line containing `pos` (end excludes the newline). */
export function lineAt(text: string, pos: number): LineRange {
  const start = text.lastIndexOf("\n", Math.max(0, pos - 1)) + 1;
  const nl = text.indexOf("\n", pos);
  return { start: pos === 0 ? 0 : start, end: nl === -1 ? text.length : nl };
}

/** Ranges of all lines touched by a selection [from, to]. */
export function linesInSelection(text: string, from: number, to: number): LineRange[] {
  const ranges: LineRange[] = [];
  let range = lineAt(text, from);
  for (;;) {
    ranges.push(range);
    if (range.end >= to || range.end >= text.length) break;
    range = lineAt(text, range.end + 1);
  }
  return ranges;
}

/** Replaces a line range with new content. */
export function replaceRange(text: string, range: LineRange, content: string) {
  return text.slice(0, range.start) + content + text.slice(range.end);
}

/** For the preview: render converted lines as a quiet arrow (decisions as ◆) instead of a literal marker. */
export function previewMarkdown(notes: string) {
  return notes
    .replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[→\]\s*/gm, "$1→ ")
    .replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[!\]\s*/gm, "$1◆ ");
}

/**
 * Puts converted lines back the way they were (undo): each `marked` line is replaced by its
 * `original`, first match each, so lines the user edited since stay as they are.
 */
export function restoreLines(notes: string, pairs: { marked: string; original: string }[]) {
  const lines = notes.split("\n");
  let changed = false;
  for (const { marked, original } of pairs) {
    const i = lines.indexOf(marked);
    if (i < 0) continue;
    lines[i] = original;
    changed = true;
  }
  return changed ? lines.join("\n") : notes;
}
