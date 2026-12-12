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
      return (
        <group position={[0, 0.82, 0]} rotation={[0, 0, 0.12]}>
          <mesh>
            <cylinderGeometry args={[0.68, 0.68, 0.035, 40]} />
            {toon("#6c5ba7")}
          </mesh>
          <mesh position={[0, 0.48, 0]}>
            <coneGeometry args={[0.4, 0.95, 32]} />
            {toon("#6c5ba7")}
          </mesh>
          <mesh position={[0.12, 0.35, 0.33]} rotation={[0, 0.3, 0]}>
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
        <group position={[-0.46, 0.74, 0.42]} rotation={[-0.25, -0.5, 0.3]}>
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
    default:
      return null;
  }
}

function Neck({ id, toon }: { id: string; toon: Toon }) {
  switch (id) {
    case "bowTie":
      return (
        <group position={[0, -0.43, 0.87]} rotation={[-0.45, 0, 0]}>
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
