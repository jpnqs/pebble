"use client";

import { motion } from "motion/react";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";

/** Large readable title plus one sentence. */
export function StepHeading({ title, body, className }: { title: React.ReactNode; body?: React.ReactNode; className?: string }) {
  return (
    <header className={cn("space-y-3 text-center", className)}>
      <h1 className="text-3xl font-semibold tracking-tight text-balance md:text-4xl">{title}</h1>
      {body && <p className="mx-auto max-w-md text-base text-pretty text-muted-foreground md:text-lg">{body}</p>}
    </header>
  );
}

/** A keycap shown next to an action (hidden on touch-sized screens). */
export function KeyCap({ children, className }: { children: React.ReactNode; className?: string }) {
  return <Kbd className={cn("hidden md:inline-flex", className)}>{children}</Kbd>;
}

/** A big, calm choice button with a key hint. */
export function OptionButton({
  keyHint,
  icon: Icon,
  children,
  onClick,
  tone = "default",
  active,
  className,
}: {
  keyHint?: string;
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  onClick: () => void;
  tone?: "default" | "quiet" | "primary";
  active?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group flex min-h-12 items-center gap-3 rounded-2xl border px-4 py-2.5 text-left text-sm font-medium transition-all outline-none focus-visible:ring-3 focus-visible:ring-ring/40 active:scale-[0.98] md:min-h-11",
        tone === "primary"
          ? "border-transparent bg-primary text-primary-foreground hover:bg-primary/90"
          : tone === "quiet"
            ? "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
            : "border-border/70 bg-card hover:border-primary/40 hover:bg-accent/50",
        active && "border-primary/60 bg-accent text-accent-foreground",
        className,
      )}
    >
      {Icon && <Icon className={cn("size-4 shrink-0", tone === "primary" ? "" : "text-muted-foreground group-hover:text-primary")} />}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {keyHint && <KeyCap className={tone === "primary" ? "bg-primary-foreground/20 text-primary-foreground" : ""}>{keyHint}</KeyCap>}
    </button>
  );
}

/** Soft card for the one item a step is about. */
export function FocusCard({ children, className, layoutKey }: { children: React.ReactNode; className?: string; layoutKey?: string }) {
  return (
    <motion.div
      key={layoutKey}
      initial={{ opacity: 0, y: 10, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
      className={cn("rounded-2xl border border-border/60 bg-card px-5 py-5 shadow-sm shadow-black/[0.03]", className)}
    >
      {children}
    </motion.div>
  );
}

/** Quiet count line ("3 of 8"). */
export function Counter({ children }: { children: React.ReactNode }) {
  return <p className="text-center text-xs font-medium tracking-wide text-muted-foreground uppercase">{children}</p>;
}

/** Selectable row used by "pick" steps (focus, reset, tomorrow). */
export function PickRow({
  index,
  selected,
  onToggle,
  children,
  meta,
  disabled,
}: {
  index: number;
  selected: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  meta?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      disabled={disabled && !selected}
      onClick={onToggle}
      className={cn(
        "flex min-h-12 w-full items-center gap-3 rounded-2xl border px-4 py-2.5 text-left transition-all outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-40",
        selected ? "border-primary/50 bg-accent text-accent-foreground" : "border-transparent hover:bg-muted/70",
      )}
    >
      <span
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded-full border-[1.5px] transition-colors",
          selected ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40",
        )}
      >
        <motion.svg viewBox="0 0 16 16" fill="none" className="size-3" initial={false} animate={{ opacity: selected ? 1 : 0 }}>
          <path d="M3.5 8.5l3 3 6-6.5" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
        </motion.svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{children}</span>
        {meta && <span className="block truncate text-xs text-muted-foreground">{meta}</span>}
      </span>
      {index < 9 && <KeyCap>{index + 1}</KeyCap>}
    </button>
  );
}

/** Number key 1–9 → index, or -1. */
export function digitIndex(e: KeyboardEvent) {
  return /^[1-9]$/.test(e.key) ? Number(e.key) - 1 : -1;
}
