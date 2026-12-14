"use client";

import { useTheme } from "next-themes";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useFocusMode } from "@/components/shell/focus-mode";
import { cn } from "@/lib/utils";
import { LATE_SLEEP_AFTER_MS, moodOf, WORKING_FOR_MS, type Mood } from "./mood";
import { BuddyHelp } from "./buddy-help";
import { useOutfit, usePebbleModeOpen } from "@/features/pebble/store";
import { useFocusScreen } from "@/features/focus/store";
import { renewMotionPermission, useShake } from "./motion";
import { spotFromDrop, spotPosition, type BuddySpot, type Insets } from "./spot";
import {
  BUDDY_SCALE,
  getBuddySignals,
  setBuddySpot,
  subscribeBuddySignals,
  useBuddyHidden,
  useBuddySignals,
  useBuddySize,
  useBuddySpot,
} from "./store";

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

/** Window size, kept current (the dragged-to spot is relative to it). */
function useViewport() {
  const subscribe = useCallback((l: () => void) => {
    window.addEventListener("resize", l);
    return () => window.removeEventListener("resize", l);
  }, []);
  const key = useSyncExternalStore(subscribe, () => `${window.innerWidth}x${window.innerHeight}`, () => "0x0");
  const [width, height] = key.split("x").map(Number) as [number, number];
  return { width, height };
}

/** Size of a dragged buddy, and the bars it must stay clear of. `scale` is the phone size setting. */
function dragLayout(viewportWidth: number, focus: boolean, scale = 1): { size: number; insets: Insets } {
  const desktop = viewportWidth >= 768;
  if (desktop) return { size: 128, insets: { top: 8, bottom: 8 } };
  // Phones: keep clear of the top bar and the tab bar (both hidden in focus mode).
  return { size: Math.round(64 * scale), insets: focus ? { top: 8, bottom: 8 } : { top: 56, bottom: 76 } };
}

/** Where a bigger Pebble sits on a phone until it's dragged: it no longer fits in the top bar. */
const BIG_PHONE_SPOT: BuddySpot = { side: "right", at: 0.62 };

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

const GREETED = "pebble:buddy-greeted";

/**
 * The app's little buddy: a 3D blob in the corner that mirrors what you're doing (thinking while
 * Claude works, talking while the mic listens, working while you type, resting, sleeping), cheers
 * when you finish things and squishes when petted. Hidden per device from the palette.
 */
export function Buddy({ placement = "shell" }: { placement?: "shell" | "corner" }) {
  const t = useTranslations("buddy");
  const hidden = useBuddyHidden();
  const playing = usePebbleModeOpen();
  // The focus screen shows its own big Pebble.
  const focusing = useFocusScreen().open;
  const outfit = useOutfit();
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

  // Dragging: it stays where it's dropped and glides the short way to the nearest edge (left,
  // right, top or bottom), remembered per device. Once dragged, x/y alone position it (anchored
  // at 0,0), so a drop never changes the anchor and never jumps.
  const draggable = placement === "shell";
  const savedSpot = useBuddySpot();
  const viewport = useViewport();
  const phoneSize = useBuddySize();
  const big = draggable && viewport.width < 768 && phoneSize !== "normal";
  const spot = savedSpot ?? (big ? BIG_PHONE_SPOT : null);
  const { size, insets } = dragLayout(viewport.width, focus, BUDDY_SCALE[phoneSize]);
  const placed = draggable && spot ? spotPosition(spot, viewport, size, insets) : null;
  const wrapper = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const [dragging, setDragging] = useState(false);
  // Right-click (or the context-menu key, or a long press) opens the help bubble.
  const [helpOpen, setHelpOpen] = useState(false);
  const helpSide = !spot
    ? viewport.width >= 768
      ? "right"
      : "bottom"
    : ({ left: "right", right: "left", top: "bottom", bottom: "top" } as const)[spot.side];
  const justDragged = useRef(false);
  /** How the current press started, and whether help was open then (a tap outside closes it first). */
  const press = useRef<{ touch: boolean; helpWasOpen: boolean }>({ touch: false, helpWasOpen: false });
  /** Where it was let go (top-left, px), when the drop moved it from its corner. */
  const droppedAt = useRef<{ left: number; top: number } | null>(null);
  const shown = useRef(false);

  // Follow the spot: jump there on first show, glide on drops, palette moves and resizes.
  useLayoutEffect(() => {
    if (!placed) {
      shown.current = false;
      return;
    }
    // jump(), not set(): set() would count the switch as speed, and the spring would overshoot.
    if (droppedAt.current) {
      x.jump(droppedAt.current.left);
      y.jump(droppedAt.current.top);
      droppedAt.current = null;
    } else if (!shown.current) {
      x.jump(placed.left);
      y.jump(placed.top);
      shown.current = true;
      return;
    } else {
      // Settle from a standstill, whatever speed the drag ended with.
      x.jump(x.get());
      y.jump(y.get());
    }
    shown.current = true;
    const spring = reduced ? { duration: 0 } : { type: "spring" as const, stiffness: 380, damping: 32 };
    const ax = animate(x, placed.left, spring);
    const ay = animate(y, placed.top, spring);
    return () => {
      ax.stop();
      ay.stop();
    };
  }, [placed?.left, placed?.top, reduced, x, y]); // eslint-disable-line react-hooks/exhaustive-deps

  function onDragEnd() {
    const el = wrapper.current;
    setDragging(false);
    // The click that ends a drag isn't a pet; forget it if no click follows.
    setTimeout(() => (justDragged.current = false), 80);
    if (!el) return;
    const box = el.getBoundingClientRect();
    const next = spotFromDrop(box, viewport, size, insets);
    if (!placed) {
      // Leaving the corner: start from exactly where it was let go, in the 0,0-anchored frame.
      droppedAt.current = { left: box.left + (box.width - size) / 2, top: box.top + (box.height - size) / 2 };
    }
    setBuddySpot(next);
  }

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

  // A mood check-in: hug on a rough day, a happy squish on a good one, a word either way.
  const [comforts, setComforts] = useState(0);
  useEffect(() => {
    let seen = getBuddySignals().feeling.n;
    return subscribeBuddySignals(() => {
      const { feeling } = getBuddySignals();
      if (feeling.n === seen) return;
      seen = feeling.n;
      if (feeling.reaction === "comfort") {
        setComforts((n) => n + 1);
        say(pick([t("say.comfort1"), t("say.comfort2"), t("say.comfort3")]));
      } else if (feeling.reaction === "cheer") {
        setPets((n) => n + 1);
        say(pick([t("say.glad1"), t("say.glad2"), t("say.glad3")]));
      } else {
        say(t("say.thanks"));
      }
    });
  }, [say, t]);

  // Shake the phone: Pebble gets dizzy (and says so now and then).
  const [dizzy, setDizzy] = useState(0);
  useShake(() => {
    setDizzy((n) => n + 1);
    navigator.vibrate?.([30, 40, 30]);
    if (Math.random() < 0.6) say(pick([t("say.dizzy1"), t("say.dizzy2"), t("say.dizzy3")]));
  });

  function petIt() {
    if (justDragged.current) {
      justDragged.current = false;
      return;
    }
    setPets((n) => n + 1);
    navigator.vibrate?.(12);
    renewMotionPermission();
    // Touch screens have no right-click: a tap opens the help bubble (and closes it again).
    if (press.current.touch && draggable) {
      setHelpOpen(!press.current.helpWasOpen);
      return;
    }
    if (Math.random() < 0.5) say(pick([t("say.pet1"), t("say.pet2"), t("say.pet3")]));
  }

  if (hidden || !ready || playing || focusing) return null;

  return (
    <motion.div
      ref={wrapper}
      drag={draggable}
      dragMomentum={false}
      dragElastic={0}
      onDragStart={() => {
        justDragged.current = true;
        setDragging(true);
      }}
      onDragEnd={onDragEnd}
      whileDrag={{ scale: 1.08 }}
      style={placed ? { x, y, left: 0, top: 0, width: size, height: size } : { x, y }}
      className={cn(
        "fixed",
        draggable && "cursor-grab touch-none active:cursor-grabbing",
        placed
          ? "z-40"
          : placement === "shell"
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
              placed
                ? [
                    // Dragged to an edge: above it, opening towards the middle (below it when it's near the top).
                    placed.top < 72 ? "top-[95%]" : "bottom-[90%]",
                    placed.left + size / 2 < viewport.width / 2 ? "left-[55%] origin-bottom-left" : "right-[55%] origin-bottom-right",
                  ]
                : placement === "shell"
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
        onPointerDown={(e) => {
          press.current = { touch: e.pointerType !== "mouse", helpWasOpen: helpOpen };
        }}
        onContextMenu={(e) => {
          if (!draggable) return;
          e.preventDefault();
          setHelpOpen(true);
        }}
        onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
        onPointerLeave={() => setHover(false)}
        aria-label={t("label", { mood: t(`moods.${mood}`) })}
        title={draggable ? `${t(`moods.${mood}`)} · ${t("help.hint")}` : t(`moods.${mood}`)}
        className="group size-full rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
      >
        <BuddyScene
          mood={mood}
          focus={focus}
          celebration={signals.celebration}
          pets={pets}
          dark={resolvedTheme === "dark"}
          reduced={reduced}
          hover={hover || dragging || helpOpen}
          dizzy={dizzy}
          comforts={comforts}
          outfit={outfit}
        />
        {mood === "sleeping" && (
          <span aria-hidden className="pointer-events-none absolute top-1 right-1 text-xs font-semibold text-muted-foreground md:top-3 md:right-3 md:text-sm">
            <span className="buddy-z inline-block">z</span>
            <span className="buddy-z inline-block [animation-delay:0.8s]">z</span>
            <span className="buddy-z inline-block text-[0.7em] [animation-delay:1.6s]">z</span>
          </span>
        )}
      </button>
      {draggable && <BuddyHelp open={helpOpen} onOpenChange={setHelpOpen} side={helpSide} />}
    </motion.div>
  );
}
