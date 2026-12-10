"use client";

import { CalendarRange, ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { PaletteCommand } from "@/components/shell/commands";
import { addDaysISO } from "@/lib/dates";
import { useViewedWeek } from "./lib/viewed-week";
import { weekHref } from "./lib/week";
import { WEEK_KEYS } from "./shortcuts";

/** Palette commands contributed by the week feature. */
export function useWeekCommands(): PaletteCommand[] {
  const t = useTranslations("week.commands");
  const router = useRouter();
  const viewed = useViewedWeek();

  // On the Week view, step from the week on screen; elsewhere, relative to this week.
  const step = (days: 7 | -7) => {
    if (!viewed) return router.push(`/week?week=${days > 0 ? "next" : "prev"}`);
    router.push(weekHref(addDaysISO(viewed.weekStart, days), viewed.thisWeekStart));
  };

  return [
    {
      id: "week-plan",
      group: "actions",
      label: t("plan"),
      icon: CalendarRange,
      keywords: ["week", "plan", "schedule"],
      shortcut: viewed ? WEEK_KEYS.thisWeek : undefined,
      run: () => router.push("/week"),
    },
    {
      id: "week-next",
      group: "navigation",
      label: t("next"),
      icon: ChevronRight,
      keywords: ["week", "forward"],
      shortcut: viewed ? WEEK_KEYS.next : undefined,
      run: () => step(7),
    },
    {
      id: "week-previous",
      group: "navigation",
      label: t("previous"),
      icon: ChevronLeft,
      keywords: ["week", "back", "last"],
      shortcut: viewed ? WEEK_KEYS.previous : undefined,
      run: () => step(-7),
    },
  ];
}
