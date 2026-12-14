"use client";

import { HeartHandshake, Wind } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { closeCareLine, dismissCheckIn } from "./actions";
import { CheckInForm, useCheckIn } from "./check-in-form";

const CARD = "rounded-2xl border border-primary/15 bg-accent/50 px-5 py-4";
const enter = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, height: 0, marginTop: 0, marginBottom: 0, overflow: "hidden" },
  transition: { duration: 0.35, ease: "easeOut" },
} as const;

/** "How are you today?" on Today: one tap on a face is enough; tags and a note are optional. */
export function MoodCardView() {
  const t = useTranslations("mood");
  const router = useRouter();
  const [hidden, setHidden] = useState(false);
  const checkIn = useCheckIn({ mood: null, tags: [], note: "" });

  async function notToday() {
    setHidden(true);
    const res = await dismissCheckIn(true).catch(() => ({ ok: false as const }));
    if (!res.ok) {
      setHidden(false);
      toast.error(t("form.error"));
      return;
    }
    toast(t("card.dismissed"), {
      action: {
        label: t("card.undo"),
        onClick: () => {
          setHidden(false);
          void dismissCheckIn(false);
        },
      },
    });
  }

  function finish() {
    setHidden(true);
    router.refresh();
  }

  return (
    <AnimatePresence initial={false}>
      {!hidden && (
        <motion.section {...enter} aria-labelledby="mood-card-title" className={CARD}>
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p id="mood-card-title" className="font-medium">
                {t("question")}
              </p>
              <p className="text-sm text-muted-foreground">{t("card.body")}</p>
            </div>
            {checkIn.changed ? (
              <Button variant="ghost" size="sm" onClick={checkIn.undo} className="h-9 shrink-0 text-muted-foreground sm:h-8">
                {t("form.undo")}
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => void notToday()} className="h-9 shrink-0 text-muted-foreground sm:h-8">
                {t("card.notToday")}
              </Button>
            )}
          </div>
          <CheckInForm checkIn={checkIn} onDone={finish} />
        </motion.section>
      )}
    </AnimatePresence>
  );
}

/**
 * Shown at most once in two weeks when most check-ins were rough or low. No scores, no diagnosis.
 * Once closed, today's check-in card (if still due) takes its place.
 */
export function CareCardView({ thenCheckIn }: { thenCheckIn: boolean }) {
  const t = useTranslations("mood.care");
  const [hidden, setHidden] = useState(false);

  function close() {
    setHidden(true);
    void closeCareLine();
  }

  return (
    <AnimatePresence initial={false} mode="wait">
      {hidden ? (
        thenCheckIn && <MoodCardView key="check-in" />
      ) : (
        <motion.section key="care" {...enter} aria-labelledby="care-card-title" className={CARD}>
          <div className="flex items-start gap-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-background/70 text-primary">
              <HeartHandshake className="size-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <p id="care-card-title" className="font-medium">
                {t("title")}
              </p>
              <p className="text-sm text-muted-foreground">{t("body")}</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" onClick={close} className="h-11 text-muted-foreground sm:h-8">
              {t("close")}
            </Button>
            <Button variant="outline" asChild className="h-11 rounded-xl sm:h-8">
              <Link href="/routines/run/breathe?from=today" onClick={close}>
                <Wind /> {t("breathe")}
              </Link>
            </Button>
            <Button asChild className="h-11 rounded-xl px-4 sm:h-8">
              <Link href="/routines/run/reset?from=today" onClick={close}>
                {t("reset")}
              </Link>
            </Button>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
