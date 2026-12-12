/**
 * Shake detection from `devicemotion` samples. Pure (tested): a shake is several hard jolts (big
 * changes in acceleration between samples) within about a second. Walking, tapping or putting the
 * phone down make one or two, so they don't count. After a shake it rests a moment, so one long
 * shake is one reaction.
 */

export type MotionSample = { x: number; y: number; z: number; t: number };

export const SHAKE = {
  /** Change in acceleration (m/s², summed over the axes) that counts as a jolt. */
  jolt: 22,
  /** Jolts needed… */
  jolts: 4,
  /** …within this long (ms). */
  windowMs: 1100,
  /** Jolts closer than this are one jolt (ms). */
  gapMs: 70,
  /** Quiet time after a shake (ms). */
  restMs: 3000,
};

export function createShakeDetector(options = SHAKE) {
  let prev: MotionSample | null = null;
  let jolts: number[] = [];
  let restUntil = 0;
  return (sample: MotionSample): boolean => {
    const before = prev;
    prev = sample;
    if (!before || sample.t < restUntil) return false;
    const change = Math.abs(sample.x - before.x) + Math.abs(sample.y - before.y) + Math.abs(sample.z - before.z);
    if (change < options.jolt) return false;
    if (jolts.length > 0 && sample.t - jolts.at(-1)! < options.gapMs) return false;
    jolts = [...jolts.filter((at) => sample.t - at < options.windowMs), sample.t];
    if (jolts.length < options.jolts) return false;
    jolts = [];
    restUntil = sample.t + options.restMs;
    return true;
  };
}
