"use client";

import { Gamepad2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { PaletteCommand } from "@/components/shell/commands";
import { SHORTCUTS } from "@/components/shell/shortcuts";
import { pebbleMode } from "./store";

export function usePebbleCommands(): PaletteCommand[] {
  const t = useTranslations("pebble");
  return [
    {
      id: "pebble-mode",
      group: "actions",
      label: t("commands.open"),
      icon: Gamepad2,
      shortcut: SHORTCUTS.pebbleMode,
      keywords: ["pebble", "play", "game", "ball", "fun", "break", "mascot", "spielen"],
      run: () => pebbleMode.open(),
    },
  ];
}
