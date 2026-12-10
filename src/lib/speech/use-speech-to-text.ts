"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * Thin wrapper around the browser's Web Speech API (Chrome, Edge, Safari).
 * Note: Chrome and Edge send the audio to their speech service for recognition.
 */

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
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
const LANG_KEY = "taskify:voice-lang";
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

export type SpeechError = "not-allowed" | "no-speech" | "network" | "other";

export function useSpeechToText({
  onFinal,
  onEnd,
  continuous = false,
}: {
  /** Called with each finished phrase. */
  onFinal: (text: string) => void;
  /** Called when listening stops (silence, stop() or an error). */
  onEnd?: () => void;
  /** Keep listening across pauses until stopped. */
  continuous?: boolean;
}) {
  const lang = useVoiceLang();
  const supported = useSpeechSupported();
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<SpeechError | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const onFinalRef = useRef(onFinal);
  const onEndRef = useRef(onEnd);
  useEffect(() => {
    onFinalRef.current = onFinal;
    onEndRef.current = onEnd;
  });

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor || recRef.current) return;
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = continuous;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let pending = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r[0].transcript;
        if (r.isFinal) {
          const clean = text.trim();
          if (clean) onFinalRef.current(clean);
        } else {
          pending += text;
        }
      }
      setInterim(pending.trim());
    };
    rec.onerror = (e) => {
      if (e.error === "aborted") return;
      setError(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "not-allowed"
          : e.error === "no-speech"
            ? "no-speech"
            : e.error === "network"
              ? "network"
              : "other",
      );
    };
    rec.onend = () => {
      recRef.current = null;
      setListening(false);
      setInterim("");
      onEndRef.current?.();
    };
    recRef.current = rec;
    setError(null);
    setListening(true);
    try {
      rec.start();
    } catch {
      recRef.current = null;
      setListening(false);
      setError("other");
    }
  }, [lang, continuous]);

  const toggle = useCallback(() => (recRef.current ? stop() : start()), [start, stop]);

  // Never keep the mic open after the component goes away.
  useEffect(() => () => recRef.current?.abort(), []);

  return { supported, listening, interim, error, start, stop, toggle, lang };
}
