"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isIOS, newTranscript, readResults, type SpeechResult } from "./transcript";

/**
 * Thin wrapper around the browser's Web Speech API (Chrome, Edge, Safari).
 * Note: Chrome and Edge send the audio to their speech service for recognition.
 */

type RecognitionEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Hydration-safe check (false on the server). */
export function useSpeechSupported() {
  return useSyncExternalStore(
    () => () => {},
    () => getCtor() !== null,
    () => false,
  );
}

// ── Voice language preference (per device) ─────────────────────────────────

export const VOICE_LANGS = ["en-US", "de-DE"] as const;
export type VoiceLang = (typeof VOICE_LANGS)[number];
const LANG_KEY = "pebble:voice-lang";
const langListeners = new Set<() => void>();

function readLang(): VoiceLang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v && (VOICE_LANGS as readonly string[]).includes(v)) return v as VoiceLang;
  } catch {}
  return "en-US";
}

export function setVoiceLang(lang: VoiceLang) {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {}
  for (const l of langListeners) l();
}

export function useVoiceLang() {
  return useSyncExternalStore(
    (l) => {
      langListeners.add(l);
      return () => langListeners.delete(l);
    },
    readLang,
    () => "en-US" as VoiceLang,
  );
}

// ── Hook ────────────────────────────────────────────────────────────────────

export type SpeechError = "not-allowed" | "unavailable" | "no-speech" | "network" | "other";

export function useSpeechToText({
  onFinal,
  onEnd,
  continuous = false,
  silenceMs,
}: {
  /** Called with each finished phrase. */
  onFinal: (text: string) => void;
  /** Called when listening stops (silence, stop() or an error). */
  onEnd?: () => void;
  /** Keep listening across pauses until stopped (restarting if the browser ends the session early). */
  continuous?: boolean;
  /** With `continuous`: stop on its own after this much silence. */
  silenceMs?: number;
}) {
  const lang = useVoiceLang();
  const supported = useSpeechSupported();
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<SpeechError | null>(null);
  const recRef = useRef<Recognition | null>(null);
  // Whether the current session was meant to end (stop(), silence, an error), vs. the browser
  // cutting a continuous session short, which we quietly restart.
  const endingRef = useRef(false);
  const silenceRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const restartsRef = useRef<number[]>([]);
  const restartRef = useRef<() => void>(() => {});
  // What this session has turned into text so far, and what it's still hearing (see transcript.ts).
  const transcriptRef = useRef(newTranscript());
  const heardRef = useRef("");
  const abortedRef = useRef(false);
  const onFinalRef = useRef(onFinal);
  const onEndRef = useRef(onEnd);
  useEffect(() => {
    onFinalRef.current = onFinal;
    onEndRef.current = onEnd;
  });

  const stop = useCallback(() => {
    endingRef.current = true;
    clearTimeout(silenceRef.current);
    recRef.current?.stop();
  }, []);

  const armSilence = useCallback(() => {
    if (!continuous || !silenceMs) return;
    clearTimeout(silenceRef.current);
    silenceRef.current = setTimeout(stop, silenceMs);
  }, [continuous, silenceMs, stop]);

  const begin = useCallback(
    (fresh: boolean) => {
      const Ctor = getCtor();
      if (!Ctor || recRef.current) return;
      if (fresh) {
        endingRef.current = false;
        restartsRef.current = [];
      }
      const ios = isIOS();
      const rec = new Ctor();
      rec.lang = lang;
      // Safari on iOS repeats and garbles results in continuous mode; short sessions that we restart
      // ourselves (see onend) behave.
      rec.continuous = continuous && !ios;
      rec.interimResults = true;
      transcriptRef.current = newTranscript();
      heardRef.current = "";
      abortedRef.current = false;
      rec.onresult = (e) => {
        armSilence();
        const { finals, interim } = readResults(e.results, transcriptRef.current, ios);
        for (const text of finals) onFinalRef.current(text);
        heardRef.current = interim;
        setInterim(interim);
      };
      rec.onerror = (e) => {
        if (e.error === "aborted") return;
        endingRef.current = true;
        setError(
          e.error === "not-allowed"
            ? "not-allowed"
            : e.error === "service-not-allowed"
              ? "unavailable"
              : e.error === "no-speech"
              ? "no-speech"
              : e.error === "network"
                ? "network"
                : "other",
        );
      };
      rec.onend = () => {
        recRef.current = null;
        // Safari sometimes ends without marking the last phrase finished: keep what it heard.
        const heard = heardRef.current;
        heardRef.current = "";
        if (heard && !abortedRef.current) onFinalRef.current(heard);
        setInterim("");
        if (continuous && !endingRef.current) {
          // The browser ended early (some do after each phrase or a minute): carry on listening,
          // unless that keeps happening, which means something is wrong.
          const now = Date.now();
          restartsRef.current = [...restartsRef.current.filter((t) => now - t < 10_000), now];
          if (restartsRef.current.length <= 5) {
            restartRef.current();
            return;
          }
        }
        clearTimeout(silenceRef.current);
        setListening(false);
        onEndRef.current?.();
      };
      recRef.current = rec;
      if (fresh) setError(null);
      setListening(true);
      try {
        rec.start();
        armSilence();
      } catch {
        recRef.current = null;
        setListening(false);
        setError("other");
      }
    },
    [lang, continuous, armSilence],
  );

  useEffect(() => {
    restartRef.current = () => begin(false);
  });
  const start = useCallback(() => begin(true), [begin]);
  const toggle = useCallback(() => (recRef.current ? stop() : start()), [start, stop]);

  // Never keep the mic open after the component goes away.
  useEffect(
    () => () => {
      endingRef.current = true;
      abortedRef.current = true;
      clearTimeout(silenceRef.current);
      recRef.current?.abort();
    },
    [],
  );

  return { supported, listening, interim, error, start, stop, toggle, lang };
}
