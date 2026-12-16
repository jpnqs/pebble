"use client";

import { ArrowUpFromLine, Footprints, Wind, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusMode } from "@/components/shell/focus-mode";
import { Button } from "@/components/ui/button";
import { usePebbleModeOpen } from "@/features/pebble/store";
import { useFocusScreen } from "@/features/focus/store";
import { runHref } from "@/features/routines/lib/href";
import { getMindfulState } from "./actions";
import { anyReminderOn, clockIn, inBlock, snooze, tick, type MomentKind } from "./lib/schedule";
import { logMomentWithToast } from "./log";
import { mindful, notifyReady, readNudgeState, setMindfulConfig, useMindfulConfig, writeNudgeState } from "./store";

const CHECK_MS = 30_000;
/** Settings and timed blocks are re-read this often (and when the tab comes back). */
const REFRESH_MS = 10 * 60_000;

const ICONS: Record<MomentKind, React.ComponentType<{ className?: string }>> = {
  breathe: Wind,
  stand: ArrowUpFromLine,
  walk: Footprints,
};

/** Something else owns the screen right now (a dialog, sheet or the palette). */
function dialogOpen() {
  return Boolean(document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'));
}

/**
 * Mounted once in the app shell. Checks every 30 s whether a mindful moment is due (rules in
 * lib/schedule.ts) and shows a small nudge beside Pebble; in a background tab it can also send a
 * browser notification. Nothing happens while every reminder is off.
 */
export function MindfulHost() {
  const t = useTranslations("mindful.nudge");
  const tm = useTranslations("mindful");
  const router = useRouter();
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const config = useMindfulConfig();
  const focus = useFocusMode();
  const pebbleOpen = usePebbleModeOpen();
  const focusing = useFocusScreen().open;
  const [due, setDue] = useState<MomentKind | null>(null);
  const notified = useRef<string | null>(null);

  // Load settings once, then refresh now and then (the timed blocks change during the day).
  const loadedAt = useRef(0);
  const refresh = useCallback(() => {
    loadedAt.current = Date.now();
    getMindfulState()
      .then(setMindfulConfig)
      .catch(() => {});
  }, []);
  useEffect(() => {
    refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - loadedAt.current > REFRESH_MS) refresh();
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const check = useCallback(() => {
    if (!config || !anyReminderOn(config.settings)) {
      setDue(null);
      return;
    }
    const now = Date.now();
    const clock = clockIn(config.timeZone, new Date(now));
    const busy =
      focus ||
      pebbleOpen ||
      focusing ||
      dialogOpen() ||
      (config.today === clock.date && inBlock(config.blocks, clock.minutes));
    const result = tick({ settings: config.settings, clock, state: readNudgeState(now), now, busy });
    writeNudgeState(result.state);
    setDue(result.due);

    // One notification per due moment, only when the tab is in the background.
    const episode = result.due ? `${result.due}:${result.state.since[result.due]}` : null;
    if (result.due && episode !== notified.current && document.visibilityState === "hidden" && notifyReady()) {
      notified.current = episode;
      try {
        const n = new Notification(t(`${result.due}.title`), {
          body: t(`${result.due}.body`),
          tag: "pebble-mindful",
          icon: "/icons/icon-192.png",
        });
        n.onclick = () => {
          window.focus();
          n.close();
        };
      } catch {
        // Some browsers (Android Chrome) only allow notifications from a service worker.
      }
    }
  }, [config, focus, focusing, pebbleOpen, t]);

  useEffect(() => {
    const first = setTimeout(check, 0);
    const timer = setInterval(check, CHECK_MS);
    // Other tabs share the timers through localStorage and catch up on their next check (listening to
    // "storage" here would make tabs wake each other in a loop, since every check writes).
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [check]);

  function close(kind: MomentKind) {
    mindful.acknowledge(kind);
    setDue(null);
  }

  // Esc lets it go like Skip (the gentlest choice: counting starts over, nothing comes back in 10 min),
  // unless Esc belongs to a field, a dialog or something that already handled it.
  const closeLatest = useRef(close);
  useEffect(() => {
    closeLatest.current = close;
  });
  useEffect(() => {
    if (!due) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || dialogOpen()) return;
      if ((e.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable=true]")) return;
      closeLatest.current(due);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [due]);

  function start() {
    close("breathe");
    router.push(runHref("breathe", pathname));
  }

  function done(kind: "stand" | "walk") {
    setDue(null);
    void logMomentWithToast(kind, { ok: t("nice"), error: t("error"), undo: tm("undo") });
  }

  function later() {
    writeNudgeState(snooze(readNudgeState(), Date.now()));
    setDue(null);
  }

  const Icon = due ? ICONS[due] : Wind;

  return (
    <AnimatePresence>
      {due && (
        <motion.div
          key={due}
          role="status"
          aria-label={t("label")}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-40 mx-auto max-w-sm rounded-2xl border border-border/70 bg-card p-4 shadow-lg shadow-black/5 md:inset-x-auto md:bottom-24 md:left-[12.5rem] md:mx-0 md:w-80"
        >
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-primary">
              <Icon className="size-4" />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm font-medium">{t(`${due}.title`)}</p>
              <p className="text-sm text-muted-foreground">{t(`${due}.body`)}</p>
            </div>
            <Button variant="ghost" size="icon" className="-mt-1 -mr-1 size-8 text-muted-foreground pointer-coarse:-mt-2 pointer-coarse:-mr-2 pointer-coarse:size-10" onClick={() => close(due)} aria-label={t("close")} title={t("closeHint")}>
              <X className="size-4" />
            </Button>
          </div>
          <div className="mt-3 flex items-center justify-end gap-1">
            <Button variant="ghost" size="sm" className="h-9 text-muted-foreground pointer-coarse:h-10" onClick={() => close(due)}>
              {t("skip")}
            </Button>
            <Button variant="ghost" size="sm" className="h-9 text-muted-foreground pointer-coarse:h-10" onClick={later}>
              {t("snooze")}
            </Button>
            <Button size="sm" className="h-9 rounded-xl px-4 pointer-coarse:h-10" onClick={() => (due === "breathe" ? start() : done(due))}>
              {due === "breathe" ? t("start") : t("done")}
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
