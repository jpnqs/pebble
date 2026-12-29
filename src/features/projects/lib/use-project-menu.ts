"use client";

import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, CircleDashed, ListPlus, MoveVertical, NotebookPen, Palette, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { MenuContent } from "@/components/item-menu/menu";
import { useLinkItems } from "@/components/item-menu/use-link-items";
import { useCreateMeetingFor } from "@/features/meetings/use-create-meeting";
import { openQuickAdd } from "@/features/quick-add/store";
import { projectColor } from "@/features/tasks";
import { PROJECT_COLORS, PROJECT_STATUSES, type ProjectColorName, type ProjectStatus } from "./colors";
import type { ProjectSummary } from "./types";

export type ProjectMenuActions = {
  color: (project: ProjectSummary, color: ProjectColorName) => void;
  status: (project: ProjectSummary, status: ProjectStatus) => void;
  moveTo: (project: ProjectSummary, index: number) => void;
  remove: (project: ProjectSummary) => void;
};

/** The context menu of a project row; `order` is its place among the projects of the same status. */
export function useProjectMenu(a: ProjectMenuActions) {
  const t = useTranslations("projects");
  const link = useLinkItems();
  const createMeeting = useCreateMeetingFor();

  return (p: ProjectSummary, order: { index: number; count: number }): MenuContent => {
    const last = order.count - 1;
    return {
      title: p.name,
      about: t("overview.openCount", { count: p.openCount }),
      groups: [
        link(`/projects/${p.id}`, { shortcut: "enter" }),
        [
          { id: "task", label: t("menu.addTask"), icon: ListPlus, onSelect: () => openQuickAdd("", { projectId: p.id, projectName: p.name }) },
          { id: "meeting", label: t("menu.newMeeting"), icon: NotebookPen, onSelect: () => void createMeeting({ projectId: p.id }) },
        ],
        [
          {
            id: "status",
            label: t("status.label"),
            icon: CircleDashed,
            items: PROJECT_STATUSES.map((s) => ({ id: s, label: t(`status.${s}`), checked: p.status === s, onSelect: () => a.status(p, s) })),
          },
          {
            id: "color",
            label: t("color.label"),
            icon: Palette,
            items: PROJECT_COLORS.map((c) => ({ id: c, label: t(`color.${c}`), dot: projectColor(c), checked: p.color === c, onSelect: () => a.color(p, c) })),
          },
          ...(order.count > 1
            ? [
                {
                  id: "move",
                  label: t("menu.move"),
                  icon: MoveVertical,
                  items: [
                    { id: "up", label: t("overview.moveUp"), icon: ArrowUp, shortcut: "alt+↑", disabled: order.index === 0, onSelect: () => a.moveTo(p, order.index - 1) },
                    { id: "down", label: t("overview.moveDown"), icon: ArrowDown, shortcut: "alt+↓", disabled: order.index === last, onSelect: () => a.moveTo(p, order.index + 1) },
                    { id: "top", label: t("menu.top"), icon: ArrowUpToLine, disabled: order.index === 0, onSelect: () => a.moveTo(p, 0) },
                    { id: "bottom", label: t("menu.bottom"), icon: ArrowDownToLine, disabled: order.index === last, onSelect: () => a.moveTo(p, last) },
                  ],
                },
              ]
            : []),
        ],
        [{ id: "delete", label: t("page.delete"), icon: Trash2, destructive: true, onSelect: () => a.remove(p) }],
      ],
    };
  };
}
