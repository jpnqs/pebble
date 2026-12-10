"use client";

import { Sun, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { PaletteCommand } from "@/components/shell/commands";
import { optimistic, useOptimisticState } from "./lib/optimistic-store";
import { usePageCtx } from "./lib/page-ctx";
import { TASK_LIST_SHORTCUTS } from "./shortcuts";
import { undoLast, useTaskActions } from "./use-task-actions";

const FALLBACK_CTX = { today: "1970-01-01", weekStartsOn: 1 };
const UNDO_KEYS = TASK_LIST_SHORTCUTS.find((s) => s.id === "undo")!.hotkeys[0];

/** Palette commands contributed by the tasks feature. */
export function useTasksCommands(): PaletteCommand[] {
  const t = useTranslations("tasks.commands");
  const ctx = usePageCtx();
  const actions = useTaskActions(ctx ?? FALLBACK_CTX);
  useOptimisticState(); // re-render when tasks on the page change

  const leftovers = ctx
    ? optimistic
        .all()
        .filter((x) => x.status === "open" && x.list === "active" && x.scheduledDate && x.scheduledDate < ctx.today)
    : [];

  const commands: PaletteCommand[] = [
    { id: "tasks-undo", group: "actions", label: t("undo"), icon: Undo2, shortcut: UNDO_KEYS, run: () => undoLast() },
  ];
  if (leftovers.length > 0) {
    commands.unshift({
      id: "tasks-leftovers-today",
      group: "actions",
      label: t("leftoversToToday", { count: leftovers.length }),
      icon: Sun,
      keywords: ["leftovers", "overdue", "reschedule"],
      run: () => actions.moveMany(leftovers, { kind: "today" }),
    });
  }
  return commands;
}
