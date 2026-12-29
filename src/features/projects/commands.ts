"use client";

import { CalendarRange, Columns3, Diamond, Download, FolderOpen, FolderPlus, List, Maximize2, MoveHorizontal, MousePointerClick, Plus, Repeat, ZoomIn, ZoomOut } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import type { PaletteCommand } from "@/components/shell/commands";
import { useShell } from "@/components/shell/shell-context";
import { useRoutineOffer } from "./components/turn-into-routine";
import { useBoardOffer } from "./lib/board-view";
import { timelineOffer, useTimelineOffer } from "./lib/timeline-view";
import { requestNewProject } from "./lib/new-project";
import { projectOptions, useProjectOptions } from "./lib/options-store";

/** Palette commands contributed by the projects feature. */
export function useProjectsCommands(): PaletteCommand[] {
  const t = useTranslations("projects.commands");
  const router = useRouter();
  const pathname = usePathname();
  const { paletteOpen } = useShell();
  const { options } = useProjectOptions(false);
  const routineOffer = useRoutineOffer();
  const board = useBoardOffer();
  const timeline = useTimelineOffer();

  // Load (or refresh a stale) project list when the palette opens.
  useEffect(() => {
    if (paletteOpen) void projectOptions.load();
  }, [paletteOpen]);

  return [
    {
      id: "projects-new",
      group: "create",
      label: t("new"),
      icon: FolderPlus,
      keywords: ["project", "create", "add"],
      run: () => {
        requestNewProject();
        if (pathname !== "/projects") router.push("/projects");
      },
    },
    // Only while a project's tasks are on screen.
    ...(board
      ? [
          {
            id: "projects-board-view",
            group: "actions",
            label: board.view === "board" ? t("showList") : t("showBoard"),
            icon: board.view === "board" ? List : Columns3,
            keywords: ["board", "kanban", "list", "columns", "view"],
            shortcut: "l",
            run: () => board.setView(board.view === "board" ? "list" : "board"),
          } satisfies PaletteCommand,
          ...(board.view === "board"
            ? [
                {
                  id: "projects-board-add-column",
                  group: "actions",
                  label: t("addColumn"),
                  icon: Plus,
                  keywords: ["board", "kanban", "column", "lane", "add"],
                  run: () => board.addColumn?.(),
                } satisfies PaletteCommand,
              ]
            : []),
        ]
      : []),
    // Only while a project page is on screen.
    ...(timeline
      ? [
          ...(timeline.open
            ? []
            : [
                {
                  id: "projects-timeline-show",
                  group: "actions",
                  label: t("showTimeline"),
                  icon: CalendarRange,
                  keywords: ["timeline", "gantt", "phases", "plan", "schedule"],
                  run: timeline.show,
                } satisfies PaletteCommand,
              ]),
          {
            id: "projects-timeline-add-phase",
            group: "actions",
            label: t("addPhase"),
            icon: Plus,
            keywords: ["timeline", "gantt", "phase", "plan", "add"],
            run: () => timelineOffer.ask("phase"),
          } satisfies PaletteCommand,
          {
            id: "projects-timeline-add-milestone",
            group: "actions",
            label: t("addMilestone"),
            icon: Diamond,
            keywords: ["timeline", "gantt", "milestone", "plan", "add"],
            run: () => timelineOffer.ask("milestone"),
          } satisfies PaletteCommand,
          {
            id: "projects-timeline-full",
            group: "actions",
            label: t("timelineFull"),
            icon: Maximize2,
            keywords: ["timeline", "gantt", "fullscreen", "full window", "maximize", "big"],
            shortcut: timeline.open ? "f" : undefined,
            run: () => timelineOffer.ask("full"),
          } satisfies PaletteCommand,
          {
            id: "projects-timeline-export",
            group: "actions",
            label: t("timelineExport"),
            icon: Download,
            keywords: ["timeline", "gantt", "export", "pdf", "powerpoint", "pptx", "slide", "image", "png", "download"],
            shortcut: timeline.open ? "shift+e" : undefined,
            run: () => timelineOffer.ask("export"),
          } satisfies PaletteCommand,
          ...(timeline.open
            ? [
                {
                  id: "projects-timeline-menu",
                  group: "actions",
                  label: t("timelineMenu"),
                  icon: MousePointerClick,
                  keywords: ["timeline", "gantt", "menu", "context", "actions", "phase", "milestone"],
                  shortcut: "shift+f10",
                  run: () => timelineOffer.ask("menu"),
                } satisfies PaletteCommand,
                {
                  id: "projects-timeline-fit",
                  group: "actions",
                  label: t("timelineFit"),
                  icon: MoveHorizontal,
                  keywords: ["timeline", "gantt", "zoom", "fit", "all", "overview"],
                  shortcut: "0",
                  run: () => timelineOffer.ask("fit"),
                } satisfies PaletteCommand,
                {
                  id: "projects-timeline-zoom-in",
                  group: "actions",
                  label: t("timelineZoomIn"),
                  icon: ZoomIn,
                  keywords: ["timeline", "gantt", "zoom", "closer"],
                  shortcut: "+",
                  run: () => timelineOffer.ask("zoomIn"),
                } satisfies PaletteCommand,
                {
                  id: "projects-timeline-zoom-out",
                  group: "actions",
                  label: t("timelineZoomOut"),
                  icon: ZoomOut,
                  keywords: ["timeline", "gantt", "zoom", "wider"],
                  shortcut: "-",
                  run: () => timelineOffer.ask("zoomOut"),
                } satisfies PaletteCommand,
              ]
            : []),
        ]
      : []),
    ...(routineOffer
      ? [
          {
            id: "projects-turn-into-routine",
            group: "actions",
            label: t("turnIntoRoutine"),
            icon: Repeat,
            keywords: ["routine", "checklist", "repeat", "template"],
            run: routineOffer,
          } satisfies PaletteCommand,
        ]
      : []),
    ...options
      .filter((p) => p.status === "active")
      .map(
        (p): PaletteCommand => ({
          id: `projects-open-${p.id}`,
          group: "navigation",
          label: t("open", { name: p.name }),
          icon: FolderOpen,
          keywords: ["project", p.name],
          run: () => router.push(`/projects/${p.id}`),
        }),
      ),
  ];
}
