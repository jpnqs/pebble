"use client";

import { useTranslations } from "next-intl";
import { Shortcut } from "@/components/shortcut";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useShell } from "./shell-context";
import { NAV_SHORTCUTS, SHORTCUTS } from "./shortcuts";

export function ShortcutsDialog() {
  const t = useTranslations();
  const { helpOpen, setHelpOpen } = useShell();

  const rows: { label: string; keys: string }[] = [
    { label: t("shortcuts.palette"), keys: SHORTCUTS.palette },
    { label: t("shortcuts.quickAdd"), keys: SHORTCUTS.quickAdd },
    { label: t("shortcuts.help"), keys: SHORTCUTS.help },
    ...NAV_SHORTCUTS.map((n) => ({ label: `${t("palette.groupNavigation")} ${t(`nav.${n.key}`)}`, keys: n.keys })),
  ];

  return (
    <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("shortcuts.title")}</DialogTitle>
        </DialogHeader>
        <ul className="divide-y divide-border">
          {rows.map((r) => (
            <li key={r.keys} className="flex items-center justify-between py-2 text-sm">
              <span>{r.label}</span>
              <Shortcut keys={r.keys} />
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
