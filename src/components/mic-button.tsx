"use client";

import { Mic } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  setVoiceLang,
  useSpeechToText,
  VOICE_LANGS,
  type SpeechError,
} from "@/lib/speech/use-speech-to-text";
import { buddy } from "@/features/buddy/store";

const ERROR_KEY = {
  "not-allowed": "errorNotAllowed",
  unavailable: "errorUnavailable",
  "no-speech": "errorNoSpeech",
  network: "errorNetwork",
  other: "errorOther",
} as const satisfies Record<SpeechError, string>;

/**
 * Microphone toggle for dictation. Renders nothing where the browser has no speech recognition.
 * `onFinal` gets each finished phrase; `onInterim` the live, unfinished words (for previews).
 */
export function MicButton({
  onFinal,
  onInterim,
  onEnd,
  continuous = false,
  silenceMs,
  autoStart = false,
  showLanguage = true,
  size = "md",
  className,
}: {
  onFinal: (text: string) => void;
  onInterim?: (text: string) => void;
  onEnd?: () => void;
  continuous?: boolean;
  /** With `continuous`: stop on its own after this much silence. */
  silenceMs?: number;
  /** Start listening as soon as it mounts (e.g. quick add opened by voice). */
  autoStart?: boolean;
  showLanguage?: boolean;
  /** `touch`: big tap targets on phones, `md` from the sm breakpoint up. */
  size?: "sm" | "md" | "touch";
  className?: string;
}) {
  const t = useTranslations("shell.voice");
  const speech = useSpeechToText({ onFinal, onEnd, continuous, silenceMs });
  const { supported, listening, interim, error, start, toggle, lang } = speech;
  // The buddy talks along while the mic listens.
  useEffect(() => (listening ? buddy.listen() : undefined), [listening]);

  useEffect(() => {
    onInterim?.(interim);
  }, [interim, onInterim]);

  useEffect(() => {
    if (autoStart && supported) start();
    // Only on mount / once support is known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported]);

  useEffect(() => {
    if (error && error !== "no-speech") toast.error(t(ERROR_KEY[error]));
    else if (error === "no-speech") toast(t(ERROR_KEY[error]));
  }, [error, t]);

  if (!supported) return null;

  const short = lang.slice(0, 2).toUpperCase();
  const nextLang = VOICE_LANGS[(VOICE_LANGS.indexOf(lang) + 1) % VOICE_LANGS.length];

  return (
    <span className={cn("inline-flex shrink-0 items-center gap-0.5", size === "touch" && "max-sm:gap-2", className)}>
      {showLanguage && (
        <button
          type="button"
          onClick={() => setVoiceLang(nextLang)}
          disabled={listening}
          title={t("language", { lang: short })}
          aria-label={t("language", { lang: short })}
          className={cn(
            "rounded-md px-1 py-0.5 text-[10px] font-semibold tracking-wide text-muted-foreground hover:text-foreground disabled:opacity-50",
            size === "touch" &&
              "max-sm:h-11 max-sm:min-w-11 max-sm:rounded-xl max-sm:bg-muted/60 max-sm:px-3 max-sm:text-xs max-sm:active:scale-95",
          )}
        >
          {short}
        </button>
      )}
      <button
        type="button"
        onClick={toggle}
        aria-pressed={listening}
        aria-label={listening ? t("stop") : t("start")}
        title={listening ? t("stop") : t("start")}
        className={cn(
          "relative grid place-items-center rounded-full transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          size === "md" ? "size-9 md:size-8" : size === "touch" ? "size-12 sm:size-8" : "size-8 md:size-7",
          size === "touch" && !listening && "max-sm:bg-muted/60 max-sm:active:scale-95",
          listening
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
        )}
      >
        <AnimatePresence>
          {listening && (
            <motion.span
              aria-hidden
              className="absolute inset-0 rounded-full bg-primary/40"
              initial={{ scale: 1, opacity: 0.6 }}
              animate={{ scale: 1.7, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.3, repeat: Infinity, ease: "easeOut" }}
            />
          )}
        </AnimatePresence>
        <Mic className={cn("relative size-4", size === "touch" && "max-sm:size-5")} />
      </button>
    </span>
  );
}
