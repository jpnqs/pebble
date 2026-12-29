"use client";

import { format, parseISO } from "date-fns";
import { Check, Cloud, Hourglass, Moon, Sun, Sunrise, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { taskDetail, TaskRow, useDuration, useTaskMenu } from "@/features/tasks";
import { MAX_FOCUS } from "@/lib/tasks/placement";
import { capacityCheck } from "../../lib/capacity";
import { isLeftover, isOnDay, isWaiting, isWeekTray } from "../../lib/pool";
import { saveDailyLog } from "../../actions";
import { useRunner, useStepCommit, useStepKeys, useStepValue } from "../context";
import { Sorter } from "../sorter";
import { useTodayOrLater } from "../today-or-later";
import { digitIndex, KeyCap, OptionButton, PickRow, StepHeading } from "../ui";
import { EmptyNote, WaitingList } from "./common";

export function GreetingStep() {
  const t = useTranslations("routines.steps.greeting");
  const { data, tasks } = useRunner();
  const date = format(parseISO(data.ctx.today), "EEEE, d MMMM");
  // Last night's wrap-up, carried into the morning: what went well, and the task picked for today.
  const picked = data.lastNightPick ? tasks.find((x) => x.id === data.lastNightPick && x.status === "open") : undefined;
  const wentWell = data.lastNightWentWell;
  return (
    <div className="flex flex-col items-center gap-8 pt-6">
      <motion.span
        initial={{ scale: 0.6, opacity: 0, rotate: -20 }}
        animate={{ scale: 1, opacity: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 120, damping: 14, delay: 0.1 }}
        className="grid size-16 place-items-center rounded-full bg-accent text-primary"
      >
        <Sunrise className="size-8" />
      </motion.span>
      <StepHeading
        title={data.firstName ? t("title", { name: data.firstName }) : t("titleNoName")}
        body={t("body", { date })}
      />
      {(wentWell || picked) && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.35 }}
          className="w-full max-w-md space-y-2 rounded-2xl border border-border/60 bg-card px-4 py-3 text-sm"
        >
          {wentWell && (
            <figure className="space-y-0.5">
              <figcaption className="text-xs text-muted-foreground">{t("wentWell")}</figcaption>
              <blockquote className="line-clamp-3 italic">“{wentWell}”</blockquote>
            </figure>
          )}
          {picked && (
            <p className="flex items-center gap-2">
              <Moon className="size-3.5 shrink-0 text-primary" />
              <span className="text-muted-foreground">{t("picked")}</span>
              <span className="min-w-0 truncate font-medium">{picked.title}</span>
            </p>
          )}
        </motion.div>
      )}
    </div>
  );
}

export function LeftoversStep() {
  const t = useTranslations("routines");
  const { tasks, actions, ctx } = useRunner();
  const items = tasks.filter(isLeftover(ctx.today));
  return (
    <div className="space-y-8">
      <StepHeading title={t("steps.leftovers.title")} body={t("steps.leftovers.body")} />
      <Sorter
        id="leftovers"
        items={items}
        swipe={useTodayOrLater()}
        options={[
          { key: "1", label: t("place.tomorrow"), icon: Sunrise, run: (task) => actions.move(task, { kind: "tomorrow" }) },
          { key: "2", label: t("place.someday"), icon: Cloud, run: (task) => actions.move(task, { kind: "someday" }) },
          { key: "3", label: t("place.done"), icon: Check, run: (task) => actions.complete(task) },
          { key: "4", label: t("place.drop"), icon: Trash2, run: (task) => actions.remove(task) },
        ]}
        footer={
          items.length > 1 && (
            <OptionButton tone="quiet" icon={Sun} onClick={() => void actions.moveMany(items, { kind: "today" })}>
              {t("steps.leftovers.allToday")}
            </OptionButton>
          )
        }
      />
    </div>
  );
}

/** This week's tray, one card at a time: today, or leave it in the week. */
export function FromWeekStep() {
  const t = useTranslations("routines");
  const { tasks, actions, data } = useRunner();
  // Only what was already in the tray when the routine opened: an inbox item just sent to
  // "later" lands in the tray too, and shouldn't be asked about twice.
  const inTray = isWeekTray(data.ctx.weekStart);
  const startedInTray = new Set(data.tasks.filter(inTray).map((x) => x.id));
  const items = tasks.filter((x) => inTray(x) && startedInTray.has(x.id));
  // "Later" keeps it in this week: just move past it.
  const swipe = useTodayOrLater((_, { leave }) => leave());
  return (
    <div className="space-y-8">
      <StepHeading title={t("steps.fromWeek.title")} body={t("steps.fromWeek.body")} />
      <Sorter
        id="fromWeek"
        items={items}
        swipe={swipe}
        options={[
          { key: "1", label: t("place.tomorrow"), icon: Sunrise, run: (task) => actions.move(task, { kind: "tomorrow" }) },
          { key: "2", label: t("place.someday"), icon: Cloud, run: (task) => actions.move(task, { kind: "someday" }) },
          { key: "3", label: t("place.done"), icon: Check, run: (task) => actions.complete(task) },
        ]}
      />
    </div>
  );
}

export function TodayStep() {
  const t = useTranslations("routines.steps.today");
  const { tasks, ctx, actions } = useRunner();
  const taskMenu = useTaskMenu(ctx);
  const today = tasks.filter(isOnDay(ctx.today));
  const followUps = tasks.filter(isWaiting(ctx.today));
  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={t("body", { count: today.length })} />
      {today.length > 0 ? (
        <div className="space-y-0.5 rounded-2xl border border-border/60 bg-card p-2">
          {today.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              ctx={ctx}
              showDate={false}
              onToggle={() => void actions.complete(task)}
              onOpen={() => taskDetail.open(task.id)}
              onToggleFocus={() => void actions.toggleFocus(task)}
              menu={() => taskMenu(task)}
              actions={
                <button
                  type="button"
                  title={t("tomorrow")}
                  aria-label={t("tomorrow")}
                  onClick={(e) => {
                    e.stopPropagation();
                    void actions.move(task, { kind: "tomorrow" });
                  }}
                  className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground md:size-7"
                >
                  <Sunrise className="size-4" />
                </button>
              }
            />
          ))}
        </div>
      ) : (
        <EmptyNote icon={Sun}>{t("empty")}</EmptyNote>
      )}
      {followUps.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Hourglass className="size-3.5" /> {t("followUps")}
          </h2>
          <WaitingList tasks={followUps} />
        </section>
      )}
    </div>
  );
}

export function FocusStep() {
  const t = useTranslations("routines.steps.focus");
  const { tasks, ctx, actions, data } = useRunner();
  const today = tasks.filter(isOnDay(ctx.today));
  const focused = today.filter((x) => x.focusDate === ctx.today);
  const full = focused.length >= MAX_FOCUS;

  useStepKeys((e, typing) => {
    const i = digitIndex(e);
    if (typing || i < 0 || !today[i]) return false;
    const task = today[i]!;
    if (task.focusDate !== ctx.today && full) return true;
    void actions.setFocus(task, task.focusDate !== ctx.today);
    return true;
  });

  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={t("body")} />
      {today.length === 0 ? (
        <EmptyNote icon={Sun}>{t("empty")}</EmptyNote>
      ) : (
        <>
          <p className="text-center text-sm text-muted-foreground">{t("count", { count: focused.length, max: MAX_FOCUS })}</p>
          <div className="space-y-1">
            {today.map((task, i) => (
              <PickRow
                key={task.id}
                index={i}
                selected={task.focusDate === ctx.today}
                disabled={full}
                onToggle={() => void actions.setFocus(task, task.focusDate !== ctx.today)}
                meta={data.lastNightPick === task.id ? t("lastNight") : undefined}
              >
                {task.title}
              </PickRow>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function CapacityStep() {
  const t = useTranslations("routines.steps.capacity");
  const { tasks, ctx, actions, data } = useRunner();
  const duration = useDuration();
  const today = tasks.filter(isOnDay(ctx.today));
  const check = capacityCheck(today, data.ctx.capacityMin, ctx.today);
  const [unpicked, setUnpicked] = useStepValue<string[]>("capacityKeep", []);
  const suggested = today.filter((x) => check.suggestions.includes(x.id));
  const toMove = suggested.filter((x) => !unpicked.includes(x.id));
  const move = () => toMove.length > 0 && void actions.moveMany(toMove, { kind: "tomorrow" });

  useStepKeys((e, typing) => {
    if (typing) return false;
    if (e.key.toLowerCase() === "m" && check.over) {
      move();
      return true;
    }
    const i = digitIndex(e);
    const task = suggested[i];
    if (!task) return false;
    setUnpicked(unpicked.includes(task.id) ? unpicked.filter((id) => id !== task.id) : [...unpicked, task.id]);
    return true;
  });

  const pct = Math.min(100, (check.planned / Math.max(1, check.capacity)) * 100);

  return (
    <div className="space-y-8">
      <StepHeading
        title={t("title")}
        body={
          check.over
            ? t("bodyOver", { planned: duration(check.planned), capacity: duration(check.capacity) })
            : t("bodyFits", { planned: duration(check.planned), capacity: duration(check.capacity) })
        }
      />
      <div className="space-y-2">
        <Progress value={pct} className={check.over ? "[&>*]:bg-chart-2" : ""} aria-label={t("title")} />
        {check.unestimated > 0 && <p className="text-center text-xs text-muted-foreground">{t("unestimated", { count: check.unestimated })}</p>}
      </div>
      {check.over && suggested.length > 0 && (
        <div className="space-y-3">
          <p className="text-center text-sm text-muted-foreground">{t("suggestion")}</p>
          <div className="space-y-1">
            {suggested.map((task, i) => (
              <PickRow
                key={task.id}
                index={i}
                selected={!unpicked.includes(task.id)}
                onToggle={() =>
                  setUnpicked(unpicked.includes(task.id) ? unpicked.filter((id) => id !== task.id) : [...unpicked, task.id])
                }
                meta={task.estimateMin ? duration(task.estimateMin) : undefined}
              >
                {task.title}
              </PickRow>
            ))}
          </div>
          <div className="flex justify-center">
            <OptionButton tone="primary" icon={Moon} keyHint="M" onClick={move} className="px-5">
              {t("move", { count: toMove.length })}
            </OptionButton>
          </div>
        </div>
      )}
      {!check.over && (
        <EmptyNote icon={Check}>{t("fits")}</EmptyNote>
      )}
    </div>
  );
}

/** A one-line text step (daily or weekly intention). */
export function IntentionInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="relative">
      <Input
        ref={ref}
        autoFocus
        value={value}
        maxLength={300}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-14 rounded-2xl border-border/70 bg-card px-5 pr-14 text-lg md:h-14 md:text-lg"
      />
      <KeyCap className="absolute top-1/2 right-4 -translate-y-1/2">↵</KeyCap>
    </div>
  );
}

export function IntentionStep() {
  const t = useTranslations("routines.steps.intention");
  const { data } = useRunner();
  const [value, setValue] = useStepValue<string>("intention", data.log.intention ?? "");
  useStepCommit(() => {
    if ((value.trim() || null) !== data.log.intention) return saveDailyLog({ intention: value }, data.ctx.today);
  });
  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={t("body")} />
      <IntentionInput value={value} onChange={setValue} placeholder={t("placeholder")} />
    </div>
  );
}
