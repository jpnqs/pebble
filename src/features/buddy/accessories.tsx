"use client";

/**
 * What Pebble wears (Pebble Mode's wardrobe): hats, face and neck items built from a few primitives,
 * placed on the body so they move with it. Sizes are in body units (the body is ~1 wide).
 */
import type { ReactNode } from "react";
import * as THREE from "three";
import type { Outfit } from "@/features/pebble/lib/items";

type Toon = (color: string) => ReactNode;

const GOLD = "#f2c14e";
const EYE_Y = 0.08;
const EYE_X = 0.33;
const FACE_Z = 0.99;

const leafShape = new THREE.Shape();
leafShape.moveTo(0, 0);
leafShape.quadraticCurveTo(-0.22, 0.1, -0.2, 0.23);
leafShape.quadraticCurveTo(-0.17, 0.37, 0, 0.46);
leafShape.quadraticCurveTo(0.17, 0.37, 0.2, 0.23);
leafShape.quadraticCurveTo(0.22, 0.1, 0, 0);

const LEAF_COLORS = ["#76a866", "#8bbd70", "#6d9d5f"];
/** A wreath: leaves stand in a ring on the head (just outside the body at y≈0.74) and lean out a little. */
const LEAVES = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2;
  return { a, x: Math.sin(a) * 0.66, z: Math.cos(a) * 0.62, roll: i % 2 ? 0.1 : -0.1, color: LEAF_COLORS[i % 3] };
});

const MASK_HOLE = { x: 0.27, y: 0.3 };

/** One side of the hero mask (eye at the origin, pointing outwards along +x for side 1): a hole for the eye. */
function maskShape(side: 1 | -1) {
  const x = (v: number) => v * side;
  const shape = new THREE.Shape();
  shape.moveTo(x(-0.33), 0);
  shape.quadraticCurveTo(x(-0.34), 0.4, x(0.02), 0.4);
  shape.quadraticCurveTo(x(0.4), 0.38, x(0.58), 0.22);
  shape.quadraticCurveTo(x(0.46), -0.33, x(0.02), -0.36);
  shape.quadraticCurveTo(x(-0.32), -0.37, x(-0.33), 0);
  const hole = new THREE.Path();
  hole.absellipse(0, 0, MASK_HOLE.x, MASK_HOLE.y, 0, Math.PI * 2, side === -1);
  shape.holes.push(hole);
  return shape;
}

/** Body front (same ellipsoid as BODY in buddy-scene.tsx): z of the skin at x, y. */
const bodyZ = (x: number, y: number) => 0.95 * Math.sqrt(Math.max(0, 1 - x * x - (y / 0.92) ** 2));
const MASK_LIFT = 0.06;

/** Where a ray from the origin at `angle` leaves the (star-shaped) outline. */
function rayExit(points: THREE.Vector2[], angle: number) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let best = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    const ex = q.x - p.x;
    const ey = q.y - p.y;
    const det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-9) continue;
    const t = (p.x * ey - p.y * ex) / det;
    const u = (p.x * dy - p.y * dx) / det;
    if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);
  }
  return best;
}

const MASK_SEGMENTS = 72;
const MASK_RINGS = 6;

/**
 * The mask, bent onto the face: a finely subdivided ring around the eye hole whose vertices all sit a little
 * in front of the skin, so it never floats or cuts into the body (a plain flat shape would).
 */
function maskGeometry(side: 1 | -1) {
  const outline = maskShape(1).getPoints(64);
  const [hx, hy] = [MASK_HOLE.x, MASK_HOLE.y];
  const positions: number[] = [];
  for (let k = 0; k < MASK_SEGMENTS; k++) {
    const angle = (k / MASK_SEGMENTS) * Math.PI * 2;
    const rHole = (hx * hy) / Math.hypot(hy * Math.cos(angle), hx * Math.sin(angle));
    const rOut = rayExit(outline, angle);
    for (let j = 0; j <= MASK_RINGS; j++) {
      const r = rHole + ((rOut - rHole) * j) / MASK_RINGS;
      const x = side * (EYE_X + r * Math.cos(angle));
      const y = EYE_Y + r * Math.sin(angle);
      positions.push(x, y, bodyZ(x, y) + MASK_LIFT);
    }
  }
  const index: number[] = [];
  const row = MASK_RINGS + 1;
  for (let k = 0; k < MASK_SEGMENTS; k++) {
    const k2 = (k + 1) % MASK_SEGMENTS;
    for (let j = 0; j < MASK_RINGS; j++) {
      const a = k * row + j;
      const b = k2 * row + j;
      const c = k2 * row + j + 1;
      const d = k * row + j + 1;
      // angle runs counter-clockwise for side 1; mirroring flips the winding
      if (side === 1) index.push(a, d, b, b, d, c);
      else index.push(a, b, d, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}
/** The flower lies flat on the head: placed on the skin and turned along its normal, so it can't sink in. */
const FLOWER = (() => {
  const [x, y] = [-0.55, 0.62];
  const z = bodyZ(x, y);
  const normal = new THREE.Vector3(x, y / 0.92 ** 2, z / 0.95 ** 2).normalize();
  const at = new THREE.Vector3(x, y, z).addScaledVector(normal, 0.045);
  const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal));
  return { at: [at.x, at.y, at.z] as [number, number, number], turn: [turn.x, turn.y, turn.z] as [number, number, number] };
})();

const MASK_GEOMETRY = { [-1]: maskGeometry(-1), 1: maskGeometry(1) } as const;

function Hat({ id, toon }: { id: string; toon: Toon }) {
  switch (id) {
    case "partyHat":
      return (
        <group position={[0.14, 1.12, 0.02]} rotation={[0, 0, -0.22]}>
          <mesh>
            <coneGeometry args={[0.3, 0.6, 28]} />
            {toon("#f28fb0")}
          </mesh>
          {[-0.12, 0.06].map((y) => (
            <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.3 * (0.5 - y / 0.6) + 0.005, 0.018, 6, 28]} />
              {toon("#fff3b0")}
            </mesh>
          ))}
          <mesh position={[0, 0.33, 0]}>
            <sphereGeometry args={[0.07, 14, 10]} />
            {toon("#f7d154")}
          </mesh>
        </group>
      );
    case "beanie":
      return (
        <group>
          <mesh position={[0, 0.45, 0]} scale={[1, 0.7, 0.95]}>
            <sphereGeometry args={[0.87, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
            {toon("#e76f6f")}
          </mesh>
          <mesh position={[0, 0.47, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.95, 1]}>
            <torusGeometry args={[0.86, 0.075, 10, 40]} />
            {toon("#f3f0e8")}
          </mesh>
          <mesh position={[0, 1.08, 0]}>
            <sphereGeometry args={[0.13, 16, 12]} />
            {toon("#f3f0e8")}
          </mesh>
        </group>
      );
    case "wizardHat":
      // The brim slopes down over the head (an open frustum) so the dome never pokes through it.
      return (
        <group position={[0, 0.94, 0]} rotation={[0, 0, 0.08]}>
          <mesh position={[0, -0.11, 0]}>
            <cylinderGeometry args={[0.4, 0.7, 0.22, 40, 1, true]} />
            <meshToonMaterial color="#6c5ba7" side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0.475, 0]}>
            <coneGeometry args={[0.4, 0.95, 32]} />
            {toon("#6c5ba7")}
          </mesh>
          <mesh position={[0.1, 0.3, 0.26]} rotation={[0, 0.3, 0]}>
            <octahedronGeometry args={[0.07, 0]} />
            {toon(GOLD)}
          </mesh>
        </group>
      );
    case "crown":
      return (
        <group position={[0, 0.9, 0]}>
          <mesh>
            <cylinderGeometry args={[0.36, 0.33, 0.2, 32, 1, true]} />
            <meshToonMaterial color={GOLD} side={THREE.DoubleSide} />
          </mesh>
          {Array.from({ length: 5 }, (_, i) => {
            const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
            return (
              <mesh key={i} position={[Math.cos(a) * 0.35, 0.17, Math.sin(a) * 0.35]}>
                <coneGeometry args={[0.07, 0.16, 8]} />
                {toon(GOLD)}
              </mesh>
            );
          })}
          <mesh position={[0, 0, 0.35]}>
            <sphereGeometry args={[0.045, 12, 8]} />
            {toon("#e8607a")}
          </mesh>
        </group>
      );
    case "flower":
      return (
        <group position={FLOWER.at} rotation={FLOWER.turn} scale={1.2}>
          <group rotation={[0, 0, 0.3]}>
          {Array.from({ length: 5 }, (_, i) => {
            const a = (i / 5) * Math.PI * 2;
            return (
              <mesh key={i} position={[Math.cos(a) * 0.11, Math.sin(a) * 0.11, 0]}>
                <circleGeometry args={[0.085, 16]} />
                <meshBasicMaterial color="#fbe3ec" side={THREE.DoubleSide} />
              </mesh>
            );
          })}
          <mesh position={[0, 0, 0.02]}>
            <sphereGeometry args={[0.065, 12, 8]} />
            {toon("#f7d154")}
          </mesh>
          </group>
        </group>
      );
    case "leafCrown":
      return (
        <group>
          {LEAVES.map((leaf, i) => (
            <group key={i} position={[leaf.x, 0.7, leaf.z]} rotation={[0, leaf.a, 0]}>
              <group rotation={[0.5, 0, leaf.roll]} scale={1.1}>
                <mesh>
                  <shapeGeometry args={[leafShape]} />
                  {toon(leaf.color)}
                </mesh>
                <mesh position={[0, 0.22, 0.012]}>
                  <boxGeometry args={[0.009, 0.32, 0.008]} />
                  {toon("#c8dda0")}
                </mesh>
              </group>
            </group>
          ))}
        </group>
      );
    case "headphones":
      // The band arcs over the head; the cups sit on the sides, half sunk into the body, facing out.
      return (
        <group>
          <mesh position={[0, 0.1, 0]} scale={[1, 0.86, 1]}>
            <torusGeometry args={[1, 0.07, 10, 48, Math.PI]} />
            {toon("#6c5ba7")}
          </mesh>
          {[-1, 1].map((side) => (
            <group key={side} position={[side * 1.0, 0.1, 0]} rotation={[0, 0, Math.PI / 2]}>
              <mesh>
                <cylinderGeometry args={[0.24, 0.24, 0.26, 28]} />
                {toon("#6c5ba7")}
              </mesh>
              <mesh position={[0, -side * 0.135, 0]}>
                <cylinderGeometry args={[0.17, 0.17, 0.02, 28]} />
                {toon("#f4c6d3")}
              </mesh>
              <mesh position={[0, -side * 0.15, 0]}>
                <cylinderGeometry args={[0.08, 0.08, 0.02, 20]} />
                {toon("#e58aa5")}
              </mesh>
            </group>
          ))}
        </group>
      );
    default:
      return null;
  }
}

function Face({ id, toon }: { id: string; toon: Toon }) {
  const ring = (x: number, color: string, tube = 0.026) => (
    <mesh key={x} position={[x, EYE_Y, FACE_Z]} rotation={[0, x * 0.9, 0]}>
      <torusGeometry args={[0.27, tube, 8, 32]} />
      {toon(color)}
    </mesh>
  );
  switch (id) {
    case "roundGlasses":
      return (
        <group>
          {ring(-EYE_X, "#3b3f46")}
          {ring(EYE_X, "#3b3f46")}
          <mesh position={[0, EYE_Y + 0.04, FACE_Z + 0.04]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.018, 0.018, 0.14, 8]} />
            {toon("#3b3f46")}
          </mesh>
        </group>
      );
    case "sunglasses":
      return (
        <group>
          {[-EYE_X, EYE_X].map((x) => (
            <group key={x} position={[x, EYE_Y, FACE_Z + 0.02]} rotation={[0, x * 0.9, 0]}>
              <mesh>
                <circleGeometry args={[0.28, 32]} />
                <meshBasicMaterial color="#1d2127" transparent opacity={0.92} />
              </mesh>
              <mesh position={[-0.09, 0.09, 0.005]}>
                <circleGeometry args={[0.05, 12]} />
                <meshBasicMaterial color="#ffffff" transparent opacity={0.5} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, EYE_Y + 0.06, FACE_Z + 0.05]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.02, 0.02, 0.16, 8]} />
            {toon("#1d2127")}
          </mesh>
        </group>
      );
    case "monocle":
      return ring(EYE_X, GOLD, 0.03);
    case "heroMask":
      // A solid mask with a hole around each eye and a bridge, so it never reads as glasses.
      return (
        <group>
          {([-1, 1] as const).map((side) => (
            <mesh key={side}>
              <primitive object={MASK_GEOMETRY[side]} attach="geometry" />
              {toon("#c94f63")}
            </mesh>
          ))}
          <mesh position={[0, EYE_Y + 0.03, bodyZ(0, EYE_Y + 0.03) + MASK_LIFT]}>
            <boxGeometry args={[0.24, 0.17, 0.03]} />
            {toon("#c94f63")}
          </mesh>
        </group>
      );
    default:
      return null;
  }
}

function Neck({ id, toon }: { id: string; toon: Toon }) {
  switch (id) {
    case "bowTie":
      return (
        <group position={[0, -0.43, 0.87]} rotation={[0.45, 0, 0]}>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.11, 0, 0]} rotation={[0, 0, side * Math.PI / 2]}>
              <coneGeometry args={[0.1, 0.2, 4]} />
              {toon("#d9534f")}
            </mesh>
          ))}
          <mesh>
            <sphereGeometry args={[0.055, 12, 8]} />
            {toon("#b8403c")}
          </mesh>
        </group>
      );
    case "scarf":
      return (
        <group>
          <mesh position={[0, -0.34, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.95, 1]}>
            <torusGeometry args={[0.93, 0.09, 12, 48]} />
            {toon("#4f8fc6")}
          </mesh>
          <mesh position={[0.32, -0.56, 0.86]} rotation={[0.35, 0, 0.15]}>
            <boxGeometry args={[0.16, 0.36, 0.06]} />
            {toon("#4f8fc6")}
          </mesh>
        </group>
      );
    case "bell":
      return (
        <group>
          <mesh position={[0, -0.4, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.95, 1]}>
            <torusGeometry args={[0.9, 0.03, 8, 48]} />
            {toon("#d9534f")}
          </mesh>
          <mesh position={[0, -0.5, 0.88]}>
            <sphereGeometry args={[0.09, 16, 12]} />
            {toon(GOLD)}
          </mesh>
        </group>
      );
    case "snowflakePendant":
      // A cord at the bell's height and a big, icy snowflake that still reads on the small corner Pebble.
      return (
        <group>
          <mesh position={[0, -0.4, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.95, 1]}>
            <torusGeometry args={[0.9, 0.032, 8, 48]} />
            {toon("#2f6f9f")}
          </mesh>
          <group position={[0, -0.56, 0.9]} rotation={[0.3, 0, 0]} scale={1.7}>
            {[0, Math.PI / 3, (Math.PI * 2) / 3].map((angle) => (
              <mesh key={angle} rotation={[0, 0, angle]}>
                <boxGeometry args={[0.05, 0.26, 0.04]} />
                {toon("#46a6dc")}
              </mesh>
            ))}
            {Array.from({ length: 6 }, (_, i) => (
              <group key={i} rotation={[0, 0, (i * Math.PI) / 3]}>
                {[-1, 1].map((side) => (
                  <mesh key={side} position={[side * 0.025, 0.1, 0.004]} rotation={[0, 0, side * -0.7]}>
                    <boxGeometry args={[0.032, 0.075, 0.035]} />
                    {toon("#46a6dc")}
                  </mesh>
                ))}
              </group>
            ))}
            <mesh position={[0, 0, 0.02]}>
              <sphereGeometry args={[0.045, 12, 8]} />
              {toon("#ffffff")}
            </mesh>
          </group>
        </group>
      );
    default:
      return null;
  }
}

export function Accessories({ outfit, toon }: { outfit: Outfit; toon: Toon }) {
  return (
    <>
      {outfit.hat && <Hat id={outfit.hat} toon={toon} />}
      {outfit.face && <Face id={outfit.face} toon={toon} />}
      {outfit.neck && <Neck id={outfit.neck} toon={toon} />}
    </>
  );
}
