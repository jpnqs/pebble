"use client";

import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";

import { cn } from "@/lib/utils";
import { CHECK_PATH, PEBBLE_PATH } from "./brand-paths";

const NAME = "Pebble";
const spring = { type: "spring", stiffness: 420, damping: 18 } as const;

/** Pebble mark: a smooth stone with a check. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7", className)}>
      <path d={PEBBLE_PATH} className="fill-primary" />
      <path
        d={CHECK_PATH}
        fill="none"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-primary-foreground"
      />
    </svg>
  );
}

/**
 * The logo with a little "got it done" moment: the pebble drops in and settles with a soft squash,
 * the check draws itself and the name slides in. It plays on page load and again on every click.
 */
export function Brand({ className }: { className?: string }) {
  const [run, setRun] = useState(0);
  // The start state is the same on the server and the client (the server can't know the user's motion
  // setting, so switching `initial` on it would break hydration); reduced motion only makes it instant.
  const reduce = useReducedMotion();
  const instant = { duration: 0 };

  return (
    <button
      type="button"
      aria-label={NAME}
      onClick={() => setRun((n) => n + 1)}
      className={cn(
        "inline-flex items-center gap-2 rounded-lg font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      <svg key={`mark-${run}`} viewBox="0 0 32 32" aria-hidden className="size-7 overflow-visible">
        <motion.path
          d={PEBBLE_PATH}
          className="fill-primary"
          // Squash from the bottom, where it lands.
          style={{ transformOrigin: "16px 27px", transformBox: "view-box" }}
          initial={{ y: -12, scaleX: 0.92, scaleY: 1.08, opacity: 0 }}
          animate={{ y: [null, 0, 0, 0], scaleX: [null, 1.12, 0.97, 1], scaleY: [null, 0.86, 1.03, 1], opacity: 1 }}
          transition={reduce ? instant : { duration: 0.55, times: [0, 0.42, 0.72, 1], ease: "easeOut", opacity: { duration: 0.12 } }}
        />
        <motion.path
          d={CHECK_PATH}
          fill="none"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-primary-foreground"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={
            reduce ? instant : { pathLength: { delay: 0.3, duration: 0.38, ease: [0.65, 0, 0.35, 1] }, opacity: { delay: 0.3, duration: 0.05 } }
          }
        />
      </svg>
      <span key={`name-${run}`} aria-hidden className="inline-flex overflow-hidden">
        {NAME.split("").map((char, i) => (
          <motion.span
            key={i}
            className="inline-block"
            initial={{ x: -10, y: 4, opacity: 0 }}
            animate={{ x: 0, y: 0, opacity: 1 }}
            transition={reduce ? instant : { ...spring, delay: 0.3 + i * 0.035 }}
          >
            {char}
          </motion.span>
        ))}
      </span>
    </button>
  );
}
