/**
 * Turns the Web Speech API's result list into new finished phrases + the text still being heard.
 * Pure (tested). Browsers differ:
 * - Chrome sends each phrase once, as its own result, and `resultIndex` says where the new ones start.
 * - Safari on iOS re-sends earlier results (sometimes at new indexes) and, in long sessions, each new
 *   result can repeat everything said so far ("buy milk", "buy milk and eggs"). Reading every result,
 *   remembering which were used and, with `cumulative`, keeping only what's new avoids doubled text.
 */

export type SpeechResult = { isFinal: boolean; 0: { transcript: string } };

export type TranscriptState = {
  /** Indexes already used as finished phrases in this session. */
  used: Set<number>;
  /** The last finished result's full text (what a cumulative result starts with). */
  lastFinal: string;
};

export const newTranscript = (): TranscriptState => ({ used: new Set(), lastFinal: "" });

function newPart(text: string, before: string, cumulative: boolean) {
  if (!cumulative || !before) return text;
  return text.toLowerCase().startsWith(before.toLowerCase()) ? text.slice(before.length).trim() : text;
}

export function readResults(
  results: ArrayLike<SpeechResult>,
  state: TranscriptState,
  cumulative: boolean,
): { finals: string[]; interim: string } {
  const finals: string[] = [];
  const pending: string[] = [];
  for (let i = 0; i < results.length; i++) {
    const r = results[i]!;
    const text = r[0].transcript.trim();
    if (!text || state.used.has(i)) continue;
    if (r.isFinal) {
      state.used.add(i);
      const part = newPart(text, state.lastFinal, cumulative);
      if (part && !(finals.at(-1) === part)) finals.push(part);
      state.lastFinal = cumulative ? text : state.lastFinal;
    } else {
      pending.push(newPart(text, state.lastFinal, cumulative));
    }
  }
  return { finals, interim: pending.join(" ").trim() };
}

/** Safari on iPhone and iPad (iPadOS reports itself as a Mac with touch). */
export function isIOS() {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}
