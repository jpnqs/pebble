"use client";

import { AlarmClock, CalendarDays, Gauge, Globe, KeyRound, PanelLeft, Sparkles, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { PaletteCommand } from "@/components/shell/commands";

/** Palette commands contributed by the settings feature. ("Open settings" lives in the shell.) */
export function useSettingsCommands(): PaletteCommand[] {
  const t = useTranslations("settings.commands");
  const router = useRouter();
  const go = (hash: string) => () => router.push(`/settings#${hash}`);

  return [
    { id: "settings-timezone", group: "preferences", label: t("changeTimezone"), icon: Globe, keywords: ["settings", "time zone"], run: go("planning") },
    { id: "settings-capacity", group: "preferences", label: t("setCapacity"), icon: Gauge, keywords: ["settings", "focus", "hours"], run: go("planning") },
    { id: "settings-week-start", group: "preferences", label: t("weekStart"), icon: CalendarDays, keywords: ["settings", "monday", "sunday", "review"], run: go("planning") },
    { id: "settings-routines", group: "preferences", label: t("routineTimes"), icon: AlarmClock, keywords: ["settings", "morning", "evening"], run: go("routines") },
    { id: "settings-navigation", group: "preferences", label: t("customizeNav"), icon: PanelLeft, keywords: ["settings", "sidebar", "tab bar", "menu", "hide", "reorder"], run: go("navigation") },
    { id: "settings-profile", group: "preferences", label: t("editProfile"), icon: UserRound, keywords: ["settings", "name", "account"], run: go("profile") },
    { id: "settings-ai", group: "preferences", label: t("aiAssistant"), icon: Sparkles, keywords: ["settings", "ai", "anthropic", "api key", "model", "pebble chat"], run: go("ai") },
    { id: "settings-password", group: "preferences", label: t("changePassword"), icon: KeyRound, keywords: ["settings", "security", "account"], run: go("profile") },
  ];
}
