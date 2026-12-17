"use client";

import { motion } from "motion/react";
import { useTranslations } from "next-intl";

const ROWS = ["when", "week", "time", "due", "project", "phase", "person", "private", "waiting", "priority", "estimate", "focus", "repeat", "literal"] as const;

/** Small expandable syntax reference under the quick-add input. */
export function CheatSheet() {
  const t = useTranslations("quickAdd.cheat");
  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      className="overflow-hidden bg-muted/40"
    >
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 px-4 pt-1 pb-3 text-xs sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {ROWS.map((row) => (
          <div key={row} className="contents">
            <dt className="truncate font-mono text-foreground/80" title={t(`rows.${row}.syntax`)}>
              {t(`rows.${row}.syntax`)}
            </dt>
            <dd className="text-muted-foreground">{t(`rows.${row}.meaning`)}</dd>
          </div>
        ))}
      </dl>
    </motion.div>
  );
}
