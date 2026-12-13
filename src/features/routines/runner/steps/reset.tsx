"use client";

import { CalendarRange, Sunrise } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { BreathCircle } from "@/features/mindful/breath-circle";
import { setFocus } from "@/server/tasks/actions";
import { isLeftover, isOnDay } from "../../lib/pool";
import { RESET_KEEP_MAX } from "../../lib/steps";
import { useRunner, useStepKeys, useStepValue } from "../context";
import { digitIndex, OptionButton, PickRow, StepHeading } from "../ui";
import { EmptyNote, TaskLines } from "./common";

/** Even 4-second breaths: no counting needed when it all feels like a lot. */
const RESET_BREATH = [4, 0, 4, 0] as const;

export function BreatheStep() {
  const t = useTranslations("routines.steps.breathe");
  return (
    <div className="flex flex-col items-center gap-10 pt-4">
      <BreathCircle pattern={RESET_BREATH} />
      <StepHeading title={t("title")} body={t("body")} />
    </div>
  );
}

function useResetTasks() {
  const { tasks, ctx } = useRunner();
  const today = tasks.filter(isOnDay(ctx.today));
  const left = tasks.filter(isLeftover(ctx.today));
  return [...today, ...left];
}

export function EverythingStep() {
  const t = useTranslations("routines.steps.everything");
  const all = useResetTasks();
  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={t("body", { count: all.length })} />
      {all.length > 0 ? (
        <div className="max-h-[50dvh] overflow-y-auto rounded-2xl border border-border/60 bg-card p-2">
          <TaskLines tasks={all} max={40} />
        </div>
      ) : (
        <EmptyNote>{t("empty")}</EmptyNote>
      )}
    </div>
  );
}

function useKeep() {
  const { ctx } = useRunner();
  const all = useResetTasks();
  const initial = all.filter((x) => x.focusDate === ctx.today).map((x) => x.id).slice(0, RESET_KEEP_MAX);
  const [keep, setKeep] = useStepValue<string[]>("keep", initial);
  return { all, keep: keep.filter((id) => all.some((x) => x.id === id)), setKeep };
}

export function PickStep() {
  const t = useTranslations("routines.steps.pick");
  const { all, keep, setKeep } = useKeep();
  const full = keep.length >= RESET_KEEP_MAX;
  const toggle = (id: string) => {
    if (keep.includes(id)) setKeep(keep.filter((x) => x !== id));
    else if (!full) setKeep([...keep, id]);
  };
  useStepKeys((e, typing) => {
    const i = digitIndex(e);
    if (typing || i < 0 || !all[i]) return false;
    toggle(all[i]!.id);
    return true;
  });
  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={t("body")} />
      <p className="text-center text-sm text-muted-foreground">{t("count", { count: keep.length, max: RESET_KEEP_MAX })}</p>
      <div className="space-y-1">
        {all.map((task, i) => (
          <PickRow key={task.id} index={i} selected={keep.includes(task.id)} disabled={full} onToggle={() => toggle(task.id)}>
            {task.title}
          </PickRow>
        ))}
      </div>
    </div>
  );
}

export function RestStep() {
  const t = useTranslations("routines.steps.rest");
  const { actions, next, ctx } = useRunner();
  const { all, keep } = useKeep();
  const rest = all.filter((x) => !keep.includes(x.id));
  const [busy, setBusy] = useState(false);

  async function moveRest(kind: "tomorrow" | "thisWeek") {
    if (busy) return;
    setBusy(true);
    await actions.moveMany(rest, { kind });
    // What stays becomes today's focus (and leftovers come back to today).
    for (const task of all.filter((x) => keep.includes(x.id) && x.focusDate !== ctx.today)) {
      const res = await setFocus(task.id, true);
      if (!res.ok && res.error !== "focus_limit") toast.error(t("error"));
    }
    setBusy(false);
    next();
  }

  useStepKeys((e, typing) => {
    if (typing) return false;
    if (e.key === "1") void moveRest("tomorrow");
    else if (e.key === "2") void moveRest("thisWeek");
    else return false;
    return true;
  });

  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={t("body", { count: rest.length })} />
      {keep.length > 0 && (
        <div className="rounded-2xl bg-accent/50 p-2">
          <p className="px-3 pt-1 text-xs font-medium text-accent-foreground">{t("staying")}</p>
          <TaskLines tasks={all.filter((x) => keep.includes(x.id))} />
        </div>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <OptionButton keyHint="1" icon={Sunrise} onClick={() => void moveRest("tomorrow")}>
          {t("tomorrow")}
        </OptionButton>
        <OptionButton keyHint="2" icon={CalendarRange} onClick={() => void moveRest("thisWeek")}>
          {t("thisWeek")}
        </OptionButton>
      </div>
    </div>
  );
}
