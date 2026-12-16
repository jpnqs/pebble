"use client";

import { CalendarRange, Check, Cloud, Hourglass, Inbox, Layers, PanelRight, Sun, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { InboxTriage, taskDetail, useDayLabel, type TaskView } from "@/features/tasks";
import { addDaysISO } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { setTaskPeople } from "@/server/tasks/actions";
import { isInbox } from "../../lib/pool";
import { useRunner, useStepValue } from "../context";
import { Sorter } from "../sorter";
import { useTodayOrLater } from "../today-or-later";
import { StepHeading } from "../ui";

/** The inbox, one item at a time. In the morning it's a swipe deck: today or later. */
export function InboxSorter({ swipe }: { swipe?: boolean }) {
  const t = useTranslations("routines.place");
  const { tasks, actions } = useRunner();
  const items = tasks.filter(isInbox);
  const todayOrLater = useTodayOrLater();
  if (swipe)
    return (
      <Sorter
        id="inbox"
        items={items}
        swipe={todayOrLater}
        options={[
          { key: "s", label: t("someday"), icon: Cloud, run: (task) => actions.move(task, { kind: "someday" }) },
          { key: "p", label: t("anytime"), icon: Layers, run: (task) => actions.move(task, { kind: "anytime" }) },
          { key: "d", label: t("delete"), icon: Trash2, run: (task) => actions.remove(task) },
          { key: "e", label: t("details"), icon: PanelRight, run: (task) => taskDetail.open(task.id) },
        ]}
      />
    );
  return (
    <Sorter
      id="inbox"
      items={items}
      columns={3}
      options={[
        { key: "t", label: t("today"), icon: Sun, run: (task) => actions.move(task, { kind: "today" }) },
        { key: "w", label: t("thisWeek"), icon: CalendarRange, run: (task) => actions.move(task, { kind: "thisWeek" }) },
        { key: "s", label: t("someday"), icon: Cloud, run: (task) => actions.move(task, { kind: "someday" }) },
        { key: "p", label: t("anytime"), icon: Layers, run: (task) => actions.move(task, { kind: "anytime" }) },
        { key: "d", label: t("delete"), icon: Trash2, run: (task) => actions.remove(task) },
        { key: "e", label: t("details"), icon: PanelRight, run: (task) => taskDetail.open(task.id) },
      ]}
    />
  );
}

export function InboxStep({ variant }: { variant: "inbox" | "sort" }) {
  const t = useTranslations("routines.steps");
  const { data, tasks, ctx } = useRunner();
  return (
    <div className="space-y-8">
      <StepHeading title={t(`${variant}.title`)} body={t(`${variant}.body`)} />
      {data.ai && <InboxTriage tasks={tasks.filter(isInbox)} ctx={ctx} />}
      <InboxSorter swipe={variant === "inbox"} />
    </div>
  );
}

/** Compact list of task titles (read-only), e.g. "this is everything". */
export function TaskLines({ tasks, max = 12, className }: { tasks: TaskView[]; max?: number; className?: string }) {
  const t = useTranslations("routines.runner");
  const shown = tasks.slice(0, max);
  return (
    <ul className={cn("space-y-1", className)}>
      {shown.map((task) => (
        <li key={task.id} className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm">
          <span
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              task.status === "done" ? "bg-primary" : "bg-muted-foreground/40",
            )}
          />
          <span className="min-w-0 truncate">{task.title}</span>
        </li>
      ))}
      {tasks.length > max && <li className="px-3 py-1 text-sm text-muted-foreground">{t("more", { count: tasks.length - max })}</li>}
    </ul>
  );
}

const FOLLOW_UP_DAYS = 3;

/** Waiting-on items with "Followed up" (check again in a few days) and "Resolved" (complete). */
export function WaitingList({ tasks }: { tasks: TaskView[] }) {
  const t = useTranslations("routines.waiting");
  const { ctx, actions } = useRunner();
  const dayLabel = useDayLabel(ctx.today);
  const [handled, setHandled] = useStepValue<string[]>("waitingHandled", []);
  const visible = tasks.filter((x) => !handled.includes(x.id));
  // An undo can come after other items were handled: it only brings back its own.
  const latest = useRef(handled);
  useEffect(() => {
    latest.current = handled;
  });
  const unhide = (id: string) => setHandled(latest.current.filter((x) => x !== id));

  const peopleOf = (task: TaskView, followUpDate?: string) =>
    task.people.map((p) => ({
      personId: p.id,
      role: p.role,
      followUpDate: followUpDate && p.role === "waiting_on" ? followUpDate : p.followUpDate,
    }));

  async function followUp(task: TaskView) {
    const nextDate = addDaysISO(ctx.today, FOLLOW_UP_DAYS);
    setHandled([...handled, task.id]);
    const res = await setTaskPeople(task.id, peopleOf(task, nextDate));
    if (!res.ok) {
      unhide(task.id);
      toast.error(t("error"));
      return;
    }
    toast(t("followedUpToast", { day: dayLabel(nextDate) }), {
      action: {
        label: t("undo"),
        onClick: async () => {
          const back = await setTaskPeople(task.id, peopleOf(task));
          if (!back.ok) return void toast.error(t("error"));
          unhide(task.id);
        },
      },
    });
  }

  if (visible.length === 0) {
    return (
      <p className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
        <Check className="size-4 text-primary" /> {t("empty")}
      </p>
    );
  }

  return (
    <ul className="space-y-2">
      {visible.map((task) => {
        const waiting = task.people.filter((p) => p.role === "waiting_on");
        const due = waiting.map((p) => p.followUpDate).find(Boolean);
        return (
          <li key={task.id} className="rounded-2xl border border-border/60 bg-card px-4 py-3">
            <div className="flex items-start gap-3">
              <Hourglass className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{task.title}</p>
                <p className="text-xs text-muted-foreground">
                  {t("on", { names: waiting.map((p) => p.name).join(", ") })}
                  {due ? ` · ${t("due", { day: dayLabel(due) })}` : ""}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => void followUp(task)}
                className="h-10 rounded-xl px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:h-8"
              >
                {t("followUp")}
              </button>
              <button
                type="button"
                // Completing takes it off the list by itself, and its undo brings it back.
                onClick={() => void actions.complete(task)}
                className="h-10 rounded-xl bg-accent px-3 text-sm text-accent-foreground transition-colors hover:bg-accent/70 md:h-8"
              >
                {t("resolve")}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function EmptyNote({ icon: Icon = Inbox, children }: { icon?: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 py-6 text-center text-muted-foreground">
      <span className="grid size-12 place-items-center rounded-full bg-accent text-primary">
        <Icon className="size-5" />
      </span>
      <p className="max-w-xs text-sm">{children}</p>
    </div>
  );
}
