"use client";

import { format, parseISO } from "date-fns";
import { CalendarDays, CalendarRange, Check, Cloud, FolderKanban, Pin, Trash2, Trophy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { feltSummary, type FeltDay } from "@/features/review/lib/felt";
import { projectColor } from "@/features/tasks";
import { weekDays } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { saveWeekLog } from "../../actions";
import { isPlanCandidate, isSomeday, isWaiting, nextWeekOf } from "../../lib/pool";
import { useRunner, useStepCommit, useStepValue } from "../context";
import { Sorter, type SortOption } from "../sorter";
import { StepHeading } from "../ui";
import { EmptyNote, TaskLines, WaitingList } from "./common";
import { IntentionInput } from "./morning";

export function WinsStep() {
  const t = useTranslations("routines.steps.wins");
  const { tasks, data } = useRunner();
  const done = tasks.filter((x) => x.status === "done");
  const [wins, setWins] = useStepValue<string>("wins", data.week.wins ?? "");
  useStepCommit(() => {
    if ((wins.trim() || null) !== data.week.wins) return saveWeekLog({ week: "current", wins }, data.ctx.today);
  });
  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={t("body", { count: done.length })} />
      <FeltStrip days={data.felt} />
      {done.length > 0 && (
        <div className="max-h-64 overflow-y-auto rounded-2xl border border-border/60 bg-card p-2">
          <TaskLines tasks={done} max={30} />
        </div>
      )}
      <div className="space-y-1.5">
        <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Trophy className="size-3.5" /> {t("label")}
        </span>
        <Textarea
          value={wins}
          maxLength={2000}
          onChange={(e) => setWins(e.target.value)}
          onKeyDown={(e) => {
            // Shift+Enter is "back" in the runner; a new line needs Alt/Ctrl+Enter here.
            if (e.key === "Enter" && (e.altKey || e.ctrlKey)) {
              e.preventDefault();
              setWins(`${wins}\n`);
            }
          }}
          placeholder={t("placeholder")}
          className="min-h-24 rounded-2xl bg-card px-4 py-3 text-base"
        />
      </div>
    </div>
  );
}

const BAND_DOT: Record<NonNullable<FeltDay["band"]> | "none", string> = {
  good: "bg-primary",
  okay: "bg-primary/40",
  rough: "bg-foreground/45",
  none: "border border-dashed border-muted-foreground/40 bg-transparent",
};

/**
 * "How it felt" over the reviewed week: one dot per day (mood, else evening energy; dashed = not
 * logged) and, from three logged days on, "5 of 7 days felt good" with okay and tougher days beside it.
 * Hidden when no day was logged.
 */
function FeltStrip({ days }: { days: FeltDay[] }) {
  const t = useTranslations("routines.steps.wins.felt");
  const summary = feltSummary(days);
  if (summary.logged === 0) return null;
  const dayName = (d: string) => format(parseISO(d), "EEE");
  const others = [
    summary.okay > 0 && t("okay", { count: summary.okay }),
    summary.roughDays.length > 0 && t("tougher", { days: summary.roughDays.map(dayName).join(", "), count: summary.roughDays.length }),
  ].filter(Boolean);
  return (
    <div className="space-y-3 rounded-2xl border border-border/60 bg-card px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-muted-foreground">{t("title")}</span>
        <ol className="flex items-end gap-2" aria-label={t("title")}>
          {days.map((d) => {
            const state = d.band ?? "none";
            return (
              <li key={d.date} className="flex flex-col items-center gap-1" title={`${dayName(d.date)}: ${t(`band.${state}`)}`}>
                <span className={cn("size-3.5 rounded-full", BAND_DOT[state])} />
                <span className="text-[10px] text-muted-foreground/80" aria-hidden>
                  {format(parseISO(d.date), "EEEEE")}
                </span>
                <span className="sr-only">{`${dayName(d.date)}: ${t(`band.${state}`)}`}</span>
              </li>
            );
          })}
        </ol>
      </div>
      {summary.headline && (
        <p className="text-sm">
          {t("headline", { good: summary.good, logged: summary.logged })}
          {others.length > 0 && <span className="text-muted-foreground">{` · ${others.join(" · ")}`}</span>}
        </p>
      )}
    </div>
  );
}

export function ProjectsStep() {
  const t = useTranslations("routines.steps.projects");
  const { data, actions } = useRunner();
  const [added, setAdded] = useStepValue<string[]>("nextAdded", []);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const needs = data.projects.filter((p) => !p.hasNextStep && !added.includes(p.id));
  const fine = data.projects.length - needs.length;

  /** Adds the typed next step of each project given; returns whether anything was added. */
  function add(...projectIds: string[]) {
    const ready = projectIds.filter((id) => drafts[id]?.trim());
    for (const projectId of ready) {
      void actions.create({ title: drafts[projectId]!.trim(), projectId, placement: { kind: "anytime" } }, "routine:projects");
    }
    if (ready.length === 0) return false;
    setAdded([...added, ...ready]);
    setDrafts((d) => ({ ...d, ...Object.fromEntries(ready.map((id) => [id, ""])) }));
    return true;
  }

  // Next (or pausing) keeps next steps that were typed but not yet entered.
  useStepCommit(() => add(...needs.map((p) => p.id)));

  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={t("body")} />
      {needs.length > 0 && (
        <ul className="space-y-3">
          {needs.map((p, i) => (
            <li key={p.id} className="space-y-2 rounded-2xl border border-border/60 bg-card px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="size-2.5 rounded-full" style={{ background: projectColor(p.color) }} />
                <span className="flex-1 truncate text-sm font-medium">{p.name}</span>
                <span className="text-xs text-muted-foreground">{t("open", { count: p.openCount })}</span>
              </div>
              <Input
                autoFocus={i === 0}
                value={drafts[p.id] ?? ""}
                maxLength={500}
                onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && add(p.id)) e.preventDefault();
                }}
                placeholder={t("addNext")}
                className="h-11 rounded-xl px-3 md:h-10"
              />
            </li>
          ))}
        </ul>
      )}
      {fine > 0 && (
        <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Check className="size-4 text-primary" /> {t("allGood", { count: fine })}
        </p>
      )}
      {needs.length === 0 && fine === 0 && <EmptyNote icon={FolderKanban}>{t("none")}</EmptyNote>}
    </div>
  );
}

export function WaitingStep() {
  const t = useTranslations("routines.steps.waiting");
  const { tasks } = useRunner();
  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={t("body")} />
      <WaitingList tasks={tasks.filter(isWaiting())} />
    </div>
  );
}

export function SomedayStep() {
  const t = useTranslations("routines");
  const { tasks, actions } = useRunner();
  return (
    <div className="space-y-8">
      <StepHeading title={t("steps.someday.title")} body={t("steps.someday.body")} />
      <Sorter
        id="someday"
        items={tasks.filter(isSomeday)}
        columns={3}
        options={[
          { key: "1", label: t("place.nextWeek"), icon: CalendarRange, run: (task) => actions.move(task, { kind: "nextWeek" }) },
          { key: "2", label: t("place.keep"), icon: Cloud, run: (_task, { leave }) => leave() },
          { key: "3", label: t("place.letGo"), icon: Trash2, run: (task) => actions.remove(task) },
        ]}
      />
    </div>
  );
}

export function PlanStep() {
  const t = useTranslations("routines");
  const { tasks, actions, data } = useRunner();
  const next = nextWeekOf(data.ctx.weekStart);
  const days = weekDays(next);
  const options: SortOption[] = [
    ...days.map(
      (day, i): SortOption => ({
        key: String(i + 1),
        label: format(parseISO(day), "EEE d"),
        icon: CalendarDays,
        run: (task) => actions.move(task, { kind: "date", date: day }),
      }),
    ),
    {
      key: "w",
      label: t("place.anyDay"),
      icon: Pin,
      run: (task, { leave }) => {
        if (task.scheduledWeek !== next) void actions.move(task, { kind: "week", weekStart: next });
        leave();
      },
    },
  ];
  return (
    <div className="space-y-8">
      <StepHeading title={t("steps.plan.title")} body={t("steps.plan.body")} />
      <Sorter id="plan" items={tasks.filter(isPlanCandidate(data.ctx.weekStart))} options={options} columns={4} />
    </div>
  );
}

export function WeekIntentionStep() {
  const t = useTranslations("routines.steps.weekIntention");
  const { data } = useRunner();
  const [value, setValue] = useStepValue<string>("weekIntention", data.week.nextIntention ?? "");
  useStepCommit(() => {
    if ((value.trim() || null) !== data.week.nextIntention) return saveWeekLog({ week: "next", intention: value }, data.ctx.today);
  });
  return (
    <div className="space-y-8">
      <StepHeading title={t("title")} body={t("body")} />
      <IntentionInput value={value} onChange={setValue} placeholder={t("placeholder")} />
    </div>
  );
}
