"use client";

import { Share, SquarePlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BrandMark } from "@/components/brand";
import { setInstallSteps, useInstallSteps, useInstallWay } from "./install";

/** Steps for adding Pebble to the Home Screen (iPhone, iPad) or the Dock (Safari on Mac). Mounted once in the shell. */
export function InstallDialog() {
  const t = useTranslations("buddy.install");
  const open = useInstallSteps();
  const way = useInstallWay();
  const mac = way === "mac";
  const steps = mac ? (["macFile", "macAdd"] as const) : (["iosShare", "iosAdd", "iosConfirm"] as const);

  return (
    <Dialog open={open} onOpenChange={setInstallSteps}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader className="items-center text-center sm:items-center sm:text-center">
          <BrandMark className="mb-1 size-12" />
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{mac ? t("macIntro") : t("iosIntro")}</DialogDescription>
        </DialogHeader>
        <ol className="space-y-2.5">
          {steps.map((step, i) => (
            <li key={step} className="flex items-start gap-3 rounded-xl bg-muted/50 px-3 py-2.5 text-sm">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-medium text-primary">
                {i + 1}
              </span>
              <span className="pt-0.5 leading-snug">
                {t.rich(step, {
                  share: () => <Share aria-label={t("shareIcon")} className="mx-0.5 inline size-4 -translate-y-px text-primary" />,
                  add: () => <SquarePlus aria-hidden className="mx-0.5 inline size-4 -translate-y-px text-primary" />,
                  b: (chunks) => <strong className="font-medium">{chunks}</strong>,
                })}
              </span>
            </li>
          ))}
        </ol>
        {!mac && <p className="text-center text-xs text-muted-foreground">{t("iosNote")}</p>}
      </DialogContent>
    </Dialog>
  );
}
