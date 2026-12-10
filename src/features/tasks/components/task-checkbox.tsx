"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/** Round checkbox with a small pop and a drawn check stroke. */
export function TaskCheckbox({
  checked,
  onToggle,
  label,
  className,
  size = "md",
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  className?: string;
  size?: "sm" | "md";
}) {
  const reduce = useReducedMotion();
  // A tiny burst of sparkles when you tick something off (not when it loads as done).
  const [burst, setBurst] = useState(0);

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        if (!checked && !reduce) setBurst((n) => n + 1);
        onToggle();
      }}
      className={cn(
        "group/check relative grid shrink-0 place-items-center rounded-full outline-none",
        // Generous tap target around a small visual circle.
        size === "md" ? "size-11 md:size-8" : "size-9 md:size-7",
        className,
      )}
    >
      <AnimatePresence>{burst > 0 && <Sparkles key={burst} onDone={() => setBurst(0)} />}</AnimatePresence>
      <motion.span
        initial={false}
        animate={checked ? { scale: [1, 1.18, 1] } : { scale: 1 }}
        transition={{ duration: 0.32, ease: "easeOut" }}
        className={cn(
          "grid place-items-center rounded-full border-[1.5px] transition-colors duration-200",
          size === "md" ? "size-[18px]" : "size-4",
          checked
            ? "border-primary bg-primary text-primary-foreground"
            : "border-muted-foreground/40 group-hover/check:border-primary group-hover/check:bg-accent group-focus-visible/check:ring-3 group-focus-visible/check:ring-ring/40",
        )}
      >
        <svg viewBox="0 0 16 16" fill="none" className="size-3" aria-hidden>
          <motion.path
            d="M3.5 8.5l3 3 6-6.5"
            stroke="currentColor"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
            transition={{ duration: 0.28, ease: "easeOut", delay: checked ? 0.06 : 0 }}
          />
        </svg>
      </motion.span>
    </button>
  );
}

const SPARKS = Array.from({ length: 7 }, (_, i) => {
  const angle = (i / 7) * Math.PI * 2 - Math.PI / 2;
  return { x: Math.cos(angle), y: Math.sin(angle), big: i % 2 === 0 };
});

function Sparkles({ onDone }: { onDone: () => void }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
      {SPARKS.map((s, i) => (
        <motion.span
          key={i}
          className={cn("absolute rounded-full", s.big ? "size-1.5 bg-primary" : "size-1 bg-chart-2")}
          initial={{ x: 0, y: 0, scale: 0.4, opacity: 1 }}
          animate={{ x: s.x * (s.big ? 16 : 12), y: s.y * (s.big ? 16 : 12), scale: [0.4, 1.1, 0], opacity: [1, 1, 0] }}
          transition={{ duration: 0.55, ease: "easeOut", delay: 0.04 }}
          onAnimationComplete={i === 0 ? onDone : undefined}
        />
      ))}
    </span>
  );
}
