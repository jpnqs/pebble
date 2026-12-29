"use client";

import { useTranslations } from "next-intl";
import { Shortcut } from "@/components/shortcut";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TASK_LIST_SHORTCUTS } from "@/features/tasks/shortcuts";
import { WEEK_KEYS } from "@/features/week/shortcuts";
import { useShell } from "./shell-context";
import { NAV_SHORTCUTS, SHORTCUTS } from "./shortcuts";

export function ShortcutsDialog() {
  const t = useTranslations();
  const { helpOpen, setHelpOpen } = useShell();

  const rows: { label: string; keys: string }[] = [
    { label: t("shortcuts.palette"), keys: SHORTCUTS.palette },
    { label: t("shortcuts.quickAdd"), keys: SHORTCUTS.quickAdd },
    { label: t("shortcuts.help"), keys: SHORTCUTS.help },
    { label: t("shortcuts.focusMode"), keys: SHORTCUTS.focusMode },
    { label: t("shortcuts.voiceAdd"), keys: SHORTCUTS.voiceAdd },
    { label: t("shortcuts.buddyChat"), keys: SHORTCUTS.buddyChat },
    { label: t("shortcuts.pebbleMode"), keys: SHORTCUTS.pebbleMode },
    { label: t("shortcuts.breathe"), keys: SHORTCUTS.breathe },
    { label: t("shortcuts.focusSession"), keys: SHORTCUTS.focusSession },
    { label: t("shortcuts.moodCheckIn"), keys: SHORTCUTS.moodCheckIn },
  ];
  const goRows = NAV_SHORTCUTS.map((n) => ({ label: t(`nav.${n.key}`), keys: n.keys }));

  const pageRows: { id: string; label: string; keys: string[] }[] = [
    { id: "weekNav", label: t("shortcuts.pages.weekNav"), keys: [WEEK_KEYS.previous, WEEK_KEYS.next] },
    { id: "weekToday", label: t("shortcuts.pages.weekToday"), keys: [WEEK_KEYS.thisWeek] },
    { id: "allSearch", label: t("shortcuts.pages.allSearch"), keys: ["/"] },
    { id: "waitingFollowUp", label: t("shortcuts.pages.waitingFollowUp"), keys: ["u"] },
    { id: "waitingResolve", label: t("shortcuts.pages.waitingResolve"), keys: ["r"] },
    { id: "newProject", label: t("shortcuts.pages.newProject"), keys: ["n"] },
    { id: "newMeeting", label: t("shortcuts.pages.newMeeting"), keys: ["n"] },
    { id: "boardToggle", label: t("shortcuts.pages.boardToggle"), keys: ["l"] },
    { id: "boardSelect", label: t("shortcuts.pages.boardSelect"), keys: ["j", "k", "←", "→"] },
    { id: "boardMove", label: t("shortcuts.pages.boardMove"), keys: ["shift+←", "shift+→"] },
    { id: "timelineSelect", label: t("shortcuts.pages.timelineSelect"), keys: ["j", "k"] },
    { id: "timelineMove", label: t("shortcuts.pages.timelineMove"), keys: ["←", "→", "shift+←", "shift+→"] },
    { id: "timelineResize", label: t("shortcuts.pages.timelineResize"), keys: ["alt+←", "alt+→"] },
    { id: "timelineEdit", label: t("shortcuts.pages.timelineEdit"), keys: ["enter"] },
    { id: "timelineReorder", label: t("shortcuts.pages.timelineReorder"), keys: ["alt+↑", "alt+↓"] },
    { id: "timelineMenu", label: t("shortcuts.pages.timelineMenu"), keys: ["shift+f10"] },
    { id: "timelineZoom", label: t("shortcuts.pages.timelineZoom"), keys: ["+", "-", "0"] },
    { id: "timelineFull", label: t("shortcuts.pages.timelineFull"), keys: ["f"] },
    { id: "timelineExport", label: t("shortcuts.pages.timelineExport"), keys: ["shift+e"] },
    { id: "lineToTask", label: t("shortcuts.pages.lineToTask"), keys: ["mod+enter"] },
    { id: "routineNext", label: t("shortcuts.pages.routineNext"), keys: ["enter"] },
    { id: "routineSkip", label: t("shortcuts.pages.routineSkip"), keys: ["s"] },
    { id: "routinePause", label: t("shortcuts.pages.routinePause"), keys: ["escape"] },
  ];

  return (
    <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("shortcuts.title")}</DialogTitle>
        </DialogHeader>
        <div className="-mx-1 max-h-[70dvh] overflow-y-auto px-1">
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.keys} className="flex items-center justify-between py-2 text-sm">
                <span>{r.label}</span>
                <Shortcut keys={r.keys} />
              </li>
            ))}
          </ul>
          <h3 className="mt-5 mb-1 text-xs font-medium text-muted-foreground">{t("palette.groupNavigation")}</h3>
          <ul className="divide-y divide-border">
            {goRows.map((r) => (
              <li key={r.keys} className="flex items-center justify-between py-2 text-sm">
                <span>{r.label}</span>
                <Shortcut keys={r.keys} />
              </li>
            ))}
          </ul>
          <h3 className="mt-5 mb-1 text-xs font-medium text-muted-foreground">{t("tasks.shortcuts.section")}</h3>
          <ul className="divide-y divide-border">
            {TASK_LIST_SHORTCUTS.map((s) => (
              <li key={s.id} className="flex items-center justify-between py-2 text-sm">
                <span>{t(`tasks.shortcuts.${s.id}`)}</span>
                <span className="flex items-center gap-1.5">
                  {s.keys.map((k) => (
                    <Shortcut key={k} keys={k} />
                  ))}
                </span>
              </li>
            ))}
          </ul>
          <h3 className="mt-5 mb-1 text-xs font-medium text-muted-foreground">{t("shortcuts.pages.section")}</h3>
          <ul className="divide-y divide-border">
            {pageRows.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-4 py-2 text-sm">
                <span>{r.label}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {r.keys.map((k) => (
                    <Shortcut key={k} keys={k} />
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
