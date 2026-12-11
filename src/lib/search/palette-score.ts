/**
 * Ranking for the command palette. cmdk's default fuzzy scorer lets "pay" match "Capture" or
 * "Start evening wrap-up" above "Payments platform"; this one prefers what people mean:
 * label prefix > word start > substring > every word found, and only allows loose
 * letter-by-letter matches for one- or two-letter queries.
 *
 * Matches cmdk's `filter` signature: the palette passes the command id as `value` and
 * `[label, ...keywords]` as `keywords`; without keywords, `value` is the label.
 */
export function paletteScore(value: string, search: string, keywords: string[] = []): number {
  const q = search.trim().toLowerCase();
  if (!q) return 1;
  const [first, ...rest] = keywords;
  const label = (first ?? value).toLowerCase();
  const all = `${label} ${rest.join(" ").toLowerCase()}`;

  if (label.startsWith(q)) return 1;
  if (wordStart(label, q)) return 0.9;
  if (wordStart(all, q)) return 0.75;
  if (label.includes(q)) return 0.6;
  if (all.includes(q)) return 0.5;
  const words = q.split(/\s+/);
  if (words.length > 1 && words.every((w) => wordStart(all, w))) return 0.45;
  if (q.length <= 2 && subsequence(label, q)) return 0.1;
  return 0;
}

function wordStart(text: string, q: string) {
  let i = text.indexOf(q);
  while (i !== -1) {
    if (i === 0 || /[\s\-_:·/(]/.test(text[i - 1]!)) return true;
    i = text.indexOf(q, i + 1);
  }
  return false;
}

function subsequence(text: string, q: string) {
  let j = 0;
  for (const ch of text) if (ch === q[j] && ++j === q.length) return true;
  return false;
}
