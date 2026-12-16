"use client";

import { Bookmark, BookmarkPlus, Sun, Undo2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import type { PaletteCommand } from "@/components/shell/commands";
import { useShell } from "@/components/shell/shell-context";
import { savedViewHref } from "@/lib/tasks/saved-views";
import { optimistic, useOptimisticState } from "./lib/optimistic-store";
import { usePageCtx } from "./lib/page-ctx";
import { savedViews, useSavedViews } from "./lib/saved-views-store";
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
  const router = useRouter();
  const pathname = usePathname();
  const { paletteOpen } = useShell();
  const { views, current } = useSavedViews();

  // Saved All tasks views: loaded once, the first time the palette opens.
  useEffect(() => {
    if (paletteOpen) void savedViews.load();
  }, [paletteOpen]);

  const leftovers = ctx
    ? optimistic
        .all()
        .filter((x) => x.status === "open" && x.list === "active" && x.scheduledDate && x.scheduledDate < ctx.today)
    : [];

  const commands: PaletteCommand[] = [
    { id: "tasks-undo", group: "actions", label: t("undo"), icon: Undo2, shortcut: UNDO_KEYS, run: () => undoLast() },
  ];
  if (current !== null && pathname === "/tasks") {
    commands.push({
      id: "tasks-save-view",
      group: "actions",
      label: t("saveView"),
      icon: BookmarkPlus,
      keywords: ["saved view", "filters", "bookmark"],
      run: () => savedViews.requestSave(),
    });
  }
  for (const view of views ?? []) {
    commands.push({
      id: `tasks-view-${view.id}`,
      group: "navigation",
      label: t("openView", { name: view.name }),
      icon: Bookmark,
      keywords: ["view", "filters", "all tasks", view.name],
      run: () => router.push(savedViewHref(view)),
    });
  }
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
