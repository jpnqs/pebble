"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { isIOS } from "@/lib/speech/transcript";
import { createShakeDetector } from "./shake";

/**
 * Shake your phone and Pebble gets dizzy. Motion data comes from `devicemotion`; iOS only sends it
 * after the user allows it (`DeviceMotionEvent.requestPermission`, which must run in a tap), so there
 * it starts switched off and Settings asks. Per device.
 */

type MotionPermission = { requestPermission?: () => Promise<"granted" | "denied"> };
const Motion = () => (typeof DeviceMotionEvent === "undefined" ? null : (DeviceMotionEvent as unknown as MotionPermission));

/** A phone or tablet that reports motion. */
export function motionAvailable() {
  return typeof window !== "undefined" && Motion() !== null && matchMedia("(pointer: coarse)").matches;
}

/** Whether the browser can ask for motion access (iOS must; some others offer it and say yes at once). */
const canAskPermission = () => typeof Motion()?.requestPermission === "function";
/** iOS: no motion data until the user allows it, from a tap. */
export const motionNeedsPermission = () => canAskPermission() && isIOS();

const KEY = "pebble:buddy-shake";
const listeners = new Set<() => void>();

function readEnabled() {
  try {
    const v = localStorage.getItem(KEY);
    if (v) return v === "on";
  } catch {}
  return motionAvailable() && !motionNeedsPermission();
}

function store(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {}
  for (const l of listeners) l();
}

export function useShakeEnabled() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    readEnabled,
    () => false,
  );
}

/** Turns shaking on or off; on iOS, turning it on asks for motion access (call it from a tap). */
export async function setShakeEnabled(on: boolean): Promise<boolean> {
  if (on && canAskPermission()) {
    const answer = await Motion()!.requestPermission!().catch(() => "denied" as const);
    if (answer !== "granted") {
      store(false);
      return false;
    }
  }
  store(on);
  return true;
}

/**
 * iOS may forget the OK between visits; asking again from a tap on Pebble renews it without a prompt
 * when it was given before. Does nothing elsewhere.
 */
export function renewMotionPermission() {
  if (motionNeedsPermission() && readEnabled()) void Motion()!.requestPermission!().catch(() => {});
}

/** Calls `onShake` when the phone is shaken (while enabled). */
export function useShake(onShake: () => void) {
  const enabled = useShakeEnabled();
  const handler = useRef(onShake);
  useEffect(() => {
    handler.current = onShake;
  });
  useEffect(() => {
    if (!enabled || !motionAvailable()) return;
    const detect = createShakeDetector();
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (a?.x == null || a.y == null || a.z == null) return;
      if (detect({ x: a.x, y: a.y, z: a.z, t: e.timeStamp })) handler.current();
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, [enabled]);
}
