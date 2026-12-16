"use client";

import { CalendarRange, Check, Cloud, Pin, Sunrise, Timer } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MicButton } from "@/components/mic-button";
import { Input } from "@/components/ui/input";
import { buddy } from "@/features/buddy/store";
import { saveMood } from "@/features/mood/actions";
import { isMoodLevel, reactionFor, type MoodLevel } from "@/features/mood/lib/mood";
import { MoodFaces } from "@/features/mood/mood-faces";
import { addDaysISO } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { saveDailyLog } from "../../actions";
import { isOnDay } from "../../lib/pool";
import { useRunner, useStepCommit, useStepKeys, useStepValue } from "../context";
import { Sorter } from "../sorter";
import { digitIndex, KeyCap, PickRow, StepHeading } from "../ui";
import { EmptyNote, TaskLines } from "./common";
import { EveningRecap } from "./evening-recap";

export function FinishedStep() {
  const t = useTranslations("routines.steps.finished");
  const { tasks, data } = useRunner();
  const done = tasks.filter((x) => x.status === "done");
  const focus = data.focusToday;
  return (
    <div className="flex flex-col items-center gap-8 pt-2">
      <motion.div
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 140, damping: 14, delay: 0.1 }}
        className="relative grid size-20 place-items-center rounded-full bg-accent text-primary"
      >
        {done.length > 0 && (
          <motion.span
            className="absolute inset-0 rounded-full border-2 border-primary/30"
            initial={{ scale: 1, opacity: 0.8 }}
            animate={{ scale: 1.5, opacity: 0 }}
            transition={{ duration: 1.6, ease: "easeOut", delay: 0.3 }}
          />
        )}
        <span className="text-3xl font-semibold tabular-nums">{done.length}</span>
      </motion.div>
      <StepHeading title={t("title", { count: done.length })} body={done.length ? t("body") : t("bodyQuiet")} />
      {focus.sessions > 0 && (
        <p className="-mt-4 flex items-center gap-1.5 text-sm text-muted-foreground">
          <Timer className="size-3.5" />
          {t("focused", { count: focus.sessions, minutes: focus.minutes })}
        </p>
      )}
      {done.length > 0 && <TaskLines tasks={done} max={8} className="w-full" />}
    </div>
  );
}

export function StillOpenStep() {
  const t = useTranslations("routines");
  const { tasks, actions, ctx } = useRunner();
  const items = tasks.filter(isOnDay(ctx.today));
  return (
    <div className="space-y-8">
      <StepHeading title={t("steps.stillOpen.title")} body={t("steps.stillOpen.body")} />
      <Sorter
        id="stillOpen"
        items={items}
        options={[
          { key: "1", label: t("place.tomorrow"), icon: Sunrise, run: (task) => actions.move(task, { kind: "tomorrow" }) },
          { key: "2", label: t("place.thisWeek"), icon: CalendarRange, run: (task) => actions.move(task, { kind: "thisWeek" }) },
          { key: "3", label: t("place.someday"), icon: Cloud, run: (task) => actions.move(task, { kind: "someday" }) },
          { key: "4", label: t("place.keep"), icon: Pin, run: (_task, { leave }) => leave() },
        ]}
      />
    </div>
  );
}

export function BrainDumpStep() {
  const t = useTranslations("routines.steps.brainDump");
  const { actions, data } = useRunner();
  const [value, setValue] = useState("");
  const [dumped, setDumped] = useStepValue<string[]>("dumped", []);

  const dumpedRef = useRef(dumped);
  useEffect(() => {
    dumpedRef.current = dumped;
  });

  function capture(text = value) {
    const title = text.trim().replace(/[.。]+$/, "");
    if (!title) return false;
    void actions.create({ title, placement: { kind: "inbox" } }, "routine:brain-dump");
    dumpedRef.current = [title, ...dumpedRef.current];
    setDumped(dumpedRef.current);
    if (text === value) setValue("");
    return true;
  }

  // Next (or pausing) with something still typed keeps it, just like Enter.
  useStepCommit(() => {
    if (value.trim()) capture();
  });

  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={t("body")} />
      <div className="space-y-2">
        <div className="relative">
          <Input
            autoFocus
            value={value}
            maxLength={500}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              // Enter with text captures; Enter on an empty line falls through to "Next".
              if (e.key === "Enter" && !e.shiftKey && capture()) e.preventDefault();
            }}
            placeholder={t("placeholder")}
            className="h-14 rounded-2xl border-border/70 bg-card px-5 pr-24 text-lg md:h-14 md:text-lg"
          />
          {/* Talk it out: every spoken sentence becomes its own Inbox task. */}
          <MicButton
            onFinal={(phrase) => capture(phrase)}
            continuous
            showLanguage={false}
            className="absolute top-1/2 right-11 -translate-y-1/2"
          />
          <KeyCap className="absolute top-1/2 right-4 -translate-y-1/2">↵</KeyCap>
        </div>
        <p className="text-center text-xs text-muted-foreground">
          {dumped.length > 0 ? t("added", { count: dumped.length }) : t("hint")}
        </p>
      </div>
      {data.ai && (
        <EveningRecap
          onAdded={(titles) => {
            dumpedRef.current = [...titles.reverse(), ...dumpedRef.current];
            setDumped(dumpedRef.current);
          }}
        />
      )}
      <ul className="space-y-1">
        <AnimatePresence initial={false}>
          {dumped.map((title, i) => (
            <motion.li
              key={`${dumped.length - i}-${title}`}
              layout
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm"
            >
              <Check className="size-3.5 shrink-0 text-primary" />
              <span className="min-w-0 truncate">{title}</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

export function EnergyDots({ value, onChange, label }: { value: number | null; onChange: (v: number | null) => void; label: (n: number) => string }) {
  return (
    <div className="flex items-center justify-center gap-3" role="radiogroup">
      {[1, 2, 3, 4, 5].map((n) => {
        const on = value !== null && n <= value;
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={label(n)}
            onClick={() => onChange(value === n ? null : n)}
            className="group grid size-11 place-items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <motion.span
              initial={false}
              animate={{ scale: value === n ? 1.15 : 1 }}
              className={cn(
                "size-5 rounded-full border-[1.5px] transition-colors",
                on ? "border-primary bg-primary" : "border-muted-foreground/40 group-hover:border-primary",
              )}
            />
          </button>
        );
      })}
    </div>
  );
}

export function ReflectionStep() {
  const t = useTranslations("routines.steps.reflection");
  const tr = useTranslations("routines.runner");
  const { data } = useRunner();
  const [energy, setEnergy] = useStepValue<number | null>("energy", data.log.energy);
  const [wentWell, setWentWell] = useStepValue<string>("wentWell", data.log.wentWell ?? "");
  const [gotInWay, setGotInWay] = useStepValue<string>("gotInWay", data.log.gotInWay ?? "");
  const [mood, setMood] = useStepValue<number | null>("mood", data.log.mood);

  /** Saved right away, like the check-in on Today (it is the same check-in), on the day this run belongs to. */
  function pickMood(level: MoodLevel) {
    if (level === mood) return;
    const before = mood;
    setMood(level);
    buddy.feel(reactionFor(level));
    void saveMood({ mood: level }, data.ctx.today)
      .catch(() => ({ ok: false as const }))
      .then((res) => {
        if (res.ok) return;
        setMood(before);
        toast.error(tr("saveError"));
      });
  }

  useStepCommit(() => saveDailyLog({ energy, wentWell, gotInWay }, data.ctx.today));
  useStepKeys((e, typing) => {
    const i = digitIndex(e);
    if (typing || i < 0 || i > 4) return false;
    // With the check-in on, 1–5 picks the mood face; energy stays a tap away.
    if (data.moodCheckIn) pickMood((i + 1) as MoodLevel);
    else setEnergy(i + 1);
    return true;
  });

  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={t("body")} />
      {data.moodCheckIn && (
        <div className="space-y-2">
          <p className="text-center text-sm font-medium text-muted-foreground">{t("mood")}</p>
          <MoodFaces value={isMoodLevel(mood) ? mood : null} onChange={pickMood} size="sm" />
        </div>
      )}
      <div className="space-y-2">
        <p className="text-center text-sm font-medium text-muted-foreground">{t("energy")}</p>
        <EnergyDots value={energy} onChange={setEnergy} label={(n) => t("energyLevel", { level: n })} />
      </div>
      <div className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-muted-foreground">{t("wentWell")}</span>
          <Input value={wentWell} maxLength={1000} onChange={(e) => setWentWell(e.target.value)} className="h-12 rounded-xl bg-card px-4 md:h-11" />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-muted-foreground">{t("gotInWay")}</span>
          <Input value={gotInWay} maxLength={1000} onChange={(e) => setGotInWay(e.target.value)} className="h-12 rounded-xl bg-card px-4 md:h-11" />
        </label>
      </div>
    </div>
  );
}

export function TomorrowStep() {
  const t = useTranslations("routines.steps.tomorrow");
  const { tasks, ctx, actions } = useRunner();
  const tomorrow = addDaysISO(ctx.today, 1);
  const planned = tasks.filter(isOnDay(tomorrow));
  const stillToday = tasks.filter(isOnDay(ctx.today));
  const candidates = [...planned, ...stillToday];
  const [first, setFirst] = useStepValue<string | null>("firstTaskId", null);

  function pick(id: string) {
    if (first === id) return setFirst(null);
    const task = candidates.find((x) => x.id === id);
    if (task && task.scheduledDate !== tomorrow) void actions.move(task, { kind: "tomorrow" });
    setFirst(id);
  }

  useStepKeys((e, typing) => {
    const i = digitIndex(e);
    if (typing || i < 0 || !candidates[i]) return false;
    pick(candidates[i]!.id);
    return true;
  });

  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={candidates.length ? t("body") : undefined} />
      {candidates.length === 0 ? (
        <EmptyNote icon={Sunrise}>{t("empty")}</EmptyNote>
      ) : (
        <div className="space-y-1">
          {candidates.map((task, i) => (
            <PickRow
              key={task.id}
              index={i}
              selected={first === task.id}
              onToggle={() => pick(task.id)}
              meta={first === task.id ? t("picked") : task.scheduledDate !== tomorrow ? t("fromToday") : undefined}
            >
              {task.title}
            </PickRow>
          ))}
        </div>
      )}
    </div>
  );
}
