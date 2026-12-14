"use client";

import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { buddy } from "@/features/buddy/store";
import { saveMood, type TodayMood } from "./actions";
import { cleanTags, MOOD_NOTE_MAX, MOOD_TAGS, reactionFor, type MoodLevel } from "./lib/mood";
import { MoodFaces } from "./mood-faces";

/**
 * Today's check-in, saved as it changes: the tap on a face is the check-in (Pebble reacts, undo in a
 * toast); tags save on toggle, the note on blur or Done. Inside a modal dialog the toast can't be
 * clicked, so `undo: false` leaves the button out (picking another face is the undo there).
 */
export function useCheckIn(initial: TodayMood, { undo = true }: { undo?: boolean } = {}) {
  const t = useTranslations("mood.form");
  const [state, setState] = useState(initial);
  const saved = useRef(initial);

  async function persist(patch: Parameters<typeof saveMood>[0], next: TodayMood, previous: TodayMood) {
    setState(next);
    const res = await saveMood(patch).catch(() => ({ ok: false as const, error: "network" }));
    if (res.ok) {
      saved.current = next;
      return true;
    }
    setState(previous);
    toast.error(t("error"));
    return false;
  }

  async function pick(mood: MoodLevel) {
    if (mood === state.mood) return;
    const previous = state;
    buddy.feel(reactionFor(mood));
    const ok = await persist({ mood }, { ...state, mood }, previous);
    if (!ok) return;
    if (!undo) return void toast(t("saved"), { id: "mood-saved" });
    toast(t("saved"), {
      id: "mood-saved",
      action: {
        label: t("undo"),
        onClick: () => {
          const restore = previous.mood === null ? { mood: null } : { mood: previous.mood, tags: previous.tags, note: previous.note };
          void persist(restore, previous, saved.current);
        },
      },
    });
  }

  function setTags(tags: string[]) {
    const next = { ...state, tags: cleanTags(tags) };
    void persist({ tags: next.tags }, next, state);
  }

  function setNote(note: string) {
    setState((s) => ({ ...s, note }));
  }

  /** Saves the note if it changed. */
  function commitNote() {
    if (state.mood === null || state.note.trim() === (saved.current.note ?? "").trim()) return;
    void persist({ note: state.note }, state, saved.current);
  }

  return { state, pick, setTags, setNote, commitNote };
}

/** Faces first; tags and a note slide in once a face is picked. */
export function CheckInForm({
  checkIn,
  onDone,
  className,
}: {
  checkIn: ReturnType<typeof useCheckIn>;
  onDone?: () => void;
  className?: string;
}) {
  const t = useTranslations("mood");
  const { state, pick, setTags, setNote, commitNote } = checkIn;

  return (
    <div className={className}>
      <MoodFaces value={state.mood} onChange={(level) => void pick(level)} />
      <AnimatePresence initial={false}>
        {state.mood !== null && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <div className="space-y-4 pt-5">
              <div className="space-y-2">
                <p className="text-center text-sm text-muted-foreground">{t("form.more")}</p>
                <ToggleGroup
                  type="multiple"
                  variant="outline"
                  size="sm"
                  value={state.tags}
                  onValueChange={setTags}
                  aria-label={t("form.tagsLabel")}
                  className="flex flex-wrap justify-center gap-1.5"
                >
                  {MOOD_TAGS.map((tag) => (
                    <ToggleGroupItem
                      key={tag}
                      value={tag}
                      className="h-9 rounded-full! border px-3 data-[state=on]:border-primary/40 data-[state=on]:bg-accent sm:h-8"
                    >
                      {t(`tags.${tag}`)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <Input
                value={state.note}
                maxLength={MOOD_NOTE_MAX}
                placeholder={t("form.note")}
                aria-label={t("form.note")}
                onChange={(e) => setNote(e.target.value)}
                onBlur={commitNote}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitNote();
                    onDone?.();
                  }
                }}
                className="h-11 rounded-xl bg-card px-4"
              />
              {onDone && (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground">{t("form.private")}</p>
                  <Button
                    type="button"
                    onClick={() => {
                      commitNote();
                      onDone();
                    }}
                    className="h-10 rounded-xl px-5 sm:h-9"
                  >
                    {t("form.done")}
                  </Button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** 1–5 picks a face, unless the user is typing. Returns true when handled. */
export function moodDigit(e: KeyboardEvent | React.KeyboardEvent): MoodLevel | null {
  const target = e.target as HTMLElement | null;
  if (target?.closest("input, textarea, [contenteditable=true]")) return null;
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const n = Number(e.key);
  return n >= 1 && n <= 5 ? (n as MoodLevel) : null;
}
