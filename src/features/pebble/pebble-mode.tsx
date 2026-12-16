"use client";

/**
 * Pebble Mode: a fullscreen playground with a big Pebble. Ball play runs in a requestAnimationFrame
 * loop on refs (no React state per frame); the pure rules live in `lib/` and every change is saved
 * through `actions.ts`, which also pays out finished tasks.
 */
import { Cookie, Flame, Shirt, Sparkles, Trophy, X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { feedTreat, getPebble, practiceTrick, recordCatches, wearItem, type PebbleActionResult } from "./actions";
import { recognize, type Point } from "./lib/gestures";
import { TRICKS, trickFor, trickLevel, type TrickId } from "./lib/tricks";
import type { ItemId, Slot } from "./lib/items";
import { isResting, landingX, lobTo, MIN_THROW, stepBall, throwVelocity, type Ball } from "./lib/ball";
import type { PebbleEvents, PebbleView } from "./lib/progress";
import { BACKDROPS, BallLook, TreatLook } from "./looks";
import { pebbleMode, setOutfit } from "./store";
import { AchievementsPanel } from "./achievements-panel";
import { Banners, LevelUp, type Banner } from "./celebrations";
import { TricksPanel } from "./tricks-panel";
import { Wardrobe } from "./wardrobe";

const BuddyScene = dynamic(() => import("@/features/buddy/buddy-scene"), { ssr: false, loading: () => null });

const FLOOR_GAP = 28;
const BALL_R = 22;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Keep getting pointer events while dragging outside the element (may fail for a pointer that's already gone). */
const capture = (e: React.PointerEvent) => {
  try {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  } catch {}
};
/** What Tab can reach inside Pebble Mode. */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keeps Tab inside `root` (the page behind is covered, so focus there would be invisible). */
function trapTab(e: KeyboardEvent, root: HTMLElement | null) {
  if (!root) return;
  const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
  if (items.length === 0) return;
  const first = items[0]!;
  const last = items.at(-1)!;
  const active = document.activeElement;
  const inside = active instanceof Node && root.contains(active);
  if (e.shiftKey && (!inside || active === first || active === root)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (!inside || active === last)) {
    e.preventDefault();
    first.focus();
  }
}

const pebbleSize = (w: number, h: number) => clamp(Math.min(w < 640 ? w * 0.64 : w * 0.5, h * 0.55), 150, 380);

type Mode = "rest" | "held" | "flying" | "caught" | "returning";
type Game = {
  ready: boolean;
  mode: Mode;
  modeAt: number;
  ball: Ball;
  angle: number;
  thrown: boolean;
  from: { x: number; y: number };
  to: { x: number; y: number };
  samples: { x: number; y: number; t: number }[];
  px: number;
  pv: number;
  lastPlay: number;
};

export default function PebbleMode() {
  const t = useTranslations("pebble");
  const reduced = useReducedMotion() ?? false;
  const { resolvedTheme } = useTheme();
  const [progress, setProgress] = useState<PebbleView | null>(null);
  const [rally, setRally] = useState(0);
  const [celebration, setCelebration] = useState({ n: 0, big: false });
  const [pets, setPets] = useState(0);
  const [dizzy, setDizzy] = useState(0);
  const [chomps, setChomps] = useState(0);
  const [panel, setPanel] = useState<"wardrobe" | "tricks" | "achievements" | null>(null);
  const [levelUp, setLevelUp] = useState<{ level: number; unlocked: ItemId[] } | null>(null);
  const [banners, setBanners] = useState<Banner[]>([]);
  const bannerKey = useRef(0);
  const firstLoad = useRef(true);
  const [trick, setTrick] = useState<{ id: TrickId; n: number; level: number } | undefined>(undefined);
  const trickBusyUntil = useRef(0);
  const stroke = useRef<Point[] | null>(null);
  const trailEl = useRef<SVGPolylineElement>(null);
  const [played, setPlayed] = useState(false);

  const stage = useRef<HTMLDivElement>(null);
  const pebbleEl = useRef<HTMLDivElement>(null);
  const ballEl = useRef<HTMLDivElement>(null);
  const shadowEl = useRef<HTMLDivElement>(null);
  const treatEl = useRef<HTMLDivElement>(null);
  /** A treat being dragged (client px); Pebble watches it. */
  const treat = useRef<{ x: number; y: number; sx: number; sy: number; moved: boolean } | null>(null);
  const size = useRef({ w: 0, h: 0 });
  const look = useRef<{ x: number; y: number } | null>({ x: 0, y: 0 });
  const rallyRef = useRef(0);
  const press = useRef<{ x: number; y: number; on: "pebble" | "stage" } | null>(null);
  const game = useRef<Game>({
    ready: false,
    mode: "rest",
    modeAt: 0,
    ball: { x: 0, y: 0, vx: 0, vy: 0, r: BALL_R },
    angle: 0,
    thrown: false,
    from: { x: 0, y: 0 },
    to: { x: 0, y: 0 },
    samples: [],
    px: 0,
    pv: 0,
    lastPlay: 0,
  });

  const celebrate = useCallback((events: PebbleEvents) => {
    const next: Banner[] = [];
    // On arrival: what finished tasks paid since the last visit.
    if (firstLoad.current && events.treats > 0) next.push({ key: ++bannerKey.current, kind: "earned", xp: events.xp, treats: events.treats });
    firstLoad.current = false;
    for (const id of events.achievements) next.push({ key: ++bannerKey.current, kind: "achievement", id });
    if (next.length) setBanners((b) => [...b, ...next]);
    if (events.levelUps.length) {
      setLevelUp({ level: events.levelUps.at(-1)!, unlocked: events.unlocked });
      setCelebration((c) => ({ n: c.n + 1, big: true }));
      navigator.vibrate?.([40, 60, 40]);
    } else if (events.achievements.length) setCelebration((c) => ({ n: c.n + 1, big: false }));
  }, []);
  const dropBanner = useCallback((key: number) => setBanners((b) => b.filter((x) => x.key !== key)), []);
  const closeLevelUp = useCallback(() => setLevelUp(null), []);

  const apply = useCallback(
    (result: PebbleActionResult) => {
      if (!result.ok) {
        if (result.error === "failed") toast.error(t("error"));
        return;
      }
      setProgress(result.data.progress);
      celebrate(result.data.events);
    },
    [celebrate, t],
  );

  useEffect(() => {
    void getPebble().then(apply);
  }, [apply]);

  // The mascot in the rest of the app wears the same outfit.
  const outfit = progress?.outfit;
  useEffect(() => {
    if (outfit) setOutfit(outfit);
  }, [outfit]);

  const endRally = useCallback(() => {
    const n = rallyRef.current;
    if (n <= 0) return;
    rallyRef.current = 0;
    setRally(0);
    void recordCatches(n).then(apply);
  }, [apply]);

  // A rally still running when Pebble Mode closes is saved too.
  useEffect(() => () => void (rallyRef.current > 0 && recordCatches(rallyRef.current)), []);

  // Size of the stage.
  useEffect(() => {
    const el = stage.current!;
    const ro = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry!.contentRect;
      size.current = { w, h };
      const g = game.current;
      const floor = h - FLOOR_GAP;
      if (!g.ready) {
        g.ready = true;
        g.px = w * 0.42;
        g.ball = { x: w * 0.8, y: floor - BALL_R, vx: 0, vy: 0, r: BALL_R };
      } else {
        g.ball = { ...g.ball, x: clamp(g.ball.x, BALL_R, w - BALL_R), y: Math.min(g.ball.y, floor - BALL_R) };
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const onCatch = useCallback(() => {
    rallyRef.current += 1;
    setRally(rallyRef.current);
    setCelebration((c) => ({ n: c.n + 1, big: false }));
    navigator.vibrate?.(15);
  }, []);

  const onMiss = useCallback(
    (bonk: boolean) => {
      if (bonk) setDizzy((n) => n + 1);
      endRally();
    },
    [endRally],
  );

  // The game loop.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      const g = game.current;
      const { w, h } = size.current;
      if (!g.ready || w === 0) return;
      const S = pebbleSize(w, h);
      const floor = h - FLOOR_GAP;
      const st = { w, floor };
      const body = { x: g.px, headY: floor - S * 0.68, bodyY: floor - S * 0.42, catchR: S * 0.2, bodyR: S * 0.3 };

      if (g.mode === "flying") {
        const { ball, event } = stepBall(g.ball, dt, st, body, g.thrown);
        g.ball = ball;
        g.angle += (ball.vx * dt) / BALL_R;
        if (event === "catch") {
          g.mode = "caught";
          g.modeAt = now;
          g.thrown = false;
          onCatch();
        } else if ((event === "bonk" || event === "floor") && g.thrown) {
          g.thrown = false;
          onMiss(event === "bonk");
        }
        if (g.mode === "flying" && isResting(g.ball, st)) g.mode = "rest";
      } else if (g.mode === "caught") {
        g.ball = { ...g.ball, x: g.px, y: floor - S * 0.97, vx: 0, vy: 0 };
        if (now - g.modeAt > 650) {
          g.mode = "returning";
          g.modeAt = now;
          g.from = { x: g.ball.x, y: g.ball.y };
          g.to = { x: g.px < w / 2 ? w * 0.8 : w * 0.2, y: floor - BALL_R };
        }
      } else if (g.mode === "returning") {
        const k = Math.min(1, (now - g.modeAt) / 700);
        g.ball = { ...g.ball, x: lerp(g.from.x, g.to.x, k), y: lerp(g.from.y, g.to.y, k) - Math.sin(k * Math.PI) * S * 0.7 };
        g.angle += dt * 8;
        if (k >= 1) g.mode = "rest";
      } else if (g.mode === "rest") {
        g.ball = { ...g.ball, y: floor - BALL_R };
        // A rally ends when the ball has been left lying for a while.
        if (rallyRef.current > 0 && now - g.lastPlay > 10_000) endRally();
      }

      // Pebble runs to where a thrown ball will come down, and wanders home otherwise.
      let target = w * 0.42;
      if (g.mode === "flying" && g.thrown) target = landingX(g.ball, body.headY, st) ?? g.ball.x;
      const maxV = S * (g.thrown ? 2.6 : 1.2);
      const want = clamp((target - g.px) * 6, -maxV, maxV);
      g.pv = lerp(g.pv, want, 1 - Math.exp(-dt * 10));
      g.px = clamp(g.px + g.pv * dt, S * 0.42, w - S * 0.42);

      const p = pebbleEl.current;
      if (p) {
        p.style.width = p.style.height = `${S}px`;
        p.style.transform = `translate3d(${g.px - S / 2}px, ${floor - S}px, 0) rotate(${clamp(g.pv * 0.012, -10, 10)}deg)`;
      }
      const b = ballEl.current;
      if (b) b.style.transform = `translate3d(${g.ball.x - BALL_R}px, ${g.ball.y - BALL_R}px, 0) rotate(${g.angle}rad)`;
      const sh = shadowEl.current;
      if (sh) {
        const lift = clamp((floor - BALL_R - g.ball.y) / (h * 0.6), 0, 1);
        sh.style.transform = `translate3d(${g.ball.x - BALL_R}px, ${floor - 6}px, 0) scale(${1 - lift * 0.6})`;
        sh.style.opacity = String(0.35 * (1 - lift));
      }
      // Pebble watches the treat while it's dragged, otherwise the ball.
      const rect = stage.current?.getBoundingClientRect();
      const tr = treat.current;
      const focus = tr && rect ? { x: tr.x - rect.left, y: tr.y - rect.top } : g.ball;
      look.current = { x: clamp((focus.x - g.px) / (S * 1.2), -1, 1), y: clamp(-(focus.y - body.headY) / (S * 1.2), -1, 1) };
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [endRally, onCatch, onMiss]);

  const local = (e: React.PointerEvent) => {
    const rect = stage.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  function onPointerDown(e: React.PointerEvent) {
    const g = game.current;
    const p = local(e);
    const { w, h } = size.current;
    const S = pebbleSize(w, h);
    const floor = h - FLOOR_GAP;
    capture(e);
    const grab = Math.hypot(p.x - g.ball.x, p.y - g.ball.y) < BALL_R + 22;
    if (grab && g.mode !== "caught") {
      g.mode = "held";
      g.thrown = false;
      g.samples = [{ ...p, t: e.timeStamp }];
      return;
    }
    const onPebble = Math.abs(p.x - g.px) < S * 0.38 && p.y > floor - S * 0.9 && p.y < floor;
    press.current = { ...p, on: onPebble ? "pebble" : "stage" };
    // Anywhere else (or a drag that starts on Pebble): draw a gesture for a trick.
    stroke.current = [p];
    drawTrail();
  }

  function drawTrail() {
    const el = trailEl.current;
    if (!el) return;
    el.setAttribute("points", (stroke.current ?? []).map((q) => `${q.x},${q.y}`).join(" "));
    el.style.opacity = stroke.current ? "1" : "0";
  }

  const perform = useCallback(
    (id: TrickId) => {
      const now = performance.now();
      if (now < trickBusyUntil.current) return;
      trickBusyUntil.current = now + 900;
      const reps = (progress?.tricks[id] ?? 0) + 1;
      setTrick((prev) => ({ id, n: (prev?.n ?? 0) + 1, level: trickLevel(reps) }));
      setProgress((p) => (p ? { ...p, tricks: { ...p.tricks, [id]: reps } } : p));
      void practiceTrick(id).then(apply);
    },
    [apply, progress?.tricks],
  );

  function endStroke() {
    const points = stroke.current;
    stroke.current = null;
    drawTrail();
    if (!points || !progress) return;
    const gesture = recognize(points);
    if (!gesture) return;
    const id = trickFor(gesture, progress.level);
    if (id) perform(id);
    else {
      const locked = TRICKS.find((tr) => tr.gesture === gesture);
      if (locked) toast(t("tricks.locked", { name: t(`tricks.names.${locked.id}`), level: locked.level }));
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    const g = game.current;
    if (stroke.current) {
      stroke.current.push(local(e));
      drawTrail();
      return;
    }
    if (g.mode !== "held") return;
    const p = local(e);
    const { w, h } = size.current;
    g.ball = { ...g.ball, x: clamp(p.x, BALL_R, w - BALL_R), y: clamp(p.y, BALL_R, h - FLOOR_GAP - BALL_R) };
    g.samples = [...g.samples.slice(-7), { ...p, t: e.timeStamp }];
  }

  function onPointerUp(e: React.PointerEvent) {
    const g = game.current;
    const p = local(e);
    if (g.mode === "held") {
      const v = throwVelocity([...g.samples, { ...p, t: e.timeStamp }]);
      g.ball = { ...g.ball, vx: v.vx, vy: v.vy };
      g.thrown = Math.hypot(v.vx, v.vy) >= MIN_THROW;
      g.mode = "flying";
      g.lastPlay = performance.now();
      if (g.thrown) setPlayed(true);
      return;
    }
    const start = press.current;
    press.current = null;
    if (start?.on === "pebble" && Math.hypot(p.x - start.x, p.y - start.y) < 12) {
      stroke.current = null;
      drawTrail();
      setPets((n) => n + 1);
      navigator.vibrate?.(12);
      return;
    }
    endStroke();
  }

  /** Pebble's mouth, in client px. */
  const mouth = () => {
    const rect = stage.current!.getBoundingClientRect();
    const { w, h } = size.current;
    const S = pebbleSize(w, h);
    return { x: rect.left + game.current.px, y: rect.top + h - FLOOR_GAP - S * 0.45, r: S * 0.4 };
  };

  const wear = useCallback(
    (slot: Slot, id: ItemId | null) => {
      setProgress((p) => {
        if (!p) return p;
        const outfit = { ...p.outfit };
        if (id) outfit[slot] = id;
        else delete outfit[slot];
        return { ...p, outfit };
      });
      void wearItem(slot, id).then(apply);
    },
    [apply],
  );

  const treats = progress?.treats ?? 0;
  const panelRef = useRef(panel);
  useEffect(() => {
    panelRef.current = panel;
  }, [panel]);
  const treatsRef = useRef(treats);
  useEffect(() => {
    treatsRef.current = treats;
  }, [treats]);
  const giveTreat = useCallback(() => {
    setChomps((n) => n + 1);
    navigator.vibrate?.(20);
    setProgress((p) => (p ? { ...p, treats: Math.max(0, p.treats - 1) } : p));
    void feedTreat().then(apply);
  }, [apply]);

  function showTreat(x: number, y: number, flying = false) {
    const el = treatEl.current!;
    el.style.transition = flying ? "transform 380ms cubic-bezier(.3,.7,.4,1), opacity 380ms" : "none";
    el.style.opacity = "1";
    el.style.transform = `translate3d(${x - 18}px, ${y - 18}px, 0) scale(${flying ? 0.6 : 1})`;
  }
  const hideTreat = () => {
    treatEl.current!.style.opacity = "0";
    treat.current = null;
  };

  function onTreatDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (treats <= 0) {
      toast(t("noTreats"));
      return;
    }
    capture(e);
    treat.current = { x: e.clientX, y: e.clientY - 40, sx: e.clientX, sy: e.clientY, moved: false };
    showTreat(e.clientX, e.clientY - 40);
  }
  function onTreatMove(e: React.PointerEvent) {
    const tr = treat.current;
    if (!tr) return;
    tr.x = e.clientX;
    tr.y = e.clientY - 40;
    if (Math.hypot(e.clientX - tr.sx, e.clientY - tr.sy) > 10) tr.moved = true;
    showTreat(tr.x, tr.y);
  }
  function onTreatUp() {
    const tr = treat.current;
    if (!tr) return;
    const m = mouth();
    // A tap sends the treat to Pebble; a drag feeds it only when dropped on Pebble.
    if (!tr.moved || Math.hypot(tr.x - m.x, tr.y - m.y) < m.r) {
      showTreat(m.x, m.y, true);
      treat.current = null;
      setTimeout(() => {
        treatEl.current!.style.opacity = "0";
        giveTreat();
      }, tr.moved ? 120 : 380);
    } else hideTreat();
  }

  // Focus moves into Pebble Mode while it's open and goes back to where it was afterwards.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    root.current?.focus({ preventScroll: true });
    return () => {
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  // Keyboard: Space lobs the ball to Pebble, Esc leaves. Other app shortcuts are paused meanwhile.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Tab") trapTab(e, root.current);
      else if (e.key === "Escape") {
        e.preventDefault();
        if (panelRef.current) setPanel(null);
        else pebbleMode.close();
      } else if (e.key.toLowerCase() === "w" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setPanel((p) => (p === "wardrobe" ? null : "wardrobe"));
      } else if (e.key.toLowerCase() === "k" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setPanel((p) => (p === "tricks" ? null : "tricks"));
      } else if (e.key.toLowerCase() === "a" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setPanel((p) => (p === "achievements" ? null : "achievements"));
      } else if (e.key.toLowerCase() === "t" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        if (treatsRef.current > 0) {
          treatsRef.current -= 1;
          giveTreat();
        } else toast(t("noTreats"));
      } else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        const g = game.current;
        if (g.mode !== "rest" && g.mode !== "held") return;
        const { w, h } = size.current;
        const S = pebbleSize(w, h);
        const v = lobTo(g.ball, g.px, h - FLOOR_GAP - S * 0.68, Math.random() * 2 - 1, S * 0.35);
        g.ball = { ...g.ball, ...v };
        g.thrown = true;
        g.mode = "flying";
        g.lastPlay = performance.now();
        setPlayed(true);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [giveTreat, t]);

  // No page scrolling behind Pebble Mode.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const backdrop = BACKDROPS[progress?.outfit.backdrop ?? "soft"] ?? BACKDROPS.soft!;
  const dark = backdrop.dark ?? resolvedTheme === "dark";
  /** Text straight on the backdrop (not in a pill) needs to suit it. */
  const onBackdrop = backdrop.dark === undefined ? "text-foreground" : dark ? "text-white" : "text-slate-800";

  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={t("title")}
      tabIndex={-1}
      className={cn("fixed inset-0 z-[60] flex flex-col overflow-hidden outline-none select-none", backdrop.className)}
      style={backdrop.style}
    >
      <Hud progress={progress} t={t} />

      <div
        ref={stage}
        className="relative min-h-0 flex-1 touch-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div className={cn("pointer-events-none absolute inset-x-0 bottom-0", backdrop.floor)} style={{ height: FLOOR_GAP }} />
        {rally > 0 && (
          <div className="pointer-events-none absolute inset-x-0 top-6 text-center">
            <div key={rally} className="animate-in motion-reduce:animate-none zoom-in-50 text-5xl font-semibold tabular-nums text-primary drop-shadow-sm duration-200">
              {rally}
            </div>
            <div className={cn("text-sm opacity-70", onBackdrop)}>{t("rally", { count: rally })}</div>
          </div>
        )}
        {!played && !levelUp && (
          <div className={cn("pointer-events-none absolute inset-x-0 top-8 text-center text-sm", onBackdrop)}>
            <p className="font-medium opacity-85">{t("hintBall")}</p>
            <p className="mt-1 hidden opacity-65 md:block">{t("hintKeys")}</p>
          </div>
        )}
        <div ref={pebbleEl} className="absolute top-0 left-0 origin-bottom" aria-label={t("pet")}>
          <BuddyScene
            mood="working"
            focus={false}
            celebration={celebration}
            pets={pets}
            dark={dark}
            reduced={reduced}
            hover={false}
            dizzy={dizzy}
            chomps={chomps}
            lookRef={look}
            outfit={progress?.outfit}
            trick={trick}
          />
        </div>
        <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden>
          <polyline
            ref={trailEl}
            fill="none"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="stroke-primary/60 transition-opacity duration-300"
            style={{ opacity: 0 }}
          />
        </svg>
        <div ref={shadowEl} className="pointer-events-none absolute top-0 left-0 h-3 rounded-[50%] bg-black" style={{ width: BALL_R * 2 }} />
        <div ref={ballEl} className="absolute top-0 left-0 cursor-grab active:cursor-grabbing" style={{ width: BALL_R * 2, height: BALL_R * 2 }}>
          <BallLook kind={progress?.outfit.ball} />
        </div>
      </div>

      <div className="flex items-center justify-center gap-2 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pb-5">
        <button
          type="button"
          onPointerDown={onTreatDown}
          onPointerMove={onTreatMove}
          onPointerUp={onTreatUp}
          onPointerCancel={hideTreat}
          onKeyDown={(e) => {
            if (e.key === "Enter" && treats > 0) giveTreat();
          }}
          aria-label={t("giveTreat")}
          title={treats > 0 ? t("treatHint") : t("noTreats")}
          className={cn(toolClass, "touch-none", treats <= 0 && "opacity-60")}
        >
          <span className="size-6">
            <TreatLook />
          </span>
          <span className="tabular-nums">{treats}</span>
        </button>
        <button
          type="button"
          onClick={() => setPanel((p) => (p === "wardrobe" ? null : "wardrobe"))}
          aria-label={t("wardrobe.title")}
          aria-expanded={panel === "wardrobe"}
          className={cn(toolClass, panel === "wardrobe" && "bg-primary text-primary-foreground hover:bg-primary")}
        >
          <Shirt className="size-5" />
          <span className="hidden sm:inline">{t("wardrobe.title")}</span>
        </button>
        <button
          type="button"
          onClick={() => setPanel((p) => (p === "tricks" ? null : "tricks"))}
          aria-label={t("tricks.title")}
          aria-expanded={panel === "tricks"}
          className={cn(toolClass, panel === "tricks" && "bg-primary text-primary-foreground hover:bg-primary")}
        >
          <Sparkles className="size-5" />
          <span className="hidden sm:inline">{t("tricks.title")}</span>
        </button>
        <button
          type="button"
          onClick={() => setPanel((p) => (p === "achievements" ? null : "achievements"))}
          aria-label={t("achievements.title")}
          aria-expanded={panel === "achievements"}
          className={cn(toolClass, panel === "achievements" && "bg-primary text-primary-foreground hover:bg-primary")}
        >
          <Trophy className="size-5" />
          <span className="hidden sm:inline">{t("achievements.title")}</span>
        </button>
      </div>

      {panel === "wardrobe" && progress && <Wardrobe progress={progress} onWear={wear} onClose={() => setPanel(null)} />}
      {panel === "tricks" && progress && <TricksPanel progress={progress} onDo={perform} onClose={() => setPanel(null)} />}
      {panel === "achievements" && progress && <AchievementsPanel progress={progress} onClose={() => setPanel(null)} />}
      {levelUp && <LevelUp level={levelUp.level} unlocked={levelUp.unlocked} onDone={closeLevelUp} />}
      <Banners banners={banners} onDone={dropBanner} />

      <div ref={treatEl} className="pointer-events-none fixed top-0 left-0 z-10 size-9 opacity-0" aria-hidden>
        <TreatLook />
      </div>
    </div>
  );
}

const toolClass =
  "flex h-12 items-center gap-2 rounded-full bg-background/80 px-4 text-sm font-medium shadow-sm backdrop-blur transition hover:bg-background active:scale-95";

function Hud({ progress, t }: { progress: PebbleView | null; t: ReturnType<typeof useTranslations<"pebble">> }) {
  const pill = "flex items-center gap-1.5 rounded-full bg-background/75 px-3 py-1.5 text-sm shadow-sm backdrop-blur";
  return (
    <div className="flex items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 md:px-5 md:pt-4">
      {progress && (
        <div className={cn(pill, "min-w-0 gap-2.5")}>
          <span className="font-semibold whitespace-nowrap">{t("level", { level: progress.level })}</span>
          <span
            className="relative h-1.5 w-20 overflow-hidden rounded-full bg-muted md:w-32"
            title={progress.max ? t("maxLevel") : t("xp", { into: progress.into, need: progress.need })}
          >
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-primary transition-[width] duration-700"
              style={{ width: `${progress.max ? 100 : (progress.into / progress.need) * 100}%` }}
            />
          </span>
        </div>
      )}
      <div className="ml-auto flex items-center gap-2">
        {progress && (
          <>
            <span className={pill} title={t("streak", { count: progress.streak })}>
              <Flame className={cn("size-4", progress.streak > 0 ? "text-orange-500" : "text-muted-foreground")} />
              <span className="tabular-nums">{progress.streak}</span>
            </span>
            <span className={pill} title={t("treats", { count: progress.treats })}>
              <Cookie className="size-4 text-amber-600" />
              <span className="tabular-nums">{progress.treats}</span>
            </span>
          </>
        )}
        <button
          type="button"
          onClick={() => pebbleMode.close()}
          aria-label={t("close")}
          className="flex size-9 items-center justify-center rounded-full bg-background/75 shadow-sm backdrop-blur hover:bg-background pointer-coarse:size-11"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
