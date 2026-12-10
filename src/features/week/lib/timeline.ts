/**
 * Pure layout for the Today timeline: blocks from start time + estimate, overlap lanes and the
 * visible hour range. Unit-tested in timeline.test.ts.
 */

/** Length used for a timed task without an estimate (drawn lighter in the UI). */
export const DEFAULT_BLOCK_MIN = 30;

/** "HH:MM" or "HH:MM:SS" → minutes since midnight (null if unparsable). */
export function timeToMinutes(time: string | null | undefined): number | null {
  if (!time) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Minutes since midnight → "HH:MM". */
export function minutesToTime(total: number) {
  const clamped = Math.max(0, Math.min(total, 24 * 60));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export type TimelineInput = { id: string; scheduledTime: string | null; estimateMin: number | null };

export type TimelineBlock = {
  id: string;
  start: number;
  end: number;
  /** True when the length is a guess (no estimate). */
  guessed: boolean;
  lane: number;
  /** Number of lanes in this block's overlap group. */
  lanes: number;
};

/** Timed tasks as blocks sorted by start, with side-by-side lanes for overlaps. */
export function layoutTimeline(tasks: TimelineInput[]): TimelineBlock[] {
  const blocks = tasks
    .map((t) => {
      const start = timeToMinutes(t.scheduledTime);
      if (start === null) return null;
      const length = t.estimateMin && t.estimateMin > 0 ? t.estimateMin : DEFAULT_BLOCK_MIN;
      return { id: t.id, start, end: Math.min(start + length, 24 * 60), guessed: !(t.estimateMin && t.estimateMin > 0), lane: 0, lanes: 1 };
    })
    .filter((b): b is TimelineBlock => b !== null)
    .sort((a, b) => a.start - b.start || b.end - a.end || a.id.localeCompare(b.id));

  // Walk overlap groups (clusters of transitively overlapping blocks) and assign the first free lane.
  let group: TimelineBlock[] = [];
  let groupEnd = -1;
  const laneEnds: number[] = [];
  const closeGroup = () => {
    const lanes = Math.max(1, ...group.map((b) => b.lane + 1));
    for (const b of group) b.lanes = lanes;
    group = [];
    laneEnds.length = 0;
  };
  for (const block of blocks) {
    if (block.start >= groupEnd) closeGroup();
    let lane = laneEnds.findIndex((end) => end <= block.start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = block.end;
    block.lane = lane;
    group.push(block);
    groupEnd = Math.max(groupEnd, block.end);
  }
  closeGroup();
  return blocks;
}

/**
 * Whole-hour range to draw: covers every block, padded so a lone task still gets some air,
 * at least `minHours` long and within the day.
 */
export function visibleRange(blocks: Pick<TimelineBlock, "start" | "end">[], minHours = 3) {
  if (blocks.length === 0) return null;
  const points = blocks.flatMap((b) => [b.start, b.end]);
  let from = Math.floor(Math.min(...points) / 60) * 60;
  let to = Math.ceil(Math.max(...points) / 60) * 60;
  if (to === from) to += 60;
  while (to - from < minHours * 60) {
    if (from > 0) from -= 60;
    if (to - from < minHours * 60 && to < 24 * 60) to += 60;
    if (from === 0 && to === 24 * 60) break;
  }
  return { from, to };
}
