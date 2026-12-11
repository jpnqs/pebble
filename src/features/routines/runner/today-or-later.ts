"use client";

import { Clock, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { laterPlace } from "../lib/pool";
import { useRunner } from "./context";
import type { SortOption, SwipeChoices } from "./sorter";

/** Swipe right: today. Swipe left: later (this week's tray, or next week's on the last day). */
export function useTodayOrLater(later?: SortOption["run"]): SwipeChoices {
  const t = useTranslations("routines.place");
  const { actions, data } = useRunner();
  return {
    right: { key: "→", label: t("today"), icon: Sun, run: (task) => actions.move(task, { kind: "today" }) },
    left: {
      key: "←",
      label: t("later"),
      icon: Clock,
      run: later ?? ((task) => actions.move(task, laterPlace(data.ctx))),
    },
  };
}
