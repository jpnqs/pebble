"use client";

/**
 * The focus screen: Pebble large in the middle, one task and an optional timer below. Pick a task,
 * work, and finish with Done / Keep going / Break. The session lives on the device (`store.ts`) and is
 * saved when it ends; mindful reminders and the corner Pebble wait while this is open.
 */
import { Check, Coffee, Footprints, Pause, Play, Plus, Timer, Wind, X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { buddy } from "@/features/buddy/store";
import { notifyReady } from "@/features/mindful/store";
import { runHref } from "@/features/routines/lib/href";
import { useOutfit } from "@/features/pebble/store";
import { cn } from "@/lib/utils";
import { completeTask, reopenTask } from "@/server/tasks/actions";
import { getFocusCandidates, saveFocusSession } from "./actions";
import {
  FOCUS_LENGTHS,
  MIN_SAVED_MIN,
  elapsedMs,
  extend,
  formatClock,
  isOver,
  markCheered,
  minutesOf,
  needsCheer,
  pause,
  remainingMs,
  resume,
  settle,
  startSession,
  type FocusCandidate,
  type FocusLength,
  type FocusSession,
} from "./lib/session";
import { focusScreen, readSession, useFocusScreen, useSession, writeSession } from "./store";

const BuddyScene = dynamic(() => import("@/features/buddy/buddy-scene"), { ssr: false, loading: () => null });

const LENGTH_KEY = "pebble:focus-length";
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function readLength(): FocusLength {
  try {
    const v = localStorage.getItem(LENGTH_KEY);
    if (v === "open") return null;
    const n = Number(v);
    if ((FOCUS_LENGTHS as readonly (number | null)[]).includes(n)) return n as FocusLength;
  } catch {}
  return 25;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

export default function FocusScreen() {
  const t = useTranslations("focus");
  const router = useRouter();
  const pathname = usePathname();
  const reduced = useReducedMotion() ?? false;
  const { resolvedTheme } = useTheme();
  const outfit = useOutfit();
  const { task: offered } = useFocusScreen();
  const session = useSession();
  const [candidates, setCandidates] = useState<FocusCandidate[] | null>(null);
  const [focusedToday, setFocusedToday] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  // Rendered only on the client (dynamic, no SSR), so the device setting can be read right away.
  const [length, setLength] = useState<FocusLength>(readLength);
  const [celebration, setCelebration] = useState({ n: 0, big: false });
  const [pets, setPets] = useState(0);
  const [breakMenu, setBreakMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState({ w: 1024, h: 768 });
  const root = useRef<HTMLDivElement>(null);
  const now = useNow(Boolean(session));
  const over = session ? isOver(session, now) : false;
  const paused = Boolean(session?.pausedAt);

  // Tasks to choose from (only needed before a session starts).
  useEffect(() => {
    if (readSession()) return;
    let live = true;
    void getFocusCandidates()
      .then((res) => {
        if (!live) return;
        const list = offered && !res.tasks.some((c) => c.id === offered.id) ? [{ ...offered, focus: false, leftover: false }, ...res.tasks] : res.tasks;
        setCandidates(list);
        setFocusedToday(res.focusedToday);
        setPicked(offered?.id ?? list[0]?.id ?? null);
      })
      .catch(() => live && setCandidates([]));
    return () => {
      live = false;
    };
  }, [offered]);

  // Pebble's size follows the screen.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry!.contentRect;
      setView({ w, h });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The timer running out: Pebble cheers once, and a background tab gets a notification. "Once" is
  // kept with the session, so a reload past "Time's up" stays quiet.
  const cheered = useRef<FocusSession | null>(null);
  useEffect(() => {
    if (!session || !over || cheered.current === session || !needsCheer(session, Date.now())) return;
    cheered.current = session;
    // Stop the clock where the timer ended, so time away after "Time's up" isn't counted.
    writeSession(markCheered(settle(session, Date.now())));
    setCelebration((c) => ({ n: c.n + 1, big: false }));
    navigator.vibrate?.([30, 50, 30]);
    if (document.visibilityState === "hidden" && notifyReady()) {
      try {
        new Notification(t("over.title"), { body: session.title, tag: "pebble-focus", icon: "/icons/icon-192.png" });
      } catch {}
    }
  }, [over, session, t]);

  // The clock in the tab title, for when you're reading or typing elsewhere.
  useEffect(() => {
    if (!session) return;
    const before = document.title;
    const left = remainingMs(session, now);
    document.title = `${over ? t("over.short") : formatClock(left ?? elapsedMs(session, now))} · ${session.title}`;
    return () => {
      document.title = before;
    };
  }, [now, over, session, t]);

  // No page scrolling behind the screen.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const start = useCallback(() => {
    const task = candidates?.find((c) => c.id === picked);
    if (!task) return;
    try {
      localStorage.setItem(LENGTH_KEY, length === null ? "open" : String(length));
    } catch {}
    writeSession(startSession(task, length, Date.now()));
  }, [candidates, length, picked]);

  /** Ends the session: saves it when long enough, closes the screen. */
  const finish = useCallback(
    async (s: FocusSession, completedTask: boolean) => {
      const minutes = minutesOf(s, Date.now());
      writeSession(null);
      focusScreen.close();
      if (minutes < MIN_SAVED_MIN) return minutes;
      const res = await saveFocusSession({ taskId: s.taskId, startedAt: s.startedAt, minutes, plannedMin: s.plannedMin, completedTask }).catch(
        () => ({ ok: false as const }),
      );
      if (!res.ok) toast.error(t("saveError"));
      return minutes;
    },
    [t],
  );

  const stop = useCallback(async () => {
    const s = readSession();
    if (!s) return focusScreen.close();
    const minutes = await finish(s, false);
    if (minutes >= MIN_SAVED_MIN) toast(t("saved", { count: minutes }));
  }, [finish, t]);

  const done = useCallback(async () => {
    const s = readSession();
    if (!s || busy) return;
    setBusy(true);
    setCelebration((c) => ({ n: c.n + 1, big: true }));
    const res = await completeTask(s.taskId).catch(() => ({ ok: false as const, error: "failed" }));
    if (!res.ok) {
      setBusy(false);
      return void toast.error(t("doneError"));
    }
    // Let Pebble cheer for a moment before the screen goes.
    await new Promise((r) => setTimeout(r, reduced ? 0 : 900));
    const minutes = await finish(s, true);
    buddy.celebrate(true);
    router.refresh();
    toast.success(minutes >= MIN_SAVED_MIN ? t("doneWith", { title: s.title, count: minutes }) : t("doneShort", { title: s.title }), {
      action: {
        label: t("undo"),
        onClick: () => void reopenTask(s.taskId).then(() => router.refresh()),
      },
    });
  }, [busy, finish, reduced, router, t]);

  const togglePause = useCallback(() => {
    const s = readSession();
    if (!s || isOver(s, Date.now())) return;
    writeSession(s.pausedAt === null ? pause(s, Date.now()) : resume(s, Date.now()));
  }, []);

  const keepGoing = useCallback(() => {
    const s = readSession();
    if (s) writeSession(extend(s, Date.now()));
    setBreakMenu(false);
  }, []);

  const takeBreak = useCallback(
    async (kind: "breathe" | "walk" | "rest") => {
      const s = readSession();
      if (!s) return;
      const minutes = await finish(s, false);
      if (kind === "breathe") router.push(runHref("breathe", pathname));
      else toast(t(kind === "walk" ? "break.walkToast" : "break.restToast", { count: minutes }));
    },
    [finish, pathname, router, t],
  );

  // Keyboard: the screen owns the keys while open (other app shortcuts are paused).
  const keys = useRef({ start, stop, done, togglePause, keepGoing, takeBreak, breakMenu, session, over, candidates, picked });
  useEffect(() => {
    keys.current = { start, stop, done, togglePause, keepGoing, takeBreak, breakMenu, session, over, candidates, picked };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.stopPropagation();
      const k = keys.current;
      const key = e.key.toLowerCase();
      if (e.key === "Escape") {
        e.preventDefault();
        if (k.breakMenu) setBreakMenu(false);
        else void k.stop();
        return;
      }
      if (e.target instanceof HTMLButtonElement && (e.key === "Enter" || e.key === " ")) return;
      if (!k.session) {
        if (key === "1" || key === "2" || key === "3") setLength(FOCUS_LENGTHS[Number(key) - 1]!);
        else if (key === "enter") k.start();
        else if (key === "j" || key === "arrowdown" || key === "k" || key === "arrowup") {
          e.preventDefault();
          const list = k.candidates ?? [];
          const i = list.findIndex((c) => c.id === k.picked);
          const next = list[clamp(i + (key === "j" || key === "arrowdown" ? 1 : -1), 0, list.length - 1)];
          if (next) setPicked(next.id);
        }
        return;
      }
      if (k.breakMenu) {
        if (key === "1") void k.takeBreak("breathe");
        else if (key === "2") void k.takeBreak("walk");
        else if (key === "3") void k.takeBreak("rest");
        return;
      }
      if (key === "d") void k.done();
      else if (key === " " && !k.over) {
        e.preventDefault();
        k.togglePause();
      } else if (k.over && key === "g") k.keepGoing();
      else if (k.over && key === "b") setBreakMenu(true);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const left = session ? remainingMs(session, now) : null;
  const clock = session ? formatClock(left ?? elapsedMs(session, now)) : null;
  const progress = session && session.plannedMin ? 1 - (left ?? 0) / (session.plannedMin * 60_000) : null;
  // Smaller while picking, so the task list has room.
  const size = Math.round(clamp(Math.min(view.w * 0.62, view.h * (session ? 0.4 : 0.26)), 112, 320));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("title")}
      ref={root}
      className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-background bg-gradient-to-b from-background via-background to-accent/40 select-none"
    >
      <div className="flex items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] md:px-5 md:pt-4">
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Timer className="size-4" />
          {t("title")}
        </span>
        <button
          type="button"
          onClick={() => void stop()}
          aria-label={session ? t("end") : t("close")}
          title={session ? t("endHint") : t("close")}
          className="ml-auto flex size-9 items-center justify-center rounded-full bg-background/75 shadow-sm backdrop-blur hover:bg-background"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 overflow-y-auto px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:gap-8">
        <div className="relative grid shrink-0 place-items-center" style={{ width: size + 36, height: size + 36 }}>
          {session && <ProgressRing size={size + 36} progress={over ? 1 : progress} dim={paused && !over} pulse={over && !breakMenu} />}
          <button
            type="button"
            aria-label={t("pet")}
            onClick={() => setPets((n) => n + 1)}
            className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
            style={{ width: size, height: size }}
          >
            <BuddyScene
              mood={paused ? "resting" : "working"}
              focus
              celebration={celebration}
              pets={pets}
              dark={resolvedTheme === "dark"}
              reduced={reduced}
              hover={false}
              outfit={outfit}
            />
          </button>
        </div>

        <div className="w-full max-w-md shrink-0">
        {session ? (
          <div className="space-y-5 text-center">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{breakMenu ? t("break.label") : over ? t("over.title") : paused ? t("paused") : t("now")}</p>
              <h2 className="text-xl font-semibold text-balance md:text-2xl">{session.title}</h2>
            </div>
            {!over && (
              <div>
                <p className={cn("text-5xl font-semibold tabular-nums tracking-tight", paused && "text-muted-foreground")} aria-live="off">
                  {clock}
                </p>
                {session.plannedMin === null && <p className="mt-1 text-xs text-muted-foreground">{t("openEnded")}</p>}
              </div>
            )}
            {over && !breakMenu && <p className="text-sm text-muted-foreground">{t("over.body", { count: session.plannedMin ?? 0 })}</p>}

            {breakMenu ? (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">{t("break.prompt")}</p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" onClick={() => void takeBreak("breathe")}>
                    <Wind /> {t("break.breathe")}
                  </Button>
                  <Button variant="outline" onClick={() => void takeBreak("walk")}>
                    <Footprints /> {t("break.walk")}
                  </Button>
                  <Button variant="ghost" onClick={() => void takeBreak("rest")}>
                    {t("break.rest")}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => void done()} disabled={busy} title={t("keys.done")}>
                  <Check /> {t("done")}
                </Button>
                {over ? (
                  <>
                    <Button variant="outline" onClick={keepGoing} title={t("keys.keepGoing")}>
                      <Plus /> {t("keepGoing")}
                    </Button>
                    <Button variant="outline" onClick={() => setBreakMenu(true)} title={t("keys.break")}>
                      <Coffee /> {t("break.label")}
                    </Button>
                  </>
                ) : (
                  <Button variant="outline" onClick={togglePause} title={t("keys.pause")}>
                    {paused ? <Play /> : <Pause />} {paused ? t("resume") : t("pause")}
                  </Button>
                )}
              </div>
            )}
            <p className="hidden text-xs text-muted-foreground/80 md:block">{breakMenu ? t("hintBreak") : over ? t("hintOver") : paused ? t("hintPaused") : t("hintRunning")}</p>
          </div>
        ) : (
          <Picker
            t={t}
            candidates={candidates}
            picked={picked}
            onPick={setPicked}
            length={length}
            onLength={setLength}
            focusedToday={focusedToday}
            onStart={start}
          />
        )}
        </div>
      </div>
    </div>
  );
}

/** A soft ring around Pebble that fills as the timer runs (a slowly turning arc for open-ended sessions). */
function ProgressRing({ size, progress, dim, pulse }: { size: number; progress: number | null; dim: boolean; pulse: boolean }) {
  const stroke = 4;
  const r = size / 2 - stroke;
  const length = 2 * Math.PI * r;
  return (
    <svg className={cn("pointer-events-none absolute inset-0 -rotate-90 transition-opacity", dim && "opacity-50", pulse && "motion-safe:animate-[pulse_3s_ease-in-out_infinite]")} width={size} height={size} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-muted" />
      {progress !== null && progress > 0.005 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - clamp(progress, 0, 1))}
          className="stroke-primary transition-[stroke-dashoffset] duration-1000 ease-linear"
        />
      )}
      {progress === null && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${length * 0.12} ${length}`}
          className={cn(
            "origin-center stroke-primary/70 [transform-box:fill-box] motion-safe:animate-[spin_14s_linear_infinite]",
            dim && "[animation-play-state:paused]",
          )}
        />
      )}
    </svg>
  );
}

function Picker({
  t,
  candidates,
  picked,
  onPick,
  length,
  onLength,
  focusedToday,
  onStart,
}: {
  t: ReturnType<typeof useTranslations<"focus">>;
  candidates: FocusCandidate[] | null;
  picked: string | null;
  onPick: (id: string) => void;
  length: FocusLength;
  onLength: (l: FocusLength) => void;
  focusedToday: number;
  onStart: () => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.querySelector("[aria-checked=true]")?.scrollIntoView({ block: "nearest" });
  }, [picked]);
  if (candidates === null) return <div className="mx-auto h-40 w-full animate-pulse rounded-2xl bg-muted/50" />;
  if (candidates.length === 0) {
    return (
      <div className="space-y-3 text-center">
        <h2 className="text-lg font-semibold">{t("pick.emptyTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("pick.empty")}</p>
        <Button variant="outline" onClick={() => focusScreen.close()}>
          {t("close")}
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="text-center">
        <h2 className="text-lg font-semibold">{t("pick.title")}</h2>
        {focusedToday > 0 && <p className="text-xs text-muted-foreground">{t("pick.focusedToday", { count: focusedToday })}</p>}
      </div>
      {/* Every candidate is listed (J/K reaches them all); the list scrolls to the picked one. */}
      <ul ref={list} role="radiogroup" aria-label={t("pick.title")} className="max-h-48 space-y-0.5 overflow-y-auto rounded-2xl border bg-card/80 p-1.5 backdrop-blur">
        {candidates.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              role="radio"
              aria-checked={picked === c.id}
              onClick={() => onPick(c.id)}
              onDoubleClick={onStart}
              className={cn(
                "flex min-h-10 w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/40",
                picked === c.id && "bg-accent text-accent-foreground hover:bg-accent",
              )}
            >
              <span className={cn("size-2 shrink-0 rounded-full", c.focus ? "bg-primary" : "bg-muted-foreground/30")} aria-hidden />
              <span className="min-w-0 flex-1 truncate">{c.title}</span>
              {c.focus && <span className="text-xs text-muted-foreground">{t("pick.focusTask")}</span>}
              {c.leftover && <span className="text-xs text-muted-foreground">{t("pick.leftover")}</span>}
            </button>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-center gap-1" role="radiogroup" aria-label={t("pick.length")}>
        {FOCUS_LENGTHS.map((l, i) => (
          <button
            key={String(l)}
            type="button"
            role="radio"
            aria-checked={length === l}
            onClick={() => onLength(l)}
            title={`${i + 1}`}
            className={cn(
              "h-10 rounded-full px-4 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/40 md:h-9",
              length === l && "bg-primary text-primary-foreground hover:bg-primary",
            )}
          >
            {l === null ? t("pick.open") : t("pick.minutes", { count: l })}
          </button>
        ))}
      </div>
      <div className="flex flex-col items-center gap-2">
        <Button size="lg" onClick={onStart} disabled={!picked} className="min-w-40">
          <Play /> {t("pick.start")}
        </Button>
        <p className="hidden text-xs text-muted-foreground/80 md:block">{t("pick.hint")}</p>
      </div>
    </div>
  );
}
