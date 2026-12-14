"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { getTodayMood, type TodayMood } from "./actions";
import { CheckInForm, moodDigit, useCheckIn } from "./check-in-form";
import { checkInDialog, useCheckInDialog } from "./store";

/** Mounted once in the shell: the "How are you today?" dialog (`Shift+M`, palette). */
export function CheckInHost() {
  const t = useTranslations("mood.dialog");
  const router = useRouter();
  const open = useCheckInDialog();
  const [initial, setInitial] = useState<TodayMood | null>(null);

  useEffect(() => {
    if (!open) return;
    let stale = false;
    getTodayMood()
      .then((m) => !stale && setInitial(m))
      .catch(() => !stale && setInitial({ mood: null, tags: [], note: "" }));
    return () => {
      stale = true;
    };
  }, [open]);

  function onOpenChange(next: boolean) {
    if (next) return;
    checkInDialog.close();
    setInitial(null);
    // The Today card and the evening step read the check-in on the server.
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="text-center">{t("title")}</DialogTitle>
          <DialogDescription className="text-center">{t("description")}</DialogDescription>
        </DialogHeader>
        {initial ? (
          <DialogForm initial={initial} onDone={() => onOpenChange(false)} />
        ) : (
          <Skeleton className="mx-auto h-16 w-72 rounded-xl" />
        )}
      </DialogContent>
    </Dialog>
  );
}

function DialogForm({ initial, onDone }: { initial: TodayMood; onDone: () => void }) {
  const t = useTranslations("mood.form");
  const checkIn = useCheckIn(initial);
  const pick = useRef(checkIn.pick);
  useEffect(() => {
    pick.current = checkIn.pick;
  });

  // 1–5 picks a face wherever focus is in the dialog (it starts on the close button), unless typing.
  // Start on the faces (the picked one, else "Okay"), not on the close button.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("[role=radio][tabindex='0']")?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const level = moodDigit(e);
      if (level === null) return;
      e.preventDefault();
      void pick.current(level);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div ref={box} className="pt-2">
      <CheckInForm checkIn={checkIn} onDone={onDone} />
      <p className="mt-3 hidden text-center text-xs text-muted-foreground [@media(pointer:fine)]:block">{t("keys")}</p>
    </div>
  );
}
