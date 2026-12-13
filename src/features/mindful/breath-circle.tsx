"use client";

import { motion, useReducedMotion } from "motion/react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { lungsAfter, phaseAt, type BreathPattern, type PhaseAt } from "./lib/breath";

const FULL = 1;
const EMPTY = 0.62;

/**
 * A softly growing and shrinking circle that paces a breath, with the phase in words.
 * Used by the Breathe routine and the Reset routine's first step. Reduced motion fades instead.
 */
export function BreathCircle({ pattern, className }: { pattern: BreathPattern; className?: string }) {
  const t = useTranslations("mindful.breath.phases");
  const reduceMotion = useReducedMotion();
  const [at, setAt] = useState<PhaseAt>(() => phaseAt(pattern, 0));

  // One timer per phase, re-reading the clock each time so the rhythm never drifts.
  useEffect(() => {
    const start = performance.now();
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      const next = phaseAt(pattern, performance.now() - start);
      setAt(next);
      timer = setTimeout(step, next.remainingMs + 15);
    };
    step();
    return () => clearTimeout(timer);
  }, [pattern]);

  const full = lungsAfter(at.phase) === "full";
  const transition = { duration: at.phaseMs / 1000, ease: "easeInOut" as const };

  return (
    <div className={className ?? "relative grid size-44 place-items-center"} aria-live="polite">
      <motion.span
        className="absolute inset-0 rounded-full bg-accent"
        initial={reduceMotion ? { opacity: 0.6 } : { scale: EMPTY }}
        animate={reduceMotion ? { opacity: full ? 1 : 0.6 } : { scale: full ? FULL : EMPTY }}
        transition={transition}
      />
      <motion.span
        className="absolute inset-8 rounded-full bg-primary/15"
        initial={reduceMotion ? {} : { scale: 0.7 }}
        animate={reduceMotion ? {} : { scale: full ? 1 : 0.7 }}
        transition={transition}
      />
      <motion.span
        key={`${at.cycle}-${at.phase}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8 }}
        className="relative text-sm font-medium text-accent-foreground"
      >
        {t(at.phase)}
      </motion.span>
    </div>
  );
}
