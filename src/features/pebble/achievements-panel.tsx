"use client";

import { Flame, Lock, Target, Trophy, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { ACHIEVEMENTS } from "./lib/achievements";
import type { PebbleView } from "./lib/progress";

/** Achievements earned (with the day) and still to get, plus the streak and best rally. */
export function AchievementsPanel({ progress, onClose }: { progress: PebbleView; onClose: () => void }) {
  const t = useTranslations("pebble.achievements");
  const format = useFormatter();
  const earned = ACHIEVEMENTS.filter((a) => a.id in progress.achievements).length;
  return (
    <div
      role="dialog"
      aria-label={t("title")}
      className="absolute inset-x-2 bottom-2 z-20 mx-auto max-h-[60dvh] max-w-xl overflow-y-auto rounded-2xl border bg-background/95 p-3 shadow-lg backdrop-blur animate-in motion-reduce:animate-none slide-in-from-bottom-4 fade-in duration-200 md:top-20 md:right-4 md:bottom-auto md:left-auto md:mx-0 md:max-h-[calc(100dvh-7rem)] md:w-96 md:p-4 md:slide-in-from-right-4"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="mb-3 flex items-center gap-2">
        <h2 className="font-medium">{t("title")}</h2>
        <span className="text-sm text-muted-foreground">{t("count", { earned, total: ACHIEVEMENTS.length })}</span>
        <button type="button" onClick={onClose} aria-label={t("close")} className="ml-auto rounded-full p-1.5 hover:bg-accent pointer-coarse:p-2.5">
          <X className="size-4" />
        </button>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-2 text-sm">
        <div className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2">
          <Flame className="size-4 text-orange-500" />
          <div>
            <div className="font-medium">{t("streak", { count: progress.streak })}</div>
            <div className="text-xs text-muted-foreground">{t("bestStreak", { count: progress.bestStreak })}</div>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2">
          <Target className="size-4 text-primary" />
          <div>
            <div className="font-medium">{t("bestCatch", { count: progress.bestCatch })}</div>
            <div className="text-xs text-muted-foreground">{t("streakRule")}</div>
          </div>
        </div>
      </div>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {ACHIEVEMENTS.map((a) => {
          const day = progress.achievements[a.id];
          return (
            <li key={a.id} className={cn("flex items-start gap-2.5 rounded-xl px-3 py-2", day ? "bg-primary/10" : "bg-muted/40")}>
              {day ? <Trophy className="mt-0.5 size-4 shrink-0 text-amber-500" /> : <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground/60" />}
              <div className="min-w-0">
                <div className={cn("text-sm font-medium", !day && "text-muted-foreground")}>{t(`items.${a.id}.name`)}</div>
                <div className="text-xs text-muted-foreground">
                  {day ? t("earnedOn", { date: format.dateTime(new Date(`${day}T12:00:00`), { dateStyle: "medium" }) }) : t(`items.${a.id}.how`)}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
