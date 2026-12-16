"use client";

/**
 * The buddy in 3D: a soft sage blob built from a few primitives with toon shading.
 * One `useFrame` drives everything; mood changes blend over a few frames instead of snapping.
 * Loaded lazily (three.js is heavy) and only rendered while the tab is visible.
 */
import { Canvas, invalidate, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { Outfit } from "@/features/pebble/lib/items";
import { Accessories } from "./accessories";
import type { Mood } from "./mood";

export type BuddySceneProps = {
  mood: Mood;
  focus: boolean;
  celebration: { n: number; big: boolean };
  /** Bumped when the user pets the buddy (click / tap / Enter). */
  pets: number;
  dark: boolean;
  reduced: boolean;
  /** Pointer is over the buddy: it leans in and waves. */
  hover: boolean;
  /** Bumped when the phone is shaken: it gets dizzy, with stars circling its head. */
  dizzy?: number;
  /** A trick to perform, bumped with `n`; higher levels are showier. */
  trick?: { id: "spin" | "jump" | "wave" | "bow"; n: number; level: number };
  /** What Pebble wears (hat, face, neck). */
  outfit?: Outfit;
  /** Bumped when Pebble eats a treat: it chomps, with hearts. */
  chomps?: number;
  /** Bumped to comfort the user after a rough check-in: a slow, soft hug with closed eyes, no sparkles. */
  comforts?: number;
  /** Where to look instead of the pointer (-1…1 on each axis, like the pointer), e.g. a ball. */
  lookRef?: { current: { x: number; y: number } | null };
};

type Pose = {
  eyeOpen: number;
  lookX: number;
  lookY: number;
  mouthOpen: number;
  smile: number;
  bobAmp: number;
  bobSpeed: number;
  tilt: number;
  armL: number;
  armR: number;
  dots: number;
};

const POSES: Record<Mood, Pose> = {
  // Calm by default; the lively wiggle is saved for hover (see HOVER_* below).
  working: { eyeOpen: 1, lookX: 0, lookY: -0.035, mouthOpen: 0, smile: 0.8, bobAmp: 0.022, bobSpeed: 1.1, tilt: 0, armL: 0.5, armR: 0.5, dots: 0 },
  thinking: { eyeOpen: 1, lookX: 0.045, lookY: 0.06, mouthOpen: 0.35, smile: 0, bobAmp: 0.02, bobSpeed: 1, tilt: 0.08, armL: 0.25, armR: 1.9, dots: 1 },
  talking: { eyeOpen: 1, lookX: 0, lookY: 0, mouthOpen: 1, smile: 0.4, bobAmp: 0.04, bobSpeed: 2, tilt: 0, armL: 1.2, armR: 0.35, dots: 0 },
  resting: { eyeOpen: 0.72, lookX: 0, lookY: -0.045, mouthOpen: 0, smile: 0.95, bobAmp: 0.025, bobSpeed: 0.8, tilt: 0.04, armL: 0.2, armR: 0.2, dots: 0 },
  sleeping: { eyeOpen: 0.06, lookX: 0, lookY: 0, mouthOpen: 0.25, smile: 0, bobAmp: 0.03, bobSpeed: 0.55, tilt: 0.16, armL: 0.15, armR: 0.15, dots: 0 },
};

const PALETTE = {
  light: { body: "#9fcfa7", outline: "#6f9f78", shadow: "#2c3a30", cheek: "#f4a7a3", ink: "#26332a", phones: "#5b8f68", cups: "#f2a6a1", sparkle: "#f0b84a" },
  dark: { body: "#86bf91", outline: "#4d7a57", shadow: "#000000", cheek: "#e8908c", ink: "#16201a", phones: "#d7efdb", cups: "#f2a6a1", sparkle: "#f3c969" },
};

function useToonGradient() {
  return useMemo(() => {
    const data = new Uint8Array([150, 150, 150, 255, 205, 205, 205, 255, 255, 255, 255, 255]);
    const texture = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.needsUpdate = true;
    return texture;
  }, []);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The body is a sphere scaled to this; face parts sit on its surface. */
const BODY: [number, number, number] = [1, 0.92, 0.95];
/** Extra bob while hovered (added to the mood's own). */
const HOVER_BOB_SPEED = 1.4;
const HOVER_BOB_AMP = 0.014;
/** Arm angles (rad) for raised arms and the hover wave; steeper ones vanish into the body. */
const ARM_UP = 1.05;
const ARM_WAVE = 0.92;
/** Arms held out for a hug after a rough check-in, and how long it lasts. */
const ARM_HUG = 0.8;
const COMFORT_SECS = 2.4;
/** Shoulder distance from the centre, and how far a raised arm slides out from it. */
const ARM_X = 0.88;
const ARM_SLIDE = 0.16;
const surfaceZ = (x: number, y: number) => BODY[2] * Math.sqrt(Math.max(0, 1 - x * x - (y / BODY[1]) ** 2));
/** Rotation that makes a flat part face outwards at (x, y) on the body. */
const facing = (x: number, y: number): [number, number, number] => {
  const z = surfaceZ(x, y);
  return [-Math.atan2(y, z), Math.atan2(x, z), 0];
};
/** Big, low-set eyes read as cute; they sit proud of the body so turning never buries them. */
const EYE = { x: 0.33, y: 0.08, r: 0.235, depth: 0.42, lift: 0.035 };
const PUPIL = { r: 0.132, reach: 0.08 };
const CHEEK = { x: 0.6, y: -0.17 };
const MOUTH = { y: -0.17 };
/** Where a pupil sits on the curved front of its eye white. */
const pupilZ = (x: number, y: number) =>
  EYE.r * EYE.depth * Math.sqrt(Math.max(0, 1 - (x / EYE.r) ** 2 - (y / (EYE.r * 1.12)) ** 2));
const SPARKS = 10;
/** Dizzy: how long it lasts (s), how many stars circle the head, and the orbit. */
const DIZZY = { secs: 2.6, stars: 5, rx: 0.9, rz: 0.55, y: 1.12 };

/** A soft five-pointed star, flat (it always faces the camera closely enough). */
function useStarGeometry() {
  return useMemo(() => {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.13 : 0.06;
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }, []);
}

function Blob({ mood, focus, celebration, pets, dark, reduced, hover, dizzy = 0, chomps = 0, comforts = 0, lookRef, outfit, trick }: BuddySceneProps) {
  const colors = dark ? PALETTE.dark : PALETTE.light;
  const gradient = useToonGradient();
  const starGeometry = useStarGeometry();

  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const eyes = useRef<THREE.Group[]>([]);
  const happyEyes = useRef<THREE.Mesh[]>([]);
  const pupils = useRef<THREE.Group[]>([]);
  const lids = useRef<THREE.Group[]>([]);
  const closedEyes = useRef<THREE.Mesh[]>([]);
  const mouthSmile = useRef<THREE.Mesh>(null);
  const mouthOpen = useRef<THREE.Mesh>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const dots = useRef<THREE.Mesh[]>([]);
  const sparks = useRef<THREE.Mesh[]>([]);
  const stars = useRef<THREE.Mesh[]>([]);
  const shadow = useRef<THREE.Mesh>(null);

  const pose = useRef<Pose>({ ...POSES[mood] });
  const pointer = useRef({ x: 0, y: 0 });
  const blink = useRef({ next: 2.5, until: 0 });
  const cheer = useRef({ at: -10, big: false });
  const pet = useRef(-10);
  const dizzyAt = useRef(-10);
  const chompAt = useRef(-10);
  const comfortAt = useRef(-10);
  const trickAt = useRef<{ id: string | null; at: number; level: number }>({ id: null, at: -10, level: 1 });
  const yaw = useRef(0);
  const clock = useRef(0);
  const hoverMix = useRef(0);
  const bobPhase = useRef(0);
  // Transitions: a stretch and yawn when waking up, a small "pop" on other mood changes.
  const wake = useRef(-10);
  const pop = useRef(-10);
  const lastMood = useRef(mood);
  // When the cursor rests, the buddy glances around on its own now and then.
  const pointerMovedAt = useRef(0);
  const glance = useRef({ next: 4, until: 0, dir: 1 });

  // Eyes follow the cursor anywhere on the page.
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointer.current = { x: (e.clientX / window.innerWidth) * 2 - 1, y: -((e.clientY / window.innerHeight) * 2 - 1) };
      pointerMovedAt.current = performance.now();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  useEffect(() => {
    if (celebration.n === 0) return;
    cheer.current = { at: clock.current, big: celebration.big };
    invalidate();
  }, [celebration.n, celebration.big]);

  useEffect(() => {
    if (pets === 0) return;
    pet.current = clock.current;
    invalidate();
  }, [pets]);

  const trickN = trick?.n ?? 0;
  useEffect(() => {
    if (!trick || trickN === 0) return;
    trickAt.current = { id: trick.id, at: clock.current, level: trick.level };
    invalidate();
  }, [trickN]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (chomps === 0) return;
    chompAt.current = clock.current;
    invalidate();
  }, [chomps]);

  useEffect(() => {
    if (comforts === 0) return;
    comfortAt.current = clock.current;
    invalidate();
  }, [comforts]);

  useEffect(() => {
    if (dizzy === 0) return;
    dizzyAt.current = clock.current;
    invalidate();
  }, [dizzy]);

  useEffect(() => {
    if (lastMood.current === mood) return;
    if (lastMood.current === "sleeping") wake.current = clock.current;
    else pop.current = clock.current;
    lastMood.current = mood;
  }, [mood]);

  useEffect(() => invalidate(), [mood, focus, dark, hover]);

  useFrame((_, delta) => {
    const dt = reduced ? 0 : Math.min(delta, 0.05);
    clock.current += dt;
    const look = lookRef?.current;
    if (look) {
      pointer.current = look;
      pointerMovedAt.current = performance.now();
    }
    // Hover eases in and out, so the wiggle starts and stops softly.
    hoverMix.current = lerp(hoverMix.current, hover && !reduced ? 1 : 0, reduced ? 1 : 1 - Math.exp(-dt * 8));
    const hv = hoverMix.current;
    const t = clock.current;
    const target = POSES[mood];
    const p = pose.current;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 6);
    for (const key of Object.keys(target) as (keyof Pose)[]) p[key] = lerp(p[key], target[key], k);

    // Reactions on top of the mood.
    const sinceCheer = t - cheer.current.at;
    const cheering = !reduced && sinceCheer < (cheer.current.big ? 1.8 : 1.1);
    const sincePet = t - pet.current;
    const petting = !reduced && sincePet < 1.2;
    const sinceWake = t - wake.current;
    const waking = !reduced && sinceWake < 1.3;
    const wakePhase = Math.min(1, sinceWake / 1.3);
    const sincePop = t - pop.current;
    // Tricks: how far along (0…1) and how showy (level 1–3).
    const tr = trickAt.current;
    const trickDur = tr.id === "spin" ? 0.7 + tr.level * 0.25 : tr.id === "jump" ? 0.85 + tr.level * 0.15 : 1.3;
    const sinceTrick = t - tr.at;
    const tricking = !reduced && tr.id !== null && sinceTrick < trickDur;
    const tp = tricking ? sinceTrick / trickDur : 0;
    const ease = tp < 0.5 ? 2 * tp * tp : 1 - (-2 * tp + 2) ** 2 / 2;
    const sinceChomp = t - chompAt.current;
    const chewing = !reduced && sinceChomp < 1.1;
    const sinceComfort = t - comfortAt.current;
    const comforting = !reduced && sinceComfort < COMFORT_SECS;
    // 0 → 1 → 0 over the hug: in slowly, hold, let go slowly.
    const hug = comforting ? Math.min(1, sinceComfort / 0.6) * Math.min(1, (COMFORT_SECS - sinceComfort) / 0.8) : 0;
    const sinceDizzy = t - dizzyAt.current;
    const dizzying = !reduced && sinceDizzy < DIZZY.secs;
    // 0 → 1 → 0: eases in fast, wears off slowly.
    const daze = dizzying ? Math.min(1, sinceDizzy / 0.25) * Math.min(1, (DIZZY.secs - sinceDizzy) / 0.9) : 0;

    // Body: bob, breathe, squash on hops and pets. The phase accumulates, so changing speed (hover,
    // mood) never makes the bob jump.
    bobPhase.current += dt * Math.PI * (p.bobSpeed + hv * HOVER_BOB_SPEED);
    const bobAmp = p.bobAmp + hv * HOVER_BOB_AMP;
    let y = Math.sin(bobPhase.current) * bobAmp;
    let sx = 1 + Math.sin(bobPhase.current + 1) * bobAmp * 0.6;
    let sy = 2 - sx;
    if (cheering) {
      const hops = cheer.current.big ? 2 : 1;
      const phase = Math.min(1, sinceCheer / (cheer.current.big ? 1.6 : 0.9));
      const hop = Math.abs(Math.sin(phase * Math.PI * hops));
      y += hop * (cheer.current.big ? 0.55 : 0.4);
      sy += hop * 0.08;
      sx -= hop * 0.05;
    }
    if (waking) {
      // Big stretch: tall and thin, then settle.
      const stretch = Math.sin(wakePhase * Math.PI);
      sy += stretch * 0.14;
      sx -= stretch * 0.07;
    }
    if (!reduced && sincePop < 0.4) {
      const squash = Math.sin((sincePop / 0.4) * Math.PI) * 0.06;
      sx += squash;
      sy -= squash;
    }
    if (hover && !reduced) {
      sx *= 1.04;
      sy *= 1.04;
    }
    if (petting) {
      const squish = Math.sin(Math.min(1, sincePet / 0.5) * Math.PI) * Math.exp(-sincePet * 2);
      sy -= squish * 0.22;
      sx += squish * 0.16;
    }
    if (comforting) {
      // A slow, deep breath together: a little smaller and rounder.
      const breath = Math.sin((sinceComfort / COMFORT_SECS) * Math.PI);
      sy -= breath * 0.06;
      sx += breath * 0.04;
    }
    if (dizzying) {
      // Wobbly: a slow sway in a circle, slightly squashed.
      sx += Math.sin(t * 7) * 0.03 * daze;
      sy -= Math.sin(t * 7) * 0.03 * daze;
    }
    let pitch = 0;
    if (tricking && tr.id === "jump") {
      const hop = Math.sin(tp * Math.PI);
      y += hop * (0.5 + tr.level * 0.3);
      sy += (tp < 0.15 || tp > 0.85 ? -0.12 : 0.06) * (1 - hop);
      // Level 3: a backflip at the top.
      if (tr.level >= 3) pitch = -ease * Math.PI * 2;
    }
    if (tricking && tr.id === "bow") pitch = Math.sin(tp * Math.PI) * (0.35 + tr.level * 0.12);
    if (body.current) {
      body.current.position.y = y;
      body.current.scale.set(sx, sy, sx);
      body.current.rotation.z = Math.sin(t * 0.7) * p.tilt * 0.6 + p.tilt * 0.5 + Math.sin(t * 4.2) * 0.22 * daze +
        (tricking && tr.id === "wave" ? Math.sin(t * 6) * 0.08 * (tr.level - 1) : 0);
      body.current.rotation.x = Math.cos(t * 4.2) * 0.1 * daze + pitch;
    }
    if (shadow.current) {
      // The shadow stays on the ground and shrinks while the buddy is in the air.
      const lift = Math.max(0, y);
      shadow.current.scale.set(sx * (1 - lift * 0.7), 1, 1 - lift * 0.7);
      (shadow.current.material as THREE.MeshBasicMaterial).opacity = (dark ? 0.4 : 0.16) * (1 - lift * 0.8);
    }
    if (root.current) {
      // Turn a little toward the cursor.
      yaw.current = lerp(yaw.current, pointer.current.x * 0.22, reduced ? 1 : 0.06);
      const spin = tricking && tr.id === "spin" ? ease * Math.PI * 2 * tr.level : 0;
      root.current.rotation.y = yaw.current + spin;
      root.current.rotation.x = lerp(root.current.rotation.x, -pointer.current.y * 0.07, reduced ? 1 : 0.06);
    }

    // Eyes: blink now and then, close when sleepy, ^^ when happy.
    if (t > blink.current.next) {
      blink.current.until = t + 0.12;
      blink.current.next = t + 2.5 + Math.random() * 3;
    }
    const blinking = !reduced && t < blink.current.until && p.eyeOpen > 0.3;
    const happy = (petting || cheering || chewing || (tricking && tr.level >= 2)) && !dizzying;
    const open = waking ? Math.min(p.eyeOpen, 0.1 + wakePhase * 1.2) : blinking ? 0.08 : p.eyeOpen;
    // Lids slide down over round eyes (squashing the eye would flatten the pupils).
    const lidAngle = -Math.PI / 2 + (1 - THREE.MathUtils.clamp(open, 0, 1)) * Math.PI * 0.98;
    // Fully shut (sleeping, mid-blink) reads best as a soft ‿ line.
    const shut = (!happy && open < 0.15) || (comforting && hug > 0.5 && !dizzying);
    for (const eye of eyes.current) if (eye) eye.visible = !happy && !shut;
    for (const arc of closedEyes.current) if (arc) arc.visible = shut;
    for (const lid of lids.current) {
      if (!lid) continue;
      lid.visible = open < 0.95;
      lid.rotation.x = lidAngle;
    }
    for (const arc of happyEyes.current) if (arc) arc.visible = happy;
    // Glance left or right when the cursor has been still for a while.
    const still = performance.now() - pointerMovedAt.current > 3000;
    if (t > glance.current.next) {
      glance.current = { next: t + 4 + Math.random() * 4, until: t + 0.9, dir: Math.random() < 0.5 ? -1 : 1 };
    }
    const glancing = still && !reduced && t < glance.current.until && (mood === "resting" || mood === "working");
    const lookX = glancing ? glance.current.dir : (p.lookX + pointer.current.x * 0.05) / 0.07;
    const lookY = (p.lookY + pointer.current.y * 0.04) / 0.07;
    // Keep the pupil inside the white: clamp the look direction to a circle.
    const len = Math.hypot(lookX, lookY);
    const s = len > 1 ? 1 / len : 1;
    const lx = lookX * s * PUPIL.reach;
    const ly = lookY * s * PUPIL.reach;
    pupils.current.forEach((pupil, i) => {
      if (!pupil) return;
      if (!dizzying) return pupil.position.set(lx, ly, pupilZ(lx, ly) - 0.012);
      // Eyes roll round and round, in opposite directions.
      const a = t * 9 * (i === 0 ? 1 : -1);
      const dx = lerp(lx, Math.cos(a) * PUPIL.reach, daze);
      const dy = lerp(ly, Math.sin(a) * PUPIL.reach, daze);
      pupil.position.set(dx, dy, pupilZ(dx, dy) - 0.012);
    });

    // Mouth: a smile, or an "o" that opens and closes while talking.
    const talking = p.mouthOpen > 0.6 ? 0.45 + Math.abs(Math.sin(t * 13)) * 0.55 : 1;
    const yawn = waking && wakePhase < 0.7 ? Math.sin((wakePhase / 0.7) * Math.PI) : 0;
    const o = chewing ? Math.abs(Math.sin(sinceChomp * 12)) * 0.8 * (1 - sinceChomp / 1.1) : happy ? 0 : dizzying ? Math.max(0.35 * daze, p.mouthOpen * talking) : Math.max(p.mouthOpen * talking, yawn);
    if (mouthOpen.current) {
      mouthOpen.current.visible = o > 0.08;
      mouthOpen.current.scale.set(0.8 + o * 0.3, Math.max(0.2, o), 1);
    }
    if (mouthSmile.current) {
      mouthSmile.current.visible = o <= 0.08;
      mouthSmile.current.scale.setScalar(happy ? 1.35 : 0.8 + p.smile * 0.4);
    }

    // Arms: a wiggle and a wave on hover, waving while talking, up when cheering or petted.
    // Raised arms stay below ~1.15 rad: the shoulder sits just inside the body, so steeper angles
    // swing the arm back into it and it disappears.
    const typing = Math.sin(t * 14) * 0.35 * hv;
    const wave = mood === "talking" ? Math.sin(t * 6) * 0.45 : 0;
    const up = cheering || petting ? ARM_UP : waking ? ARM_UP * Math.sin(wakePhase * Math.PI) : comforting ? ARM_HUG * hug : 0;
    const hi = hover && !cheering && !petting && !waking ? ARM_WAVE + Math.sin(t * 9) * 0.22 : 0;
    const waving = tricking && tr.id === "wave" ? ARM_UP * 0.9 + Math.sin(t * 11) * 0.3 : 0;
    const bowArm = tricking && tr.id === "bow" && tr.level >= 2 ? Math.sin(tp * Math.PI) * 0.9 : 0;
    const angleL = waving || up || bowArm || p.armL + typing + wave;
    const angleR = waving || up || hi || p.armR - typing;
    // Raised arms also slide out from the shoulder, so they clear the (rounder, higher) body edge.
    const out = (angle: number) => ARM_X + ARM_SLIDE * THREE.MathUtils.clamp((angle - 0.6) / (ARM_UP - 0.6), 0, 1);
    if (armL.current) {
      armL.current.rotation.z = -angleL;
      armL.current.position.x = -out(angleL);
    }
    if (armR.current) {
      armR.current.rotation.z = angleR;
      armR.current.position.x = out(angleR);
    }

    // Thought dots float up while thinking.
    dots.current.forEach((dot, i) => {
      if (!dot) return;
      const s = Math.max(0, p.dots) * (0.6 + 0.4 * Math.sin(t * 3 - i * 0.9));
      dot.scale.setScalar(s * (0.6 + i * 0.25));
      dot.position.y = 0.95 + i * 0.24 + Math.sin(t * 2 + i) * 0.03;
      dot.visible = s > 0.02;
    });

    // Stars circle the head while dizzy.
    stars.current.forEach((star, i) => {
      if (!star) return;
      star.visible = dizzying && daze > 0.02;
      if (!star.visible) return;
      const a = t * 3.2 + (i / DIZZY.stars) * Math.PI * 2;
      star.position.set(Math.cos(a) * DIZZY.rx, DIZZY.y + Math.sin(t * 4.2) * 0.06 + Math.sin(a) * 0.08, Math.sin(a) * DIZZY.rz);
      star.rotation.z = t * 5 + i;
      // Smaller behind the head, for a bit of depth.
      star.scale.setScalar(daze * (0.85 + Math.sin(a) * 0.2));
    });

    // Sparkles burst out on celebrations and pets.
    const burst = cheering
      ? sinceCheer
      : petting
        ? sincePet
        : chewing
          ? sinceChomp * 0.9
          : tricking && tr.level >= 3 && tp > 0.6
            ? (tp - 0.6) * trickDur
            : -1;
    sparks.current.forEach((spark, i) => {
      if (!spark) return;
      if (burst < 0) {
        spark.visible = false;
        return;
      }
      const angle = (i / SPARKS) * Math.PI * 2;
      const r = 0.9 + burst * (cheer.current.big ? 2.2 : 1.6);
      spark.visible = true;
      spark.position.set(Math.cos(angle) * r, 0.2 + Math.sin(angle) * r * 0.8, 0.3);
      spark.rotation.z = t * 4 + i;
      spark.scale.setScalar(Math.max(0, 1 - burst / 1.2) * (cheering && cheer.current.big ? 1.3 : 1));
    });
  });

  const toon = (color: string) => <meshToonMaterial color={color} gradientMap={gradient} />;
  const outline = <meshBasicMaterial color={colors.outline} side={THREE.BackSide} />;

  return (
    <group ref={root}>
      {/* Soft contact shadow */}
      <mesh ref={shadow} position={[0, -1.02, 0.1]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={-1}>
        <circleGeometry args={[0.72, 32]} />
        <meshBasicMaterial color={colors.shadow} transparent opacity={0.2} depthWrite={false} />
      </mesh>
      <group ref={body}>
        {/* Body with a soft toon outline (a slightly larger back-face shell) */}
        <mesh scale={BODY}>
          <sphereGeometry args={[1, 48, 32]} />
          {toon(colors.body)}
        </mesh>
        <mesh scale={[BODY[0] * 1.035, BODY[1] * 1.035, BODY[2] * 1.035]}>
          <sphereGeometry args={[1, 48, 32]} />
          {outline}
        </mesh>

        {/* Eyes */}
        {[-1, 1].map((side, i) => (
          <group
            key={side}
            position={[side * EYE.x, EYE.y, surfaceZ(EYE.x, EYE.y) + EYE.lift - EYE.r * EYE.depth * 0.5]}
            rotation={facing(side * EYE.x, EYE.y)}
          >
            <group
              ref={(g) => {
                if (g) eyes.current[i] = g;
              }}
            >
              <mesh scale={[1, 1.12, EYE.depth]}>
                <sphereGeometry args={[EYE.r, 32, 20]} />
                <meshBasicMaterial color="#ffffff" />
              </mesh>
              <group
                ref={(g) => {
                  if (g) pupils.current[i] = g;
                }}
              >
                <mesh scale={[1, 1.1, 0.18]}>
                  <sphereGeometry args={[PUPIL.r, 24, 16]} />
                  <meshBasicMaterial color={colors.ink} />
                </mesh>
                {/* two highlights: the big one makes the eyes sparkle */}
                <mesh position={[0.05, 0.06, 0.03]}>
                  <circleGeometry args={[0.05, 16]} />
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
                <mesh position={[-0.045, -0.055, 0.03]}>
                  <circleGeometry args={[0.022, 12]} />
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
              </group>
              {/* Eyelid: a body-coloured cap with a lash line that rotates down over the eye */}
              <group scale={[1.025, 1.12 * 1.025, EYE.depth * 1.3]}>
                <group
                  ref={(g) => {
                    if (g) lids.current[i] = g;
                  }}
                  rotation={[-Math.PI / 2, 0, 0]}
                  visible={false}
                >
                  <mesh>
                    <sphereGeometry args={[EYE.r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
                    <meshToonMaterial color={colors.body} gradientMap={gradient} side={THREE.DoubleSide} />
                  </mesh>
                  <mesh rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[EYE.r, 0.016, 8, 32, Math.PI]} />
                    <meshBasicMaterial color={colors.outline} />
                  </mesh>
                </group>
              </group>
            </group>
            {/* ‿ ‿ when shut */}
            <mesh
              ref={(m) => {
                if (m) closedEyes.current[i] = m;
              }}
              position={[0, 0.02, EYE.r * EYE.depth * 0.6]}
              rotation={[0, 0, Math.PI]}
              visible={false}
            >
              <torusGeometry args={[0.14, 0.03, 8, 24, Math.PI]} />
              <meshBasicMaterial color={colors.ink} />
            </mesh>
            {/* ^ ^ when happy */}
            <mesh
              ref={(m) => {
                if (m) happyEyes.current[i] = m;
              }}
              position={[0, -0.04, EYE.r * EYE.depth * 0.6]}
              visible={false}
            >
              <torusGeometry args={[0.13, 0.035, 8, 24, Math.PI]} />
              <meshBasicMaterial color={colors.ink} />
            </mesh>
          </group>
        ))}

        {/* Cheeks */}
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * CHEEK.x, CHEEK.y, surfaceZ(CHEEK.x, CHEEK.y) + 0.006]} rotation={facing(side * CHEEK.x, CHEEK.y)}>
            <circleGeometry args={[0.11, 24]} />
            <meshBasicMaterial color={colors.cheek} transparent opacity={0.7} />
          </mesh>
        ))}

        {/* Mouth */}
        <mesh ref={mouthSmile} position={[0, MOUTH.y, surfaceZ(0, MOUTH.y) + 0.005]} rotation={[facing(0, MOUTH.y)[0], 0, Math.PI]}>
          <torusGeometry args={[0.09, 0.022, 8, 20, Math.PI]} />
          <meshBasicMaterial color={colors.ink} />
        </mesh>
        <mesh ref={mouthOpen} position={[0, MOUTH.y - 0.02, surfaceZ(0, MOUTH.y - 0.02) + 0.006]} rotation={facing(0, MOUTH.y - 0.02)} visible={false}>
          <circleGeometry args={[0.07, 20]} />
          <meshBasicMaterial color={colors.ink} />
        </mesh>

        {/* Arms */}
        <group ref={armL} position={[-ARM_X, -0.22, 0.1]}>
          <mesh position={[-0.12, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.11, 0.18, 6, 12]} />
            {toon(colors.body)}
          </mesh>
          <mesh position={[-0.12, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.13, 0.18, 6, 12]} />
            {outline}
          </mesh>
        </group>
        <group ref={armR} position={[ARM_X, -0.22, 0.1]}>
          <mesh position={[0.12, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.11, 0.18, 6, 12]} />
            {toon(colors.body)}
          </mesh>
          <mesh position={[0.12, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.13, 0.18, 6, 12]} />
            {outline}
          </mesh>
        </group>

        {/* Feet */}
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 0.36, -0.86, 0.22]} scale={[1.2, 0.6, 1.4]}>
            <mesh>
              <sphereGeometry args={[0.15, 16, 12]} />
              {toon(colors.body)}
            </mesh>
            <mesh>
              <sphereGeometry args={[0.17, 16, 12]} />
              {outline}
            </mesh>
          </group>
        ))}

        {outfit && <Accessories outfit={outfit} toon={toon} />}

        {/* Headphones in focus mode */}
        {focus && (
          <group>
            <mesh position={[0, 0.05, 0]} rotation={[0, 0, 0]}>
              <torusGeometry args={[0.98, 0.055, 10, 40, Math.PI]} />
              {toon(colors.phones)}
            </mesh>
            {[-1, 1].map((side) => (
              <group key={side} position={[side * 0.98, 0.1, 0]} rotation={[0, 0, Math.PI / 2]}>
                <mesh>
                  <cylinderGeometry args={[0.25, 0.25, 0.2, 28]} />
                  {toon(colors.cups)}
                </mesh>
                <mesh position={[0, side * -0.11, 0]}>
                  <cylinderGeometry args={[0.17, 0.17, 0.04, 24]} />
                  {toon(colors.phones)}
                </mesh>
              </group>
            ))}
          </group>
        )}
      </group>

      {/* Thought dots */}
      {[0, 1, 2].map((i) => (
        <mesh
          key={i}
          position={[0.75 + i * 0.22, 1.05, 0.2]}
          ref={(m) => {
            if (m) dots.current[i] = m;
          }}
          visible={false}
        >
          <sphereGeometry args={[0.09, 14, 10]} />
          <meshBasicMaterial color={dark ? "#e8f2ea" : "#ffffff"} />
        </mesh>
      ))}

      {/* Dizzy stars */}
      {Array.from({ length: DIZZY.stars }, (_, i) => (
        <mesh
          key={i}
          geometry={starGeometry}
          ref={(m) => {
            if (m) stars.current[i] = m;
          }}
          visible={false}
        >
          <meshBasicMaterial color={i % 2 ? colors.sparkle : "#f4c542"} side={THREE.DoubleSide} />
        </mesh>
      ))}

      {/* Sparkles */}
      {Array.from({ length: SPARKS }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            if (m) sparks.current[i] = m;
          }}
          visible={false}
        >
          <octahedronGeometry args={[0.08, 0]} />
          <meshBasicMaterial color={i % 3 === 0 ? colors.cheek : colors.sparkle} />
        </mesh>
      ))}
    </group>
  );
}

/** Vertical field of view that frames Pebble in its box (camera 6.2 away). */
const FOV = 32;
/**
 * Extra canvas above the box, as a share of its height: hops, cheers and jump tricks rise above
 * the box instead of being cut off at its top edge. Pebble keeps its size and place in the box.
 */
const HEADROOM = 0.6;

/**
 * Frames the box exactly as a plain FOV camera would, but draws the area above it too: the frustum is
 * the top part of a taller, symmetric one (setViewOffset), so the perspective doesn't change.
 */
function HeadroomCamera() {
  const get = useThree((s) => s.get);
  const { width, height } = useThree((s) => s.size);
  useLayoutEffect(() => {
    if (!width || !height) return;
    const camera = get().camera as THREE.PerspectiveCamera;
    const box = height / (1 + HEADROOM);
    const full = box * (1 + 2 * HEADROOM);
    camera.fov = (2 * Math.atan((1 + 2 * HEADROOM) * Math.tan(((FOV / 2) * Math.PI) / 180)) * 180) / Math.PI;
    camera.aspect = width / full;
    camera.setViewOffset(width, full, 0, 0, width, height);
    camera.updateProjectionMatrix();
    invalidate();
  }, [get, width, height]);
  return null;
}

export default function BuddyScene(props: BuddySceneProps) {
  // Stop rendering while the tab is in the background.
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  return (
    // The canvas reaches above the box (HEADROOM), so it sits in a box-sized, positioned wrapper.
    <div className="pointer-events-none relative size-full" aria-hidden>
      <div className="absolute inset-x-0 bottom-0" style={{ top: `${-HEADROOM * 100}%` }}>
        <Canvas
          frameloop={!visible ? "never" : props.reduced ? "demand" : "always"}
          dpr={[1, 2]}
          camera={{ position: [0, 0.15, 6.2], fov: FOV, manual: true }}
          gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
          style={{ pointerEvents: "none" }}
        >
          <HeadroomCamera />
          <ambientLight intensity={1.1} />
          <directionalLight position={[2.5, 3, 4]} intensity={1.6} />
          <Blob {...props} />
        </Canvas>
      </div>
    </div>
  );
}
