"use client";

import { Smile } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { PaletteCommand } from "@/components/shell/commands";
import { setBuddyHidden, useBuddyHidden } from "./store";

/** Show or hide the buddy (per device). */
export function useBuddyCommands(): PaletteCommand[] {
  const t = useTranslations("buddy");
  const hidden = useBuddyHidden();
  return [
    {
      id: "buddy-toggle",
      group: "preferences",
      label: hidden ? t("commands.show") : t("commands.hide"),
      icon: Smile,
      keywords: ["buddy", "mascot", "maskottchen", "companion", "blob"],
      run: () => {
        setBuddyHidden(!hidden);
        toast(hidden ? t("shown") : t("hidden"));
      },
    },
  ];
}
