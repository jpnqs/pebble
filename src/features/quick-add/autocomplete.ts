/** Pure helpers for `#project` / `@person` autocomplete in the quick-add input. */

export type Trigger = {
  kind: "project" | "person";
  /** "#", "@", "!@" (private person) or "@waiting:" */
  prefix: string;
  /** Offset of the sigil and end of the word being typed (replacement range). */
  start: number;
  end: number;
  query: string;
};

/** The `#…` / `@…` word the caret is in, if any. */
export function findTrigger(text: string, caret: number): Trigger | null {
  const before = text.slice(0, caret);
  const m = before.match(/(?:^|[\s(])(#|!?@)(wait(?:ing)?:)?("[^"]*|[\p{L}\p{N}_.'-]*)$/u);
  if (!m) return null;
  const sigil = m[1]!;
  const waiting = m[2] ?? "";
  const word = m[3]!;
  const start = caret - word.length - waiting.length - sigil.length;
  const after = text.slice(caret).match(/^[^\s]*/)?.[0] ?? "";
  return {
    kind: sigil === "#" ? "project" : "person",
    prefix: sigil + waiting,
    start,
    end: caret + after.length,
    query: word.replace(/^"/, ""),
  };
}

const norm = (s: string) => s.toLowerCase().replace(/[-_]+/g, " ").trim();

/** Prefix matches first, then substring matches. */
export function filterOptions<T extends { name: string }>(options: T[], query: string, limit = 6): T[] {
  const q = norm(query);
  if (!q) return options.slice(0, limit);
  const starts = options.filter((o) => norm(o.name).startsWith(q));
  const contains = options.filter((o) => !starts.includes(o) && norm(o.name).includes(q));
  return [...starts, ...contains].slice(0, limit);
}

/** Write a name so the parser reads it back unchanged: `anna`, `Q1-Launch`, `"Jean-Luc"`. */
export function formatName(name: string) {
  const n = name.trim();
  if (/^(?:[\p{L}\p{N}][\p{L}\p{N}.']*[\p{L}\p{N}]|[\p{L}\p{N}])$/u.test(n)) return n;
  if (/^[\p{L}\p{N}.' ]+$/u.test(n) && !/^[ .']|[ .']$/.test(n)) return n.replace(/ +/g, "-");
  return n.includes('"') ? n.replace(/\s+/g, "-") : `"${n}"`;
}

/**
 * `project-phase` written so the parser reads it back (`Website-Design`); names that need quotes are
 * quoted as a whole (`"Q1 Launch: Beta-Build"`), which resolves the same way.
 */
export function formatPhaseToken(project: string, phase: string) {
  const a = formatName(project);
  const b = formatName(phase);
  if (!a.startsWith('"') && !b.startsWith('"')) return `${a}-${b}`;
  return `"${`${project.trim()}-${phase.trim()}`.replace(/"/g, "")}"`;
}

/** Replace the trigger word with the chosen name (or a ready-made `token`); returns the new text and caret. */
export function applySuggestion(text: string, trigger: Trigger, name: string, token?: string) {
  const word = `${trigger.prefix}${token ?? formatName(name)}`;
  const rest = text.slice(trigger.end);
  const spacer = rest.startsWith(" ") ? "" : " ";
  const next = text.slice(0, trigger.start) + word + spacer + rest;
  return { text: next, caret: trigger.start + word.length + 1 };
}
