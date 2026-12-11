/**
 * Turns what's typed in the palette into ILIKE patterns: one per word, so "gateway memo" finds
 * "Gateway decision memo". Pure (tested in query.test.ts).
 */

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 100;
const MAX_WORDS = 5;

/** Escapes LIKE wildcards so "100%" or "a_b" match literally (Postgres' default escape is `\`). */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** `%word%` patterns for every word of the query, or none when it's too short to search. */
export function searchPatterns(query: string): string[] {
  const q = query.trim().slice(0, SEARCH_MAX_LENGTH);
  if (q.length < SEARCH_MIN_LENGTH) return [];
  const words = [...new Set(q.toLowerCase().split(/\s+/).filter(Boolean))].slice(0, MAX_WORDS);
  return words.map((w) => `%${escapeLike(w)}%`);
}
