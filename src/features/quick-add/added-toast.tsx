"use client";

import { Check } from "lucide-react";
import { motion } from "motion/react";
import type { Placement } from "@/lib/tasks/placement";

/** Route of the view a placement shows up in (for the toast's "Open"). */
export function placeHref(p: Placement) {
  switch (p.kind) {
    case "inbox":
      return "/inbox";
    case "today":
      return "/today";
    case "someday":
      return "/someday";
    case "anytime":
      return "/projects";
    default:
      return "/week";
  }
}

/** "Added to Today" toast with a gentle pop, Undo and Open. Rendered via `toast.custom`. */
export function AddedToast({
  message,
  undoLabel,
  openLabel,
  onUndo,
  onOpen,
}: {
  message: string;
  undoLabel: string;
  openLabel: string;
  onUndo: () => void;
  onOpen: () => void;
}) {
  return (
    <div className="flex w-[var(--width,356px)] max-w-[calc(100vw-2rem)] items-center gap-3 rounded-xl border bg-popover px-4 py-3 text-sm text-popover-foreground shadow-lg">
      <motion.span
        initial={{ scale: 0 }}
        animate={{ scale: [0, 1.25, 1] }}
        transition={{ duration: 0.4, ease: "easeOut" }}
        className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
      >
        <Check className="size-3" strokeWidth={3} />
      </motion.span>
      <span className="min-w-0 flex-1 truncate">{message}</span>
      <button type="button" onClick={onUndo} className="rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground">
        {undoLabel}
      </button>
      <button type="button" onClick={onOpen} className="rounded-md px-1.5 py-0.5 text-xs font-medium text-primary hover:bg-primary/10">
        {openLabel}
      </button>
    </div>
  );
}
