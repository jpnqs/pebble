"use client";

import { format, parseISO } from "date-fns";
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { formatDay } from "@/lib/dates";
import type { Placement } from "@/lib/tasks/placement";

/** Translated labels for placements, days, estimates and recurrence rules. */
export function useQuickAddLabels(today: string) {
  const t = useTranslations("quickAdd");

  const day = useCallback(
    (iso: string) => formatDay(iso, today, { today: t("chips.today"), tomorrow: t("chips.tomorrow"), yesterday: t("chips.yesterday") }),
    [t, today],
  );

  const place = useCallback(
    (p: Placement) => {
      switch (p.kind) {
        case "inbox":
        case "today":
        case "tomorrow":
        case "thisWeek":
        case "nextWeek":
        case "anytime":
        case "someday":
          return t(`chips.${p.kind}`);
        case "date":
          return day(p.date);
        case "week":
          return t("chips.week", { date: format(parseISO(p.weekStart), "d MMM") });
      }
    },
    [t, day],
  );

  const estimate = useCallback(
    (min: number) => {
      if (min < 60) return t("chips.minutes", { minutes: min });
      const hours = Math.floor(min / 60);
      const minutes = min % 60;
      return minutes ? t("chips.hoursMinutes", { hours, minutes }) : t("chips.hours", { hours });
    },
    [t],
  );

  const recurrence = useCallback(
    (rule: string) => {
      const body = rule.replace(/^RRULE:/, "");
      const parts = Object.fromEntries(body.split(";").map((kv) => kv.split("=") as [string, string]));
      if (parts.FREQ === "DAILY" && !parts.BYDAY) return t("recurrence.daily");
      if (parts.FREQ === "WEEKLY" && parts.BYDAY === "MO,TU,WE,TH,FR") return t("recurrence.weekdays");
      if (parts.FREQ === "WEEKLY" && parts.BYDAY && !parts.BYDAY.includes(",")) {
        const idx = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"].indexOf(parts.BYDAY);
        // 2023-01-01 was a Sunday.
        if (idx >= 0) return t("recurrence.weeklyOn", { day: format(new Date(2023, 0, 1 + idx), "EEEE") });
      }
      if (parts.FREQ === "WEEKLY" && !parts.BYDAY) return t("recurrence.weekly");
      if (parts.FREQ === "MONTHLY") return t("recurrence.monthly");
      if (parts.FREQ === "YEARLY") return t("recurrence.yearly");
      return t("recurrence.custom");
    },
    [t],
  );

  return { day, place, estimate, recurrence };
}
