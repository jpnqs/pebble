"use client";

import { ListChecks, Moon, Sparkles, Sunrise } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { dismissRoutine, undismissRoutine } from "./actions";
import type { RoutineCard } from "./lib/card";

const ICONS = { morning: Sunrise, evening: Moon, weekly: Sparkles, custom: ListChecks } as const;

export function RoutineCardView({ card }: { card: RoutineCard }) {
  const t = useTranslations("routines.card");
  const [hidden, setHidden] = useState(false);
  const key = card.kind === "custom" ? card.id : card.kind;
  const Icon = ICONS[card.kind];
  const title = card.kind === "custom" ? card.name : t(`${card.kind}.title`);
  const body = t(`${card.kind}.body`);

  async function notToday() {
    setHidden(true);
    const res = await dismissRoutine(key);
    if (!res.ok) {
      setHidden(false);
      toast.error(t("error"));
      return;
    }
    toast(t("dismissed"), {
      action: {
        label: t("undo"),
        onClick: () => {
          setHidden(false);
          void undismissRoutine(key);
        },
      },
    });
  }

  return (
    <AnimatePresence initial={false}>
      {!hidden && (
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, height: 0, marginTop: 0, marginBottom: 0, overflow: "hidden" }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="flex flex-col gap-4 rounded-2xl border border-primary/15 bg-accent/50 px-5 py-4 sm:flex-row sm:items-center"
        >
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-background/70 text-primary">
              <Icon className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="font-medium">{title}</p>
              <p className="text-sm text-muted-foreground">{body}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:shrink-0">
            <Button variant="ghost" onClick={() => void notToday()} className="h-11 flex-1 text-muted-foreground sm:h-8 sm:flex-none">
              {t("notToday")}
            </Button>
            <Button asChild className="h-11 flex-1 rounded-xl px-4 sm:h-8 sm:flex-none">
              <Link href={`/routines/run/${key}?from=today`}>{t("start")}</Link>
            </Button>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
