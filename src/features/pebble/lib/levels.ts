/** Pebble's levels: each one needs a little more XP than the last. Pure (tested). */

export const MAX_LEVEL = 20;

/** XP needed to go from `level` to the next one. */
export const stepFor = (level: number) => 100 + 25 * (level - 1);

/** Total XP at which `level` starts. */
export function xpAt(level: number) {
  let xp = 0;
  for (let l = 1; l < level; l++) xp += stepFor(l);
  return xp;
}

export type LevelInfo = { level: number; into: number; need: number; max: boolean };

export function levelOf(xp: number): LevelInfo {
  let level = 1;
  let start = 0;
  while (level < MAX_LEVEL && xp >= start + stepFor(level)) {
    start += stepFor(level);
    level++;
  }
  const max = level === MAX_LEVEL;
  return { level, into: xp - start, need: max ? 0 : stepFor(level), max };
}
