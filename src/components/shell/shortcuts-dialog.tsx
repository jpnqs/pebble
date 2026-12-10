"use client";

import { useTranslations } from "next-intl";
import { Shortcut } from "@/components/shortcut";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TASK_LIST_SHORTCUTS } from "@/features/tasks/shortcuts";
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
    ...NAV_SHORTCUTS.map((n) => ({ label: `${t("palette.groupNavigation")} ${t(`nav.${n.key}`)}`, keys: n.keys })),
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
        </div>
      </DialogContent>
    </Dialog>
  );
}
