"use client";

import { Timer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { BreathCircle } from "@/features/mindful/breath-circle";
import { mindful } from "@/features/mindful/store";
import {
  BREATH_MINUTES,
  BREATH_PATTERN_IDS,
  BREATH_PATTERNS,
  DEFAULT_BREATH,
  parseBreathPrefs,
  sessionMs,
  type BreathPrefs,
} from "@/features/mindful/lib/breath";
import { cn } from "@/lib/utils";
import { useRunner, useStepCommit, useStepKeys } from "../context";
import { digitIndex, KeyCap, OptionButton, StepHeading } from "../ui";

/** The last rhythm and length, per device. */
const PREFS_KEY = "pebble:breath";

function readPrefs(): BreathPrefs {
  try {
    return parseBreathPrefs(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null"));
  } catch {
    return DEFAULT_BREATH;
  }
}

function writePrefs(prefs: BreathPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Private mode: the choice just isn't remembered.
  }
}

/** This run's choice (kept in the run's step data, so a paused breath resumes with it). */
function useBreathPrefs() {
  const { stepData, setStepData } = useRunner();
  const prefs = parseBreathPrefs(stepData);
  const set = (patch: Partial<BreathPrefs>) => setStepData({ ...prefs, ...patch });
  return { prefs, chosen: "pattern" in stepData, set };
}

/** Pick a rhythm (1–3) and a length (M cycles). Remembered on this device. */
export function BreathSetupStep() {
  const t = useTranslations("routines.steps.breathSetup");
  const tb = useTranslations("mindful.breath");
  const { prefs, chosen, set } = useBreathPrefs();

  // Start from the last choice on this device (localStorage is only readable after mount).
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || chosen) return;
    seeded.current = true;
    set(readPrefs());
  });

  useStepCommit(() => writePrefs(prefs));

  const cycleMinutes = () => {
    const i = BREATH_MINUTES.indexOf(prefs.minutes);
    set({ minutes: BREATH_MINUTES[(i + 1) % BREATH_MINUTES.length]! });
  };

  useStepKeys((e, typing) => {
    if (typing) return false;
    const i = digitIndex(e);
    if (i >= 0 && BREATH_PATTERN_IDS[i]) {
      set({ pattern: BREATH_PATTERN_IDS[i] });
      return true;
    }
    if (e.key.toLowerCase() === "m" && !e.shiftKey) {
      cycleMinutes();
      return true;
    }
    return false;
  });

  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={t("body")} />
      <div className="grid gap-2">
        {BREATH_PATTERN_IDS.map((id, i) => (
          <OptionButton key={id} keyHint={String(i + 1)} active={prefs.pattern === id} onClick={() => set({ pattern: id })}>
            <span className="block">{tb(`patterns.${id}`)}</span>
            <span className="block text-xs font-normal text-muted-foreground">{tb(`patternHints.${id}`)}</span>
          </OptionButton>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Timer className="size-4" /> {tb("length")}
        </span>
        <div role="radiogroup" aria-label={tb("length")} className="flex gap-1">
          {BREATH_MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={prefs.minutes === m}
              onClick={() => set({ minutes: m })}
              className={cn(
                "h-10 rounded-xl px-3.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40 md:h-8",
                prefs.minutes === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {tb("minutes", { count: m })}
            </button>
          ))}
        </div>
        <KeyCap>M</KeyCap>
      </div>
    </div>
  );
}

const clockText = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The breath itself: follow the circle; moves on by itself after the last whole cycle. */
export function BreathingStep() {
  const t = useTranslations("routines.steps.breathing");
  const { next } = useRunner();
  const { prefs } = useBreathPrefs();
  const pattern = BREATH_PATTERNS[prefs.pattern];
  const total = sessionMs(pattern, prefs.minutes);
  const [left, setLeft] = useState(total);

  // However the breath was started, it counts: the breathe reminder starts over.
  useEffect(() => mindful.acknowledge("breathe"), []);

  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(() => {
      const remaining = total - (performance.now() - start);
      setLeft(remaining);
      if (remaining <= 0) {
        clearInterval(timer);
        next();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [total, next]);

  return (
    <div className="flex flex-col items-center gap-10 pt-4">
      <BreathCircle pattern={pattern} className="relative grid size-56 place-items-center" />
      <div className="space-y-2 text-center">
        <p className="text-base text-muted-foreground md:text-lg">{t("body")}</p>
        <p className="text-sm text-muted-foreground tabular-nums" aria-label={t("left", { time: clockText(left) })}>
          {clockText(left)}
        </p>
      </div>
    </div>
  );
}
