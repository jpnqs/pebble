/**
 * Turns a spoken phrase into quick-add syntax, so natural speech still gets parsed:
 *   "review spec hashtag platform high priority" → "review spec #platform !high"
 * Dates and times ("tomorrow at 2 pm") are left to the normal parser.
 */
export function spokenToQuickAdd(phrase: string): string {
  let s = ` ${phrase.trim()} `;

  // Projects and people: "hashtag platform", "hash platform", "at anna" / "with @anna" stays as is.
  s = s.replace(/\s(?:hashtag|hash tag|hash)\s+(\S+)/gi, " #$1");
  s = s.replace(/\s(waiting (?:on|for))\s+(?!@)(\S+)/gi, " $1 @$2");

  // Priorities.
  s = s.replace(/\s(?:priority (high|medium|low)|(high|medium|low) priority)(?=[\s.,!?])/gi, (_m, a, b) => ` !${(a ?? b).toLowerCase()}`);
  s = s.replace(/\s(?:urgent|important)(?=[\s.,!?]*$)/gi, " !high");

  // Estimates: "takes 30 minutes", "estimate 1 hour".
  s = s.replace(/\s(?:takes|estimate|about)\s+(\d+)\s*(?:minutes?|mins?)(?=[\s.,!?])/gi, " ~$1m");
  s = s.replace(/\s(?:takes|estimate|about)\s+(\d+)\s*(?:hours?|hrs?)(?=[\s.,!?])/gi, " ~$1h");

  // Speech engines like to end with a full stop.
  return s.trim().replace(/[.。]+$/, "").replace(/\s+/g, " ");
}
