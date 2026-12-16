"use client";

import { Lock, Star, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { PebbleView } from "./lib/progress";
import { TRICK_STEPS, TRICKS, trickLevel, type TrickId } from "./lib/tricks";

/** What Pebble knows: each trick's gesture, level (three stars) and practice to the next level. */
export function TricksPanel({ progress, onDo, onClose }: { progress: PebbleView; onDo: (id: TrickId) => void; onClose: () => void }) {
  const t = useTranslations("pebble.tricks");
  return (
    <div
      role="dialog"
      aria-label={t("title")}
      className="absolute inset-x-2 bottom-2 z-20 mx-auto max-h-[60dvh] max-w-xl overflow-y-auto rounded-2xl border bg-background/95 p-3 shadow-lg backdrop-blur animate-in motion-reduce:animate-none slide-in-from-bottom-4 fade-in duration-200 md:top-20 md:right-4 md:bottom-auto md:left-auto md:mx-0 md:max-h-[calc(100dvh-7rem)] md:w-96 md:p-4 md:slide-in-from-right-4"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="mb-1 flex items-center gap-2">
        <h2 className="font-medium">{t("title")}</h2>
        <button type="button" onClick={onClose} aria-label={t("close")} className="ml-auto rounded-full p-1.5 hover:bg-accent pointer-coarse:p-2.5">
          <X className="size-4" />
        </button>
      </div>
      <p className="mb-3 text-sm text-muted-foreground">{t("hint")}</p>
      <ul className="space-y-2">
        {TRICKS.map((trick) => {
          const reps = progress.tricks[trick.id] ?? 0;
          const level = trickLevel(reps);
          const open = progress.level >= trick.level;
          const next = level === 0 ? 1 : level < 3 ? TRICK_STEPS[level - 1] : null;
          return (
            <li key={trick.id} className={cn("flex items-center gap-3 rounded-xl bg-muted/50 px-3 py-2.5", !open && "opacity-60")}>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{t(`names.${trick.id}`)}</span>
                  <span className="flex" aria-label={t("stars", { level })}>
                    {[1, 2, 3].map((s) => (
                      <Star key={s} className={cn("size-3.5", s <= level ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
                    ))}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {open ? (
                    <>
                      {t(`gestures.${trick.gesture}`)}
                      {" · "}
                      {next === null ? t("mastered") : level === 0 ? t("new") : t("next", { done: reps, need: next, level: level + 1 })}
                    </>
                  ) : (
                    <span className="flex items-center gap-1">
                      <Lock className="size-3" /> {t("unlock", { level: trick.level })}
                    </span>
                  )}
                </div>
              </div>
              {open && (
                <button
                  type="button"
                  onClick={() => {
                    onDo(trick.id);
                    // On phones the panel covers Pebble: get out of the way to watch.
                    if (!matchMedia("(min-width: 768px)").matches) onClose();
                  }} className="rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">
                  {t("do")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
