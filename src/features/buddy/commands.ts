"use client";

import { ArrowLeftToLine, ArrowRightToLine, ChartColumn, Download, MessageCircle, Smile, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { PaletteCommand } from "@/components/shell/commands";
import { SHORTCUTS } from "@/components/shell/shortcuts";
import { showWidgetInChat } from "./chat/local";
import { buddyChat } from "./chat/store";
import type { WidgetSpec } from "./chat/widgets/types";
import { installPebble, useInstallWay } from "./install";
import { setBuddyHidden, setBuddySpot, useBuddyHidden, useBuddySpot } from "./store";

/** Show or hide the buddy, and move it without a mouse (per device). */
export function useBuddyCommands(): PaletteCommand[] {
  const t = useTranslations("buddy");
  const tChat = useTranslations("buddy.chat");
  const hidden = useBuddyHidden();
  const spot = useBuddySpot();
  const installWay = useInstallWay();
  const keywords = ["pebble", "buddy", "mascot", "maskottchen", "companion", "blob", "move"];
  const move: PaletteCommand[] = hidden
    ? []
    : [
        ...(["left", "right"] as const)
          .filter((side) => spot?.side !== side)
          .map((side) => ({
            id: `buddy-${side}`,
            group: "preferences" as const,
            label: t(`commands.${side}`),
            icon: side === "left" ? ArrowLeftToLine : ArrowRightToLine,
            keywords,
            run: () => setBuddySpot({ side, at: spot && (spot.side === "left" || spot.side === "right") ? spot.at : 0.7 }),
          })),
        ...(spot
          ? [{ id: "buddy-home", group: "preferences" as const, label: t("commands.home"), icon: Undo2, keywords, run: () => setBuddySpot(null) }]
          : []),
      ];
  // Widgets without the AI: open the chat and show the snapshot (no tokens, no key).
  const show = (key: "showWeek" | "showDone" | "showWaiting", spec: WidgetSpec, text: string): PaletteCommand => ({
    id: `buddy-${key}`,
    group: "actions",
    label: t(`commands.${key}`),
    icon: ChartColumn,
    keywords: ["pebble", "chat", "widget", "chart", "overview"],
    run: () => {
      buddyChat.open();
      void showWidgetInChat(text, spec, tChat("widgetFailed"));
    },
  });
  return [
    show("showWeek", { kind: "week_load", week: "this" }, tChat("widgetChips.week")),
    show("showDone", { kind: "done", days: 7 }, tChat("widgetChips.done")),
    show("showWaiting", { kind: "waiting" }, tChat("widgetChips.waiting")),
    {
      id: "buddy-chat",
      group: "actions",
      label: t("commands.chat"),
      icon: MessageCircle,
      shortcut: SHORTCUTS.buddyChat,
      keywords: ["pebble", "buddy", "chat", "ask", "ai", "assistant", "question"],
      run: () => buddyChat.open(),
    },
    ...move,
    ...(installWay
      ? [
          {
            id: "install-app",
            group: "preferences" as const,
            label: t("install.title"),
            icon: Download,
            keywords: ["install", "app", "pwa", "home screen", "dock", "download", "installieren"],
            run: () => void installPebble().then((r) => r === "installed" && toast.success(t("install.done"))),
          },
        ]
      : []),
    {
      id: "buddy-toggle",
      group: "preferences",
      label: hidden ? t("commands.show") : t("commands.hide"),
      icon: Smile,
      keywords: ["pebble", "buddy", "mascot", "maskottchen", "companion", "blob"],
      run: () => {
        setBuddyHidden(!hidden);
        if (hidden) toast(t("shown"));
        else toast(t("hidden"), { action: { label: t("help.undo"), onClick: () => setBuddyHidden(false) } });
      },
    },
  ];
}
