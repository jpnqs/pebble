"use client";

import { Sparkles, X } from "lucide-react";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { useShell } from "@/components/shell/shell-context";
import { SHORTCUTS } from "@/components/shell/shortcuts";
import { Shortcut } from "@/components/shortcut";
import { Button } from "@/components/ui/button";
import { openQuickAdd } from "@/features/quick-add/use-quick-add";
import { useSpeechSupported } from "@/lib/speech/use-speech-to-text";

const KEY = "pebble:welcome-dismissed";
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function dismiss() {
  localStorage.setItem(KEY, "1");
  listeners.forEach((cb) => cb());
}

/**
 * A gentle first-run card on an empty Today: how to add a task and find everything else.
 * Dismissed for good with "Got it" (or the ×). Hidden on the server to avoid a flash.
 */
export function WelcomeCard() {
  const t = useTranslations("tasks.welcome");
  const { setPaletteOpen, setHelpOpen } = useShell();
  const voice = useSpeechSupported();
  const dismissed = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(KEY) === "1",
    () => true,
  );
  if (dismissed) return null;

  const tips = [
    { keys: SHORTCUTS.quickAdd, text: t("tipAdd"), run: () => openQuickAdd() },
    ...(voice ? [{ keys: SHORTCUTS.voiceAdd, text: t("tipVoice"), run: () => openQuickAdd("", undefined, { voice: true }) }] : []),
    { keys: SHORTCUTS.palette, text: t("tipPalette"), run: () => setPaletteOpen(true) },
    { keys: SHORTCUTS.help, text: t("tipHelp"), run: () => setHelpOpen(true) },
  ];

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: "easeOut" }}
      aria-label={t("title")}
      className="relative rounded-2xl border border-primary/20 bg-accent/40 p-5 focus-mode:hidden"
    >
      <button
        type="button"
        onClick={dismiss}
        aria-label={t("dismiss")}
        className="absolute top-3 right-3 grid size-7 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:top-2 pointer-coarse:right-2 pointer-coarse:size-10"
      >
        <X className="size-4" />
      </button>
      <div className="flex items-start gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
          <Sparkles className="size-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="space-y-0.5 pr-6">
            <h2 className="font-medium">{t("title")}</h2>
            <p className="text-sm text-muted-foreground">{t("body")}</p>
          </div>
          <ul className="grid gap-1 sm:grid-cols-2">
            {tips.map((tip) => (
              <li key={tip.keys}>
                <button
                  type="button"
                  onClick={tip.run}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-background/60"
                >
                  <Shortcut keys={tip.keys} className="hidden md:inline-flex" />
                  <span>{tip.text}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" className="rounded-xl" onClick={() => openQuickAdd(t("example"))}>
              {t("tryIt")}
            </Button>
            <Button size="sm" variant="ghost" className="rounded-xl text-muted-foreground" onClick={dismiss}>
              {t("gotIt")}
            </Button>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
