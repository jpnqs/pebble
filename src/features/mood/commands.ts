"use client";

import { HeartPulse, Smile } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { PaletteCommand } from "@/components/shell/commands";
import { SHORTCUTS } from "@/components/shell/shortcuts";
import { checkInDialog } from "./store";

/** Palette commands contributed by the mood check-in. */
export function useMoodCommands(): PaletteCommand[] {
  const t = useTranslations("mood.commands");
  const router = useRouter();
  return [
    {
      id: "mood-check-in",
      group: "actions",
      label: t("checkIn"),
      icon: Smile,
      keywords: ["mood", "feeling", "check in", "how am i", "well-being", "wellbeing", "health", "journal"],
      shortcut: SHORTCUTS.moodCheckIn,
      run: checkInDialog.open,
    },
    {
      id: "mood-settings",
      group: "preferences",
      label: t("settings"),
      icon: HeartPulse,
      keywords: ["mood", "check in", "well-being", "wellbeing", "export", "delete", "privacy"],
      run: () => router.push("/settings#wellbeing"),
    },
  ];
}
