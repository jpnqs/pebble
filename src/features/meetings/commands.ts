"use client";

import { CalendarCheck, Link2, ListPlus, NotebookPen, Plus, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { PaletteCommand } from "@/components/shell/commands";
import { useShell } from "@/components/shell/shell-context";
import { taskDetail, useTaskDetail } from "@/features/tasks";
import { formatDay } from "@/lib/dates";
import { useMeetingAiActions } from "./lib/ai-store";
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
  const ai = useMeetingAiActions();
  const openTask = useTaskDetail().id;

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
  if (openTask && !openTask.startsWith("temp-")) {
    commands.push({
      id: "meetings-attach-to-task",
      group: "actions",
      label: t("attachToMeeting"),
      icon: Link2,
      keywords: ["meeting", "attach", "link", "task"],
      run: () => taskDetail.open(openTask, "meetings"),
    });
  }
  if (ai) {
    commands.push(
      { id: "meetings-ai-summarize", group: "actions", label: t("aiSummarize"), icon: Sparkles, keywords: ["ai", "claude", "summary"], run: ai.summarize },
      { id: "meetings-ai-actions", group: "actions", label: t("aiActionItems"), icon: ListPlus, keywords: ["ai", "claude", "todo", "tasks"], run: ai.findActionItems },
    );
  }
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
