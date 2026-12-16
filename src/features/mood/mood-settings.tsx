"use client";

import { Download, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Row, Section } from "@/features/settings/section";
import { deleteAllMoods, exportMoods, setCheckInEnabled, type MoodExportRow } from "./actions";
import { MOOD_KEYS } from "./lib/mood";

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** date,mood,level,tags,note: one row per check-in. */
function toCsv(rows: MoodExportRow[]) {
  const lines = rows.map((r) =>
    [r.date, String(r.mood), MOOD_KEYS[r.mood], r.tags.join(" "), r.note ?? ""].map(csvCell).join(","),
  );
  return ["date,mood,level,tags,note", ...lines].join("\n");
}

/** Settings → Well-being: the daily check-in, and the user's own mood data (download, delete). */
export function MoodSettingsCard({ checkIn: initial }: { checkIn: boolean }) {
  const t = useTranslations("mood.settings");
  const ts = useTranslations("settings");
  const [checkIn, setCheckIn] = useState(initial);
  const [, startTransition] = useTransition();

  function toggle(on: boolean) {
    setCheckIn(on);
    startTransition(async () => {
      const res = await setCheckInEnabled(on).catch(() => ({ ok: false as const }));
      if (res.ok) return void toast.success(ts("saved"), { id: "settings-saved", duration: 1500 });
      setCheckIn(!on);
      toast.error(ts("saveError"));
    });
  }

  async function download() {
    const rows = await exportMoods().catch(() => null);
    if (!rows) return void toast.error(ts("saveError"));
    if (rows.length === 0) return void toast(t("exportEmpty"));
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "pebble-check-ins.csv" });
    a.click();
    // Some browsers start the download after this tick: revoking right away can cancel it.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <Section id="wellbeing" title={t("title")} description={t("description")}>
      <Row label={t("checkIn")} htmlFor="mood-check-in" hint={t("checkInHint")}>
        <Switch id="mood-check-in" checked={checkIn} onCheckedChange={toggle} />
      </Row>
      <Row label={t("export")} hint={t("exportHint")}>
        <Button variant="outline" className="h-10" onClick={() => void download()}>
          <Download /> {t("exportButton")}
        </Button>
      </Row>
      <Row label={t("delete")} hint={t("deleteHint")}>
        <DeleteMoods />
      </Row>
    </Section>
  );
}

/** Deleting health data for good is one of the few places a confirm step is right. */
function DeleteMoods() {
  const t = useTranslations("mood.settings");
  const ts = useTranslations("settings");
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function confirm() {
    setPending(true);
    const res = await deleteAllMoods().catch(() => ({ ok: false as const }));
    setPending(false);
    if (!res.ok) return void toast.error(ts("saveError"));
    setOpen(false);
    toast.success(t("deleted"));
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-10 text-destructive hover:text-destructive">
          <Trash2 /> {t("deleteButton")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("deleteTitle")}</DialogTitle>
          <DialogDescription>{t("deleteBody")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{t("deleteCancel")}</Button>
          </DialogClose>
          <Button variant="destructive" disabled={pending} onClick={() => void confirm()}>
            {t("deleteConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
