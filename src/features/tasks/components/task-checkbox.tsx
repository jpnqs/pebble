"use client";

import { motion } from "motion/react";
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
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        "group/check relative grid shrink-0 place-items-center rounded-full outline-none",
        // Generous tap target around a small visual circle.
        size === "md" ? "size-11 md:size-8" : "size-9 md:size-7",
        className,
      )}
    >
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
