"use client";

import { History, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { TaskView } from "@/features/tasks";
import { moveTasks, updateTask } from "@/server/tasks/actions";
import { restorePlan } from "../lib/last-week";
import type { LastWeek } from "../queries";

/** Per device: the week (its start) whose "Last week" card was dismissed. */
const DISMISS_KEY = "pebble.week.lastWeekDismissed";
const listeners = new Set<() => void>();

function readDismissed() {
  try {
    return localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

function dismiss(weekStart: string) {
  try {
    localStorage.setItem(DISMISS_KEY, weekStart);
  } catch {}
  listeners.forEach((l) => l());
}

function useDismissedWeek() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    readDismissed,
    () => undefined,
  );
}

const MAX_TITLES = 3;

// "Bring last week's leftovers into this week" while the card offers it (palette).
type CarryOffer = { count: number; run: () => void };
let carryOffer: CarryOffer | null = null;
const offerListeners = new Set<() => void>();

function setCarryOffer(next: CarryOffer | null) {
  carryOffer = next;
  offerListeners.forEach((l) => l());
}

export function useCarryOffer() {
  return useSyncExternalStore(
    (l) => {
      offerListeners.add(l);
      return () => offerListeners.delete(l);
    },
    () => carryOffer,
    () => null,
  );
}

/**
 * Top of This Week: how last week went (finished, which projects moved) and an offer to bring its
 * still-open tasks into this week's any-day tray in one step, with one undo for all of them.
 */
export function LastWeekCard({ lastWeek, thisWeekStart }: { lastWeek: LastWeek; thisWeekStart: string }) {
  const t = useTranslations("week.lastWeek");
  const dismissed = useDismissedWeek();
  // Hidden right away after carrying; the server's next render brings the tasks into the tray.
  const [carried, setCarried] = useState<string[]>([]);
  const leftovers = lastWeek.leftovers.filter((x) => !carried.includes(x.id));
  const offering = dismissed !== undefined && dismissed !== thisWeekStart ? leftovers.length : 0;

  const carryRef = useRef<() => void>(() => {});
  useEffect(() => {
    carryRef.current = () => void carry(leftovers);
  });
  useEffect(() => {
    if (offering === 0) return;
    const offer = { count: offering, run: () => carryRef.current() };
    setCarryOffer(offer);
    return () => {
      if (carryOffer === offer) setCarryOffer(null);
    };
  }, [offering]);

  // `undefined` while hydrating: render nothing rather than flash a dismissed card.
  if (dismissed === undefined || dismissed === thisWeekStart) return null;
  if (lastWeek.finished === 0 && leftovers.length === 0) return null;

  async function carry(list: TaskView[]) {
    const ids = list.map((x) => x.id);
    setCarried((c) => [...c, ...ids]);
    const res = await moveTasks(ids, { kind: "week", weekStart: thisWeekStart }).catch(() => null);
    if (!res?.ok) {
      setCarried((c) => c.filter((id) => !ids.includes(id)));
      return void toast.error(t("error"));
    }
    toast(t("carried", { count: ids.length }), {
      action: { label: t("undo"), onClick: () => void undo(list) },
    });
  }

  async function undo(list: TaskView[]) {
    const plan = restorePlan(list);
    const results = await Promise.all(plan.moves.map((m) => moveTasks(m.ids, m.placement).catch(() => null)));
    const timed = await Promise.all(plan.times.map((x) => updateTask(x.id, { scheduledTime: x.time }).catch(() => null)));
    if ([...results, ...timed].some((r) => !r?.ok)) return void toast.error(t("error"));
    const ids = list.map((x) => x.id);
    setCarried((c) => c.filter((id) => !ids.includes(id)));
  }

  const titles = leftovers.slice(0, MAX_TITLES).map((x) => x.title);
  const more = leftovers.length - titles.length;

  return (
    <section
      aria-label={t("title")}
      className="mb-5 flex flex-wrap items-start gap-x-4 gap-y-2 rounded-2xl border border-border/70 bg-card/40 px-4 py-3 text-sm"
    >
      <History className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1">
        <p>
          <span className="font-medium">{t("title")}</span>
          <span className="text-muted-foreground">
            {" · "}
            {t("finished", { count: lastWeek.finished })}
            {lastWeek.moved.length > 0 && (
              <>
                {" · "}
                {t("moved", { projects: lastWeek.moved.join(", ") })}
              </>
            )}
          </span>
        </p>
        {leftovers.length > 0 && (
          <p className="text-muted-foreground">
            {t("leftovers", { count: leftovers.length })}{" "}
            <span className="text-foreground/80">
              {titles.join(", ")}
              {more > 0 && ` ${t("more", { count: more })}`}
            </span>
          </p>
        )}
      </div>
      <div className="ml-auto flex items-center gap-1">
        {leftovers.length > 0 && (
          <Button size="sm" variant="secondary" className="rounded-xl" onClick={() => void carry(leftovers)}>
            {t("carry")}
          </Button>
        )}
        <Button
          size="icon-sm"
          variant="ghost"
          className="text-muted-foreground"
          aria-label={t("dismiss")}
          title={t("dismiss")}
          onClick={() => dismiss(thisWeekStart)}
        >
          <X />
        </Button>
      </div>
    </section>
  );
}
