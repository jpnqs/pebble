"use client";

import { useTheme } from "next-themes";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusMode } from "@/components/shell/focus-mode";
import { cn } from "@/lib/utils";
import { LATE_SLEEP_AFTER_MS, moodOf, WORKING_FOR_MS, type Mood } from "./mood";
import { getBuddySignals, subscribeBuddySignals, useBuddyHidden, useBuddySignals } from "./store";

// three.js only loads once the buddy is about to show (and never on the server).
const BuddyScene = dynamic(() => import("./buddy-scene"), { ssr: false, loading: () => null });

const TICK_MS = 5_000;

/** Keeps track of the last key press / click / tap, re-checking the mood every few seconds. */
function useIdle(onReturn: (awayMs: number) => void) {
  const onReturnRef = useRef(onReturn);
  useEffect(() => {
    onReturnRef.current = onReturn;
  });
  const last = useRef(0);
  const [state, setState] = useState({ idleMs: 0, hour: 12 });
  useEffect(() => {
    last.current = Date.now();
    const onActive = () => {
      const was = Date.now() - last.current;
      last.current = Date.now();
      // Wake up right away; otherwise the next tick is soon enough.
      if (was >= WORKING_FOR_MS) setState({ idleMs: 0, hour: new Date().getHours() });
      if (was >= LATE_SLEEP_AFTER_MS) onReturnRef.current(was);
    };
    const tick = () => setState({ idleMs: Date.now() - last.current, hour: new Date().getHours() });
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, TICK_MS);
    window.addEventListener("keydown", onActive, { passive: true });
    window.addEventListener("pointerdown", onActive, { passive: true });
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener("keydown", onActive);
      window.removeEventListener("pointerdown", onActive);
    };
  }, []);
  return state;
}

/** Waits until the browser is idle, so the buddy never slows down the first paint. */
function useIdleMount(onReady: () => void) {
  const [ready, setReady] = useState(false);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  });
  useEffect(() => {
    const go = () => {
      setReady(true);
      onReadyRef.current();
    };
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(go, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(go, 1200);
    return () => clearTimeout(id);
  }, []);
  return ready;
}

const SAY_MS = 2600;
const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)]!;

/** A short speech bubble; the latest line wins. */
function useSpeech() {
  const [line, setLine] = useState<{ text: string; n: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = useCallback((text: string) => {
    setLine((prev) => ({ text, n: (prev?.n ?? 0) + 1 }));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setLine(null), SAY_MS);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [line, say] as const;
}

const GREETED = "taskify:buddy-greeted";

/**
 * The app's little buddy: a 3D blob in the corner that mirrors what you're doing (thinking while
 * Claude works, talking while the mic listens, working while you type, resting, sleeping), cheers
 * when you finish things and squishes when petted. Hidden per device from the palette.
 */
export function Buddy({ placement = "shell" }: { placement?: "shell" | "corner" }) {
  const t = useTranslations("buddy");
  const hidden = useBuddyHidden();
  const [line, say] = useSpeech();
  const ready = useIdleMount(() => {
    // Say hello once per session, by time of day.
    try {
      if (sessionStorage.getItem(GREETED)) return;
      sessionStorage.setItem(GREETED, "1");
    } catch {
      return;
    }
    const h = new Date().getHours();
    say(t(h < 12 ? "say.morning" : h < 18 ? "say.afternoon" : "say.evening"));
  });
  const focus = useFocusMode();
  const signals = useBuddySignals();
  const moodRef = useRef<Mood>("working");
  const { idleMs, hour } = useIdle(() => {
    if (moodRef.current === "sleeping") say(t("say.welcomeBack"));
  });
  const reduced = useReducedMotion() ?? false;
  const { resolvedTheme } = useTheme();
  const [pets, setPets] = useState(0);
  const [hover, setHover] = useState(false);

  const mood: Mood = moodOf({ thinking: signals.thinking, listening: signals.listening, focus, idleMs, hour });
  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  // Cheer out loud: always for milestones, now and then for single tasks.
  useEffect(() => {
    let seen = getBuddySignals().celebration.n;
    return subscribeBuddySignals(() => {
      const { celebration } = getBuddySignals();
      if (celebration.n === seen) return;
      seen = celebration.n;
      if (celebration.big) say(pick([t("say.big1"), t("say.big2"), t("say.big3")]));
      else if (Math.random() < 0.4) say(pick([t("say.cheer1"), t("say.cheer2"), t("say.cheer3")]));
    });
  }, [say, t]);

  function petIt() {
    setPets((n) => n + 1);
    navigator.vibrate?.(12);
    if (Math.random() < 0.5) say(pick([t("say.pet1"), t("say.pet2"), t("say.pet3")]));
  }

  if (hidden || !ready) return null;

  return (
    <div
      className={cn(
        "fixed",
        placement === "shell"
          ? [
              // Phones: in the middle of the top bar, so it never covers the list; in focus mode (no top
              // bar) it sits in the bottom corner.
              "top-0.5 left-1/2 z-40 size-[3.25rem] -translate-x-1/2",
              "focus-mode:top-auto focus-mode:bottom-3 focus-mode:left-2 focus-mode:size-16 focus-mode:translate-x-0",
              // Desktop: in the sidebar corner, above the account menu; floats in the corner in focus mode.
              "md:top-auto md:bottom-16 md:left-[3.75rem] md:z-20 md:size-32 md:translate-x-0",
              "md:focus-mode:bottom-5 md:focus-mode:left-5 md:focus-mode:size-32",
            ]
          : // Routines: top right, out of the way of the step controls.
            "top-2 right-2 z-20 size-[4.5rem] md:top-4 md:right-4 md:size-24",
      )}
    >
      <AnimatePresence>
        {line && (
          <motion.span
            key={line.n}
            role="status"
            initial={{ opacity: 0, scale: 0.6, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: -4 }}
            transition={reduced ? { duration: 0.15 } : { type: "spring", stiffness: 420, damping: 22 }}
            className={cn(
              "pointer-events-none absolute z-10 rounded-2xl border border-border/70 bg-popover px-2.5 py-1 text-xs font-medium whitespace-nowrap text-popover-foreground shadow-md",
              placement === "shell"
                ? [
                    // Phones: below it (it lives in the top bar); above it in focus mode and on desktop.
                    "top-[105%] left-1/2 origin-top -translate-x-1/2",
                    "focus-mode:top-auto focus-mode:bottom-[80%] focus-mode:left-[70%] focus-mode:origin-bottom-left focus-mode:translate-x-0",
                    "md:top-auto md:bottom-[88%] md:left-1/2 md:origin-bottom md:-translate-x-1/2",
                    "md:focus-mode:bottom-[88%] md:focus-mode:left-1/2 md:focus-mode:-translate-x-1/2",
                  ]
                : "top-[70%] right-[85%] origin-top-right",
            )}
          >
            {line.text}
          </motion.span>
        )}
      </AnimatePresence>
      <button
        type="button"
        onClick={petIt}
        onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
        onPointerLeave={() => setHover(false)}
        aria-label={t("label", { mood: t(`moods.${mood}`) })}
        title={t(`moods.${mood}`)}
        className="group size-full rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
      >
        <BuddyScene
          mood={mood}
          focus={focus}
          celebration={signals.celebration}
          pets={pets}
          dark={resolvedTheme === "dark"}
          reduced={reduced}
          hover={hover}
        />
        {mood === "sleeping" && (
          <span aria-hidden className="pointer-events-none absolute top-1 right-1 text-xs font-semibold text-muted-foreground md:top-3 md:right-3 md:text-sm">
            <span className="buddy-z inline-block">z</span>
            <span className="buddy-z inline-block [animation-delay:0.8s]">z</span>
            <span className="buddy-z inline-block text-[0.7em] [animation-delay:1.6s]">z</span>
          </span>
        )}
      </button>
    </div>
  );
}
