"use client";

import {
  Bell,
  Crown,
  Eye,
  Flower2,
  Gem,
  Glasses,
  Headphones,
  Leaf,
  Lock,
  PartyPopper,
  Ribbon,
  Snowflake,
  Sun,
  VenetianMask,
  WandSparkles,
  Waves,
  X,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { ITEMS, SLOTS, type ItemId, type Slot } from "./lib/items";
import type { PebbleView } from "./lib/progress";
import { BACKDROPS, BallLook } from "./looks";

const ICONS: Partial<Record<ItemId, LucideIcon>> = {
  partyHat: PartyPopper,
  beanie: Snowflake,
  wizardHat: WandSparkles,
  leafCrown: Leaf,
  headphones: Headphones,
  crown: Crown,
  flower: Flower2,
  roundGlasses: Glasses,
  sunglasses: Sun,
  monocle: Eye,
  heroMask: VenetianMask,
  bowTie: Ribbon,
  scarf: Waves,
  bell: Bell,
  snowflakePendant: Gem,
};

/** Pebble's wardrobe: pick what Pebble wears (everywhere) and plays with. Locked items say how to get them. */
export function Wardrobe({
  progress,
  onWear,
  onClose,
}: {
  progress: PebbleView;
  onWear: (slot: Slot, id: ItemId | null) => void;
  onClose: () => void;
}) {
  const t = useTranslations("pebble.wardrobe");
  const [slot, setSlot] = useState<Slot>("hat");
  const unlocked = new Set(progress.unlocked);
  const items = ITEMS.filter((i) => i.slot === slot);
  const removable = slot === "hat" || slot === "face" || slot === "neck";

  return (
    <div
      role="dialog"
      aria-label={t("title")}
      className="absolute inset-x-2 bottom-2 z-20 mx-auto max-h-[60dvh] max-w-xl overflow-y-auto rounded-2xl border bg-background/95 p-3 shadow-lg backdrop-blur animate-in motion-reduce:animate-none slide-in-from-bottom-4 fade-in duration-200 md:top-20 md:right-4 md:bottom-auto md:left-auto md:mx-0 md:max-h-[calc(100dvh-7rem)] md:w-96 md:p-4 md:slide-in-from-right-4"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="mb-3 flex items-center gap-2">
        <h2 className="font-medium">{t("title")}</h2>
        <button type="button" onClick={onClose} aria-label={t("close")} className="ml-auto rounded-full p-1.5 hover:bg-accent pointer-coarse:p-2.5">
          <X className="size-4" />
        </button>
      </div>
      <div role="tablist" className="mb-3 flex gap-1 overflow-x-auto">
        {SLOTS.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={slot === s}
            onClick={() => setSlot(s)}
            className={cn(
              "rounded-full px-3 py-1.5 text-sm whitespace-nowrap",
              slot === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent",
            )}
          >
            {t(`slots.${s}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {items.map((item) => {
          const open = unlocked.has(item.id);
          const worn = progress.outfit[slot] === item.id;
          const Icon = ICONS[item.id];
          const lockText =
            "achievement" in item ? t("unlockAchievement", { name: t(`unlockBy.${item.achievement}`) }) : t("unlockLevel", { level: item.level });
          return (
            <button
              key={item.id}
              type="button"
              disabled={!open}
              aria-pressed={worn}
              onClick={() => onWear(slot, worn && removable ? null : item.id)}
              title={open ? (worn && removable ? t("takeOff") : t(`items.${item.id}`)) : lockText}
              className={cn(
                "flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-xs transition",
                worn ? "border-primary bg-primary/10" : "border-transparent bg-muted/50 hover:bg-accent",
                !open && "opacity-55",
              )}
            >
              <span className="flex size-10 items-center justify-center">
                {slot === "ball" ? (
                  <span className="size-8">
                    <BallLook kind={item.id} />
                  </span>
                ) : slot === "backdrop" ? (
                  <span
                    className={cn("size-9 rounded-lg border", BACKDROPS[item.id]?.className)}
                    style={BACKDROPS[item.id]?.style}
                  />
                ) : Icon ? (
                  <Icon className="size-6 text-primary" />
                ) : null}
              </span>
              <span className="font-medium">{t(`items.${item.id}`)}</span>
              {!open && (
                <span className="flex items-center gap-1 text-muted-foreground">
                  <Lock className="size-3" />
                  {lockText}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
