"use client";

import { Mic, Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { Shortcut } from "@/components/shortcut";
import { openQuickAdd } from "@/features/quick-add/use-quick-add";
import { useSpeechSupported } from "@/lib/speech/use-speech-to-text";
import { setFocusMode, useFocusMode } from "./focus-mode";
import { SHORTCUTS } from "./shortcuts";

/** The small floating pill shown in focus mode: capture, and the way back out. */
export function FocusModeBar() {
  const t = useTranslations("shell");
  const on = useFocusMode();
  const voice = useSpeechSupported();

  return (
    <AnimatePresence>
      {on && (
        <motion.div
          role="region"
          aria-label={t("focusMode.label")}
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.96 }}
          transition={{ type: "spring", stiffness: 380, damping: 28 }}
          className="fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 mx-auto flex w-fit items-center gap-1 rounded-full border border-border/70 bg-background/90 p-1.5 pl-4 shadow-lg shadow-foreground/5 backdrop-blur"
        >
          <span className="flex items-center gap-2 pr-2 text-sm text-muted-foreground">
            <motion.span
              aria-hidden
              className="size-2 rounded-full bg-primary"
              animate={{ opacity: [1, 0.35, 1], scale: [1, 0.8, 1] }}
              transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
            />
            <span className="font-medium text-foreground">{t("focusMode.label")}</span>
            <span className="hidden sm:inline">· {t("focusMode.line")}</span>
          </span>
          <button
            type="button"
            onClick={() => openQuickAdd()}
            aria-label={t("focusMode.add")}
            title={t("focusMode.add")}
            className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          >
            <Plus className="size-4" />
          </button>
          {voice && (
            <button
              type="button"
              onClick={() => openQuickAdd("", undefined, { voice: true })}
              aria-label={t("voice.start")}
              title={t("voice.start")}
              className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            >
              <Mic className="size-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setFocusMode(false)}
            aria-label={t("focusMode.exit")}
            title={t("focusMode.exit")}
            className="flex h-9 items-center gap-1.5 rounded-full px-3 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          >
            <X className="size-4" />
            <span className="hidden sm:inline-flex">
              <Shortcut keys={SHORTCUTS.focusMode} />
            </span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
