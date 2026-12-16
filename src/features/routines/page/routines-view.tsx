"use client";

import { format, parseISO } from "date-fns";
import {
  ArrowDown,
  ArrowUp,
  CloudSun,
  Inbox,
  ListChecks,
  Moon,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Sunrise,
  Trash2,
  Wind,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDayLabel } from "@/features/tasks";
import type { ISODate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { deleteRoutine, moveRoutine, restoreRoutine } from "../actions";
import type { RhythmDay } from "../lib/rhythm";
import type { BuiltinKey } from "../lib/steps";
import { weekdayName } from "../lib/weekday";
import { RoutineEditor, type EditableRoutine } from "./routine-editor";

export type RoutineListItem = { lastRun: ISODate | null; rhythm: RhythmDay[] };

const ICONS: Record<BuiltinKey, React.ComponentType<{ className?: string }>> = {
  morning: Sunrise,
  evening: Moon,
  weekly: Sparkles,
  reset: CloudSun,
  inbox: Inbox,
  breathe: Wind,
};


export function RoutinesView({
  today,
  settings,
  builtins,
  custom,
}: {
  today: ISODate;
  settings: { morningTime: string; eveningTime: string; weeklyReviewDay: number };
  builtins: (RoutineListItem & { key: BuiltinKey })[];
  custom: (RoutineListItem & { routine: EditableRoutine & { id: string } })[];
}) {
  const t = useTranslations("routines");
  const [editing, setEditing] = useState<EditableRoutine | null>(null);
  const [deleted, setDeleted] = useState<string[]>([]);
  const visible = custom.filter((c) => !deleted.includes(c.routine.id));

  const when = (key: BuiltinKey) => {
    switch (key) {
      case "morning":
        return t("page.when.morning", { time: settings.morningTime });
      case "evening":
        return t("page.when.evening", { time: settings.eveningTime });
      case "weekly":
        return t("page.when.weekly", { day: weekdayName(settings.weeklyReviewDay), time: settings.eveningTime });
      default:
        return t(`page.when.${key}`);
    }
  };

  async function remove(id: string) {
    setDeleted((d) => [...d, id]);
    const res = await deleteRoutine(id);
    if (!res.ok) {
      setDeleted((d) => d.filter((x) => x !== id));
      toast.error(t("page.error"));
      return;
    }
    const row = res.data;
    toast(t("page.deleted"), {
      action: {
        label: t("card.undo"),
        onClick: async () => {
          const back = await restoreRoutine(row);
          if (back.ok) setDeleted((d) => d.filter((x) => x !== id));
          else toast.error(t("page.error"));
        },
      },
    });
  }

  async function move(id: string, dir: "up" | "down") {
    const res = await moveRoutine(id, dir);
    if (!res.ok) toast.error(t("page.error"));
  }

  return (
    <div className="space-y-12">
      <section className="space-y-4">
        <h2 className="text-sm font-medium text-muted-foreground">{t("page.builtIn")}</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {builtins.map((b, i) => (
            <RoutineCard
              key={b.key}
              index={i}
              href={`/routines/run/${b.key}?from=routines`}
              icon={ICONS[b.key]}
              name={t(`names.${b.key}`)}
              blurb={t(`blurbs.${b.key}`)}
              meta={`${t(`durations.${b.key}`)} · ${when(b.key)}`}
              today={today}
              item={b}
            />
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-sm font-medium text-muted-foreground">{t("page.yours")}</h2>
            <p className="text-sm text-muted-foreground/80">{t("page.yoursHint")}</p>
          </div>
          <Button variant="outline" onClick={() => setEditing({ name: "", steps: [], weekdays: [], time: null, active: true })} className="h-10 rounded-xl md:h-8">
            <Plus /> {t("page.add")}
          </Button>
        </div>
        {visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
            {t("page.empty")}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            <AnimatePresence initial={false}>
              {visible.map((c, i) => (
                <RoutineCard
                  key={c.routine.id}
                  index={i}
                  href={`/routines/run/${c.routine.id}?from=routines`}
                  icon={ListChecks}
                  name={c.routine.name}
                  blurb={t("page.steps", { count: c.routine.steps.length })}
                  meta={schedule(c.routine, t)}
                  muted={!c.routine.active}
                  today={today}
                  item={c}
                  // Nothing to run yet: the button adds steps instead of opening an empty run.
                  onAddSteps={c.routine.steps.length === 0 ? () => setEditing(c.routine) : undefined}
                  menu={
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={t("page.more")} className="size-10 text-muted-foreground md:size-8">
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(c.routine)}>
                          <Pencil /> {t("page.edit")}
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={i === 0} onSelect={() => void move(c.routine.id, "up")}>
                          <ArrowUp /> {t("page.moveUp")}
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={i === visible.length - 1} onSelect={() => void move(c.routine.id, "down")}>
                          <ArrowDown /> {t("page.moveDown")}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => void remove(c.routine.id)}>
                          <Trash2 /> {t("page.delete")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  }
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </section>

      <RoutineEditor routine={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function schedule(r: EditableRoutine, t: ReturnType<typeof useTranslations<"routines">>) {
  const parts: string[] = [];
  if (!r.active) parts.push(t("page.inactive"));
  if (r.weekdays.length === 0) parts.push(t("page.onDemand"));
  else {
    const days = r.weekdays.length === 7 ? t("page.everyDay") : r.weekdays.map((d) => weekdayName(d, "EEE")).join(", ");
    parts.push(r.time ? t("page.schedule", { days, time: r.time }) : t("page.scheduleNoTime", { days }));
  }
  return parts.join(" · ");
}

function RoutineCard({
  index,
  href,
  icon: Icon,
  name,
  blurb,
  meta,
  today,
  item,
  menu,
  muted,
  onAddSteps,
}: {
  index: number;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  name: string;
  blurb: string;
  meta: string;
  today: ISODate;
  item: RoutineListItem;
  menu?: React.ReactNode;
  muted?: boolean;
  onAddSteps?: () => void;
}) {
  const t = useTranslations("routines.page");
  const dayLabel = useDayLabel(today);
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.3, delay: Math.min(index, 6) * 0.03 }}
      className={cn("lift flex flex-col gap-4 rounded-2xl border border-border/60 bg-card p-5", muted && "opacity-70")}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-primary">
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-medium">{name}</h3>
          <p className="text-sm text-muted-foreground">{blurb}</p>
        </div>
        {menu}
      </div>
      <p className="text-xs text-muted-foreground">{meta}</p>
      <div className="mt-auto flex items-end justify-between gap-3">
        <div className="space-y-1.5">
          <Rhythm days={item.rhythm} />
          <p className="text-xs text-muted-foreground">{item.lastRun ? t("lastRun", { day: dayLabel(item.lastRun) }) : t("never")}</p>
        </div>
        {onAddSteps ? (
          <Button variant="outline" onClick={onAddSteps} className="h-11 rounded-xl px-4 md:h-8">
            <Plus className="size-3.5" /> {t("addSteps")}
          </Button>
        ) : (
          <Button asChild className="h-11 rounded-xl px-4 md:h-8">
            <Link href={href}>
              <Play className="size-3.5" /> {t("start")}
            </Link>
          </Button>
        )}
      </div>
    </motion.article>
  );
}

/** One quiet dot per day for the last 14 days: filled = done, half = partly, faint = not run. */
function Rhythm({ days }: { days: RhythmDay[] }) {
  const t = useTranslations("routines.page");
  return (
    <div
      className="flex items-center gap-1"
      role="img"
      aria-label={t("rhythm", {
        done: days.filter((d) => d.state === "done").length,
        partly: days.filter((d) => d.state === "partly").length,
      })}
    >
      {days.map((d) => (
        <span
          key={d.date}
          title={t("rhythmDay", { day: format(parseISO(d.date), "EEE d MMM"), state: t(`state.${d.state}`) })}
          className={cn(
            "size-2 rounded-full",
            d.state === "done" && "bg-primary/80",
            d.state === "partly" && "bg-primary/35",
            d.state === "none" && "bg-muted-foreground/15",
          )}
        />
      ))}
    </div>
  );
}
