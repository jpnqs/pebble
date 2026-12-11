"use client";

import { useReducedMotion } from "motion/react";
import { useTheme } from "next-themes";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useFocusMode } from "@/components/shell/focus-mode";
import { cn } from "@/lib/utils";
import { moodOf, WORKING_FOR_MS, type Mood } from "./mood";
import { useBuddyHidden, useBuddySignals } from "./store";

// three.js only loads once the buddy is about to show (and never on the server).
const BuddyScene = dynamic(() => import("./buddy-scene"), { ssr: false, loading: () => null });

const TICK_MS = 5_000;

/** Keeps track of the last key press / click / tap, re-checking the mood every few seconds. */
function useIdle() {
  const last = useRef(0);
  const [state, setState] = useState({ idleMs: 0, hour: 12 });
  useEffect(() => {
    last.current = Date.now();
    const onActive = () => {
      const was = Date.now() - last.current;
      last.current = Date.now();
      // Wake up right away; otherwise the next tick is soon enough.
      if (was >= WORKING_FOR_MS) setState({ idleMs: 0, hour: new Date().getHours() });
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
function useIdleMount() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(() => setReady(true), { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(() => setReady(true), 1200);
    return () => clearTimeout(id);
  }, []);
  return ready;
}

/**
 * The app's little buddy: a 3D blob in the corner that mirrors what you're doing (thinking while
 * Claude works, talking while the mic listens, working while you type, resting, sleeping), cheers
 * when you finish things and squishes when petted. Hidden per device from the palette.
 */
export function Buddy({ placement = "shell" }: { placement?: "shell" | "corner" }) {
  const t = useTranslations("buddy");
  const hidden = useBuddyHidden();
  const ready = useIdleMount();
  const focus = useFocusMode();
  const signals = useBuddySignals();
  const { idleMs, hour } = useIdle();
  const reduced = useReducedMotion() ?? false;
  const { resolvedTheme } = useTheme();
  const [pets, setPets] = useState(0);

  const mood: Mood = moodOf({ thinking: signals.thinking, listening: signals.listening, focus, idleMs, hour });

  if (hidden || !ready) return null;

  return (
    <button
      type="button"
      onClick={() => setPets((n) => n + 1)}
      aria-label={t("label", { mood: t(`moods.${mood}`) })}
      title={t(`moods.${mood}`)}
      className={cn(
        "group fixed z-20 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
        placement === "shell"
          ? [
              // Phones: small, above the tab bar on the left (quick add sits on the right).
              "bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-0.5 size-16 focus-mode:bottom-3",
              // Desktop: in the sidebar corner, above the account menu; floats in the corner in focus mode.
              "md:bottom-16 md:left-[3.75rem] md:size-32 md:focus-mode:bottom-5 md:focus-mode:left-5",
            ]
          : // Routines: top right, out of the way of the step controls.
            "top-2 right-2 size-[4.5rem] md:top-4 md:right-4 md:size-24",
      )}
    >
      <BuddyScene
        mood={mood}
        focus={focus}
        celebration={signals.celebration}
        pets={pets}
        dark={resolvedTheme === "dark"}
        reduced={reduced}
      />
      {mood === "sleeping" && (
        <span aria-hidden className="pointer-events-none absolute top-1 right-1 text-xs font-semibold text-muted-foreground md:top-3 md:right-3 md:text-sm">
          <span className="buddy-z inline-block">z</span>
          <span className="buddy-z inline-block [animation-delay:0.8s]">z</span>
          <span className="buddy-z inline-block text-[0.7em] [animation-delay:1.6s]">z</span>
        </span>
      )}
    </button>
  );
}
