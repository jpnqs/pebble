"use client";

import { Timer } from "lucide-react";
import { useTranslations } from "next-intl";
import type { PaletteCommand } from "@/components/shell/commands";
import { SHORTCUTS } from "@/components/shell/shortcuts";
import { optimistic } from "@/features/tasks/lib/optimistic-store";
import { selectionStore, useSelection } from "@/features/tasks/lib/selection";
import { taskDetail, useTaskDetail } from "@/features/tasks/use-task-detail";
import { focusScreen } from "./store";

/** The task whose detail panel is open (else the one selected with J/K), if it's an open task on this page. */
function openDetailTask() {
  const id = taskDetail.get().id ?? selectionStore.get().taskId;
  const task = id ? optimistic.all().find((x) => x.id === id) : undefined;
  return task && task.status === "open" ? { id: task.id, title: task.title } : null;
}

/** Opens the focus screen, offering the task in the detail panel (or the selected one) first. */
export const startFocus = () => focusScreen.open(openDetailTask());

/** Palette commands contributed by the focus session. */
export function useFocusCommands(): PaletteCommand[] {
  const t = useTranslations("focus.commands");
  useTaskDetail(); // re-render when the detail panel opens or closes
  useSelection(); // …or the keyboard selection moves
  const current = typeof window === "undefined" ? null : openDetailTask();
  return [
    {
      id: "focus-start",
      group: "actions",
      label: current ? t("startOn", { title: current.title }) : t("start"),
      icon: Timer,
      keywords: ["focus", "session", "timer", "pomodoro", "concentrate", "deep work", "pebble"],
      shortcut: SHORTCUTS.focusSession,
      run: startFocus,
    },
  ];
}
