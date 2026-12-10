"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { projectColor } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { PROJECT_COLORS, type ProjectColorName } from "../lib/colors";

/** A row of color swatches (radio group, arrow keys move between colors). */
export function ColorSwatches({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (color: ProjectColorName) => void;
  className?: string;
}) {
  const t = useTranslations("projects.color");
  const index = Math.max(0, PROJECT_COLORS.indexOf(value as ProjectColorName));

  function onKeyDown(e: React.KeyboardEvent) {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const next = PROJECT_COLORS[(index + step + PROJECT_COLORS.length) % PROJECT_COLORS.length]!;
    onChange(next);
    const group = e.currentTarget as HTMLElement;
    requestAnimationFrame(() => group.querySelector<HTMLElement>(`[data-color="${next}"]`)?.focus());
  }

  return (
    <div role="radiogroup" aria-label={t("label")} onKeyDown={onKeyDown} className={cn("flex flex-wrap gap-1.5", className)}>
      {PROJECT_COLORS.map((c, i) => {
        const selected = i === index;
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={t(c)}
            title={t(c)}
            data-color={c}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(c)}
            className={cn(
              "grid size-7 place-items-center rounded-full outline-none transition-transform hover:scale-110 focus-visible:ring-3 focus-visible:ring-ring/50 md:size-6",
              selected && "ring-2 ring-foreground/20 ring-offset-2 ring-offset-background",
            )}
            style={{ backgroundColor: projectColor(c) }}
          >
            {selected && <Check className="size-3.5 text-white" strokeWidth={3} />}
          </button>
        );
      })}
    </div>
  );
}
