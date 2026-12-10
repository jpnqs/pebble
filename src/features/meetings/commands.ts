"use client";

import { CalendarCheck, NotebookPen, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { PaletteCommand } from "@/components/shell/commands";
import { useShell } from "@/components/shell/shell-context";
import { formatDay } from "@/lib/dates";
import { useRecentMeetings } from "./lib/stores";
import { useCreateMeeting } from "./use-create-meeting";

/** Palette commands contributed by the meetings feature. */
export function useMeetingsCommands(): PaletteCommand[] {
  const t = useTranslations("meetings.commands");
  const tDay = useTranslations("tasks.day");
  const router = useRouter();
  const { paletteOpen } = useShell();
  const recent = useRecentMeetings(paletteOpen);
  const create = useCreateMeeting();

  const todays = recent ? recent.meetings.filter((m) => m.date === recent.today) : [];
  const commands: PaletteCommand[] = [
    { id: "meetings-new", group: "create", label: t("new"), icon: Plus, keywords: ["meeting", "notes", "1:1"], run: create },
    {
      id: "meetings-today",
      group: "navigation",
      label: t("today"),
      icon: CalendarCheck,
      keywords: ["meetings", "today"],
      run: () => router.push(todays.length === 1 ? `/meetings/${todays[0]!.id}` : "/meetings"),
    },
  ];
  for (const m of recent?.meetings ?? []) {
    const day = formatDay(m.date, recent!.today, { today: tDay("today"), tomorrow: tDay("tomorrow"), yesterday: tDay("yesterday") });
    commands.push({
      id: `meetings-open-${m.id}`,
      group: "navigation",
      label: `${t("open", { title: m.title })} · ${day}`,
      icon: NotebookPen,
      keywords: ["meeting", m.date],
      run: () => router.push(`/meetings/${m.id}`),
    });
  }
  return commands;
}
