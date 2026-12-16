"use client";

import { ArrowUpFromLine, BellOff, BellRing, Footprints, Settings2, Wind } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { PaletteCommand } from "@/components/shell/commands";
import { SHORTCUTS } from "@/components/shell/shortcuts";
import { runHref } from "@/features/routines/lib/href";
import { anyReminderOn } from "./lib/schedule";
import { logMomentWithToast } from "./log";
import { isPausedToday, mindful, readNudgeState, useMindfulConfig, writeNudgeState } from "./store";

/** Palette commands contributed by mindful moments. */
export function useMindfulCommands(): PaletteCommand[] {
  const t = useTranslations("mindful");
  const router = useRouter();
  const pathname = usePathname();
  const config = useMindfulConfig();
  const remindersOn = config ? anyReminderOn(config.settings) : false;
  const paused = remindersOn && typeof window !== "undefined" && isPausedToday();
  const messages = { ok: t("logged"), error: t("nudge.error"), undo: t("undo") };
  /** Pausing or resuming can be taken back: the timers return to how they were. */
  const withUndo = (message: string, change: () => void) => {
    const before = readNudgeState();
    change();
    toast(message, { action: { label: t("undo"), onClick: () => writeNudgeState(before) } });
  };

  return [
    {
      id: "mindful-breathe",
      group: "routines",
      label: t("commands.breathe"),
      icon: Wind,
      keywords: ["breath", "calm", "pause", "mindful", "meditate", "routine"],
      shortcut: SHORTCUTS.breathe,
      run: () => router.push(runHref("breathe", pathname)),
    },
    {
      id: "mindful-stood",
      group: "actions",
      label: t("commands.stood"),
      icon: ArrowUpFromLine,
      keywords: ["stand", "stretch", "break", "mindful"],
      run: () => logMomentWithToast("stand", messages),
    },
    {
      id: "mindful-walked",
      group: "actions",
      label: t("commands.walked"),
      icon: Footprints,
      keywords: ["walk", "break", "outside", "mindful"],
      run: () => logMomentWithToast("walk", messages),
    },
    ...(remindersOn
      ? [
          paused
            ? {
                id: "mindful-resume",
                group: "preferences" as const,
                label: t("commands.resume"),
                icon: BellRing,
                keywords: ["reminders", "mindful", "nudges"],
                run: () => withUndo(t("resumed"), mindful.resume),
              }
            : {
                id: "mindful-pause",
                group: "preferences" as const,
                label: t("commands.pause"),
                icon: BellOff,
                keywords: ["reminders", "mindful", "nudges", "quiet", "mute"],
                run: () => withUndo(t("paused"), mindful.pauseToday),
              },
        ]
      : []),
    {
      id: "mindful-settings",
      group: "preferences",
      label: t("commands.settings"),
      icon: Settings2,
      keywords: ["reminders", "breathe", "stand", "walk", "notifications", "mindful"],
      run: () => router.push("/settings#mindful"),
    },
  ];
}
