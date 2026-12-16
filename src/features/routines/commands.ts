"use client";

import { CloudSun, Inbox, ListChecks, Moon, Sparkles, Sunrise } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { PaletteCommand } from "@/components/shell/commands";
import { useShell } from "@/components/shell/shell-context";
import { listRoutinesForPalette } from "./actions";
import { runHref } from "./lib/href";

// Last known custom routines, so the palette shows them instantly; refreshed whenever it opens.
let cached: { id: string; name: string }[] = [];

/** Palette commands contributed by the routines feature. */
export function useRoutinesCommands(): PaletteCommand[] {
  const t = useTranslations("routines.commands");
  const router = useRouter();
  const pathname = usePathname();
  const { paletteOpen } = useShell();
  const [custom, setCustom] = useState(cached);

  useEffect(() => {
    if (!paletteOpen) return;
    let cancelled = false;
    listRoutinesForPalette()
      .then((list) => {
        cached = list;
        if (!cancelled) setCustom(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [paletteOpen]);

  // Pausing comes back here (on the places the runner knows).
  const start = (key: string) => () => router.push(runHref(key, pathname));

  return [
    { id: "routine-morning", group: "routines", label: t("morning"), icon: Sunrise, keywords: ["plan", "day", "routine"], run: start("morning") },
    { id: "routine-evening", group: "routines", label: t("evening"), icon: Moon, keywords: ["close", "day", "shutdown", "routine"], run: start("evening") },
    { id: "routine-weekly", group: "routines", label: t("weekly"), icon: Sparkles, keywords: ["review", "week", "routine"], run: start("weekly") },
    { id: "routine-reset", group: "routines", label: t("reset"), icon: CloudSun, keywords: ["overwhelm", "breathe", "too much", "routine"], run: start("reset") },
    { id: "routine-inbox", group: "routines", label: t("inbox"), icon: Inbox, keywords: ["sort", "triage", "routine"], run: start("inbox") },
    ...custom.map(
      (r): PaletteCommand => ({
        id: `routine-${r.id}`,
        group: "routines",
        label: t("custom", { name: r.name }),
        icon: ListChecks,
        keywords: ["routine", "checklist"],
        run: start(r.id),
      }),
    ),
  ];
}
