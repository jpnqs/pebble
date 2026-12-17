"use client";

import { motion, useReducedMotion } from "motion/react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { MOOD_KEYS, MOOD_LEVELS, type MoodLevel } from "./lib/mood";

/** Mouth curve per level: how far the middle of the mouth dips (+) or rises (−). */
const MOUTH: Record<MoodLevel, number> = { 1: -5, 2: -2.5, 3: 0, 4: 3.5, 5: 6 };

/** A small Pebble face: round, two eyes and a mouth that frowns, rests or smiles. */
export function MoodFace({ level, className }: { level: MoodLevel; className?: string }) {
  const dip = MOUTH[level];
  const y = level <= 2 ? 25 : 23;
  return (
    <svg viewBox="0 0 40 40" aria-hidden className={cn("size-full", className)}>
      <circle cx="20" cy="20" r="18" className="fill-current opacity-15" />
      <circle cx="20" cy="20" r="18" fill="none" strokeWidth="1.5" className="stroke-current opacity-40" />
      {level === 1 ? (
        // Rough: eyes squeezed into tired little lines.
        <g strokeWidth="2" strokeLinecap="round" className="stroke-current" fill="none">
          <path d="M11.5 16.5 L16 17.5" />
          <path d="M28.5 16.5 L24 17.5" />
        </g>
      ) : level === 5 ? (
        // Great: happy ^ ^ eyes.
        <g strokeWidth="2" strokeLinecap="round" className="stroke-current" fill="none">
          <path d="M11.5 18 Q14 14.5 16.5 18" />
          <path d="M23.5 18 Q26 14.5 28.5 18" />
        </g>
      ) : (
        <g className="fill-current">
          <circle cx="14" cy="17" r="2" />
          <circle cx="26" cy="17" r="2" />
        </g>
      )}
      <path
        d={`M13 ${y} Q20 ${y + dip} 27 ${y}`}
        strokeWidth="2"
        strokeLinecap="round"
        fill={level === 5 ? "currentColor" : "none"}
        className="stroke-current"
      />
    </svg>
  );
}

/** Colour per level, from theme tokens only: quieter for rough days, warmer for good ones. */
const TONE: Record<MoodLevel, string> = {
  1: "text-muted-foreground",
  2: "text-muted-foreground",
  3: "text-foreground/70",
  4: "text-primary",
  5: "text-primary",
};

/**
 * The five faces as a radio group with one tab stop: arrows move between faces, Enter/Space (or a tap)
 * picks one. Picking saves and makes Pebble react, so arrows only move focus. 1–5 is bound by the caller.
 */
export function MoodFaces({
  value,
  onChange,
  size = "md",
  className,
}: {
  value: MoodLevel | null;
  onChange: (level: MoodLevel) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  const t = useTranslations("mood");
  const reduced = useReducedMotion() ?? false;

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const home = e.key === "Home" ? 0 : e.key === "End" ? MOOD_LEVELS.length - 1 : null;
    if (step === undefined && home === null) return;
    const radios = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]")];
    const i = radios.indexOf(document.activeElement as HTMLButtonElement);
    const next = home ?? (i < 0 ? 0 : (i + step! + radios.length) % radios.length);
    e.preventDefault();
    e.stopPropagation();
    radios[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={t("question")}
      onKeyDown={onKeyDown}
      className={cn("flex items-start justify-center gap-1 sm:gap-2", className)}
    >
      {MOOD_LEVELS.map((level) => {
        const selected = value === level;
        const tabbable = value === null ? level === 3 : selected;
        const label = t(`levels.${MOOD_KEYS[level]}`);
        return (
          <button
            key={level}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={label}
            tabIndex={tabbable ? 0 : -1}
            onClick={() => onChange(level)}
            className={cn(
              "group flex flex-col items-center gap-1 rounded-xl px-1.5 py-1.5 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/40",
              selected ? "bg-accent" : "hover:bg-accent/60",
            )}
          >
            <motion.span
              initial={false}
              animate={{ scale: selected ? 1.12 : 1, opacity: value === null || selected ? 1 : 0.55 }}
              // Always set (same markup on server and client); the button is the tab stop, not the face.
              whileTap={{ scale: reduced ? 1 : 0.92 }}
              tabIndex={-1}
              transition={reduced ? { duration: 0 } : undefined}
              className={cn("block", size === "sm" ? "size-9" : "size-11 sm:size-12", TONE[level])}
            >
              <MoodFace level={level} />
            </motion.span>
            <span className={cn("text-xs", selected ? "font-medium text-foreground" : "text-muted-foreground")}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
