/**
 * Search hits in task rows: which words to mark, the marked pieces of a title, and a short snippet
 * of the notes around the first hit (for tasks found by their notes). Pure; tested in highlight.test.ts.
 * Word rules mirror the server's `searchPatterns()` (features/search/lib/query.ts).
 */
import { SEARCH_MAX_LENGTH, SEARCH_MIN_LENGTH } from "@/features/search/lib/query";

const MAX_WORDS = 5;

/** The lowercased words a search query matches on, or none when it's too short to search. */
export function searchWords(query: string): string[] {
  const q = query.trim().slice(0, SEARCH_MAX_LENGTH);
  if (q.length < SEARCH_MIN_LENGTH) return [];
  return [...new Set(q.toLowerCase().split(/\s+/).filter(Boolean))].slice(0, MAX_WORDS);
}

export type Segment = { text: string; hit: boolean };

/** `text` split into plain and matching pieces (case-insensitive, overlapping hits merged). */
export function highlightSegments(text: string, words: string[]): Segment[] {
  if (!text || words.length === 0) return [{ text, hit: false }];
  const lower = text.toLowerCase();
  const marks = new Array<boolean>(text.length).fill(false);
  for (const word of words) {
    if (!word) continue;
    for (let i = lower.indexOf(word); i !== -1; i = lower.indexOf(word, i + 1)) {
      marks.fill(true, i, i + word.length);
    }
  }
  const out: Segment[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = out[out.length - 1];
    if (last && last.hit === marks[i]) last.text += text[i];
    else out.push({ text: text[i]!, hit: marks[i]! });
  }
  return out;
}

/** Notes as one line of plain text: Markdown list, heading and quote markers, bold/code marks dropped. */
export function plainNotes(notes: string): string {
  return notes
    .replace(/^\s*(?:[-*+] \[[ xX]\]|[-*+>]|#{1,6}|\d+[.)])\s+/gm, "")
    .replace(/\*{1,3}|`+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * About `radius` characters of the notes on each side of the first word that the title doesn't
 * already contain, on one line, with "…" where it was cut. Null when the notes add nothing.
 */
export function notesSnippet(title: string, notes: string, words: string[], radius = 40): string | null {
  if (!notes || words.length === 0) return null;
  const titleLower = title.toLowerCase();
  const flat = plainNotes(notes);
  const lower = flat.toLowerCase();
  let at = -1;
  let len = 0;
  for (const word of words) {
    if (titleLower.includes(word)) continue;
    const i = lower.indexOf(word);
    if (i !== -1 && (at === -1 || i < at)) {
      at = i;
      len = word.length;
    }
  }
  if (at === -1) return null;
  let start = Math.max(0, at - radius);
  let end = Math.min(flat.length, at + len + radius);
  // Don't cut words in half.
  if (start > 0) {
    const space = flat.indexOf(" ", start);
    if (space !== -1 && space < at) start = space + 1;
  }
  if (end < flat.length) {
    const space = flat.lastIndexOf(" ", end);
    if (space > at + len) end = space;
  }
  return `${start > 0 ? "…" : ""}${flat.slice(start, end)}${end < flat.length ? "…" : ""}`;
}
