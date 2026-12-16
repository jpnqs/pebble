"use client";

import { Repeat } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { RoutineEditor } from "@/features/routines/page/routine-editor";
import { routineDraft, type RoutineDraft } from "../lib/routine-draft";

// The offer on screen (a meeting's or project's), so the palette can run it.
let offer: (() => void) | null = null;
const listeners = new Set<() => void>();

function setOffer(next: (() => void) | null) {
  offer = next;
  listeners.forEach((l) => l());
}

/** "Turn into a routine" for the meeting or project on screen, if any (palette). */
export function useRoutineOffer() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => offer,
    () => null,
  );
}

/**
 * Makes a custom checklist routine from task titles: opens the routine editor prefilled (name +
 * steps) so nothing is saved until the user reviews it. Renders nothing without titles.
 */
export function TurnIntoRoutine({ name, titles }: { name: string; titles: string[] }) {
  const t = useTranslations("projects.routine");
  const [draft, setDraft] = useState<RoutineDraft | null>(null);
  const has = titles.length > 0;

  const open = () => setDraft(routineDraft(name, titles));
  // Latest values for the palette without re-registering on every render.
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  });
  useEffect(() => {
    if (!has) return;
    const run = () => latest.current();
    setOffer(run);
    return () => {
      if (offer === run) setOffer(null);
    };
  }, [has]);

  if (!has) return null;
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="font-normal text-muted-foreground"
        onClick={open}
        title={t("hint")}
      >
        <Repeat />
        <span className="hidden sm:inline">{t("action")}</span>
      </Button>
      <RoutineEditor routine={draft} onClose={() => setDraft(null)} />
    </>
  );
}
