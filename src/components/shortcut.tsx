"use client";

import { Fragment } from "react";
import { Kbd } from "@/components/ui/kbd";
import { useIsMac } from "@/lib/keyboard/use-hotkeys";
import { cn } from "@/lib/utils";

const LABELS: Record<string, [mac: string, other: string]> = {
  mod: ["⌘", "Ctrl"],
  shift: ["⇧", "Shift"],
  alt: ["⌥", "Alt"],
  enter: ["↵", "Enter"],
  escape: ["Esc", "Esc"],
  delete: ["⌦", "Del"],
};

/** Renders a hotkey combo (same syntax as `useHotkeys`) as keycaps. */
export function Shortcut({ keys, className }: { keys: string; className?: string }) {
  const mac = useIsMac();
  const steps = keys.split(" ");
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      {steps.map((step, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="text-xs text-muted-foreground">·</span>}
          {(step === "+" ? ["+"] : step.split("+")).map((k) => (
            <Kbd key={k}>{LABELS[k]?.[mac ? 0 : 1] ?? k.toUpperCase()}</Kbd>
          ))}
        </Fragment>
      ))}
    </span>
  );
}
