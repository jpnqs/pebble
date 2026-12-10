"use client";

import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";

import { cn } from "@/lib/utils";

const NAME = "Taskify";
const spring = { type: "spring", stiffness: 420, damping: 18 } as const;

/** Taskify mark: a soft rounded square with a check. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7", className)}>
      <rect width="32" height="32" rx="9" className="fill-primary" />
      <path
        d="M10 16.5l4 4 8-9"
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
 * The logo with a little "got it done" moment: the box pops in, the check draws
 * itself and the name slides in. It plays on page load and again on every click.
 */
export function Brand({ className }: { className?: string }) {
  const [run, setRun] = useState(0);
  const reduce = useReducedMotion();
  const animate = !reduce;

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
        <motion.rect
          width="32"
          height="32"
          rx="9"
          className="fill-primary"
          style={{ transformOrigin: "16px 16px", transformBox: "view-box" }}
          initial={animate ? { scale: 0.55, rotate: -14 } : false}
          animate={{ scale: [null, 1.08, 1], rotate: 0 }}
          transition={{ scale: { duration: 0.45, times: [0, 0.6, 1] }, rotate: spring }}
        />
        <motion.path
          d="M10 16.5l4 4 8-9"
          fill="none"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-primary-foreground"
          initial={animate ? { pathLength: 0, opacity: 0 } : false}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ pathLength: { delay: 0.18, duration: 0.38, ease: [0.65, 0, 0.35, 1] }, opacity: { delay: 0.18, duration: 0.05 } }}
        />
      </svg>
      <span key={`name-${run}`} aria-hidden className="inline-flex overflow-hidden">
        {NAME.split("").map((char, i) => (
          <motion.span
            key={i}
            className="inline-block"
            initial={animate ? { x: -10, y: 4, opacity: 0 } : false}
            animate={{ x: 0, y: 0, opacity: 1 }}
            transition={{ ...spring, delay: 0.3 + i * 0.035 }}
          >
            {char}
          </motion.span>
        ))}
      </span>
    </button>
  );
}
