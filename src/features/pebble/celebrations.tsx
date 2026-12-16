"use client";

import { Trophy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import type { AchievementId } from "./lib/achievements";
import type { ItemId } from "./lib/items";

export type Banner = { key: number; kind: "achievement" | "earned"; id?: AchievementId; xp?: number; treats?: number };

/** A level-up card in the middle of the stage; taps or a few seconds dismiss it. */
export function LevelUp({ level, unlocked, onDone }: { level: number; unlocked: ItemId[]; onDone: () => void }) {
  const t = useTranslations("pebble");
  useEffect(() => {
    const id = setTimeout(onDone, 4200);
    return () => clearTimeout(id);
  }, [onDone, level]);
  return (
    <button
      type="button"
      onClick={onDone}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute top-[18%] left-1/2 z-30 w-[min(20rem,90vw)] -translate-x-1/2 rounded-3xl border bg-background/95 px-6 py-5 text-center shadow-xl backdrop-blur animate-in motion-reduce:animate-none zoom-in-75 fade-in duration-300"
    >
      <div className="text-xs font-medium tracking-wider text-primary uppercase">{t("levelUp.title")}</div>
      <div className="my-1 text-4xl font-semibold">{t("level", { level })}</div>
      {unlocked.length > 0 && (
        <div className="text-sm text-muted-foreground">
          {t("levelUp.unlocked", { items: unlocked.map((id) => t(`wardrobe.items.${id}`)).join(", ") })}
        </div>
      )}
    </button>
  );
}

/** Small banners at the top: achievements earned and what finished tasks paid. */
export function Banners({ banners, onDone }: { banners: Banner[]; onDone: (key: number) => void }) {
  const t = useTranslations("pebble");
  const first = banners[0];
  useEffect(() => {
    if (!first) return;
    const id = setTimeout(() => onDone(first.key), 3200);
    return () => clearTimeout(id);
  }, [first, onDone]);
  if (!first) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center px-3" aria-live="polite">
      <div
        key={first.key}
        className="flex items-center gap-2.5 rounded-full border bg-background/95 px-4 py-2 text-sm shadow-lg backdrop-blur animate-in motion-reduce:animate-none slide-in-from-top-2 fade-in duration-300"
      >
        {first.kind === "achievement" ? (
          <>
            <Trophy className="size-4 text-amber-500" />
            <span>
              <span className="text-muted-foreground">{t("achievements.unlockedBanner")}</span>{" "}
              <span className="font-medium">{first.id && t(`achievements.items.${first.id}.name`)}</span>
            </span>
          </>
        ) : (
          <span>{t("earned", { xp: first.xp ?? 0, treats: first.treats ?? 0 })}</span>
        )}
      </div>
    </div>
  );
}
