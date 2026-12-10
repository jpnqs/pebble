"use client";

import { Inbox, Sun, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import type { PaletteCommand } from "@/components/shell/commands";
import { openQuickAdd } from "./store";

/** Palette commands contributed by the quick-add feature. */
export function useQuickAddCommands(): PaletteCommand[] {
  const t = useTranslations("quickAdd.commands");
  return [
    {
      id: "quick-add-today",
      group: "create",
      label: t("addToday"),
      icon: Sun,
      keywords: ["new", "task", "today"],
      run: () => openQuickAdd("", { placement: { kind: "today" } }),
    },
    {
      id: "quick-add-inbox",
      group: "create",
      label: t("addInbox"),
      icon: Inbox,
      keywords: ["new", "task", "inbox"],
      run: () => openQuickAdd("", { placement: { kind: "inbox" } }),
    },
    {
      id: "quick-add-capture",
      group: "create",
      label: t("capture"),
      icon: Zap,
      keywords: ["brain dump", "rapid", "many", "keep open"],
      run: () => openQuickAdd("", undefined, { keepOpen: true }),
    },
  ];
}
