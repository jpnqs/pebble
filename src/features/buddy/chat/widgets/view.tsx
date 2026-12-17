"use client";

/**
 * Renders a chat widget: a small read-only card for a frozen `Widget` snapshot. Rows are links
 * (they open the task or project like a `[[ref]]` link does), nothing is editable, and a quiet
 * "as of" line says when the snapshot was taken. Charts are lazy-loaded (Recharts).
 */
import { Flag, Star } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PRIORITY_COLOR, useDayLabel, useDuration } from "@/features/tasks/components/task-meta";
import { shortTime } from "@/features/tasks/lib/model";
import { taskDetail } from "@/features/tasks/use-task-detail";
import { MOOD_KEYS, isMoodLevel } from "@/features/mood/lib/mood";
import { cn } from "@/lib/utils";
import type { TaskRow, Widget } from "./types";

const loading = () => <div className="h-[140px] animate-pulse rounded-lg bg-muted/50 motion-reduce:animate-none" />;
const BarsChart = dynamic(() => import("./charts").then((m) => m.BarsChart), { ssr: false, loading });
const MoodChart = dynamic(() => import("./charts").then((m) => m.MoodChart), { ssr: false, loading });

const ROW = "flex w-full min-w-0 items-baseline gap-2 rounded-md px-1.5 py-1 text-left text-sm hover:bg-accent/60 active:bg-accent pointer-coarse:py-2";

/** Chart axis label: weekday initial for a week, day of the month for longer spans. */
function axisLabel(date: string, count: number) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return count > 10 ? String(d) : new Date(y, m - 1, d).toLocaleDateString("en", { weekday: "narrow" });
}

function longDay(date: string) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" });
}

export function ChatWidget({ widget, onNavigate }: { widget: Widget; onNavigate: () => void }) {
  const t = useTranslations("buddy.chat.widgets");
  const dayLabel = useDayLabel(widget.today, { inline: true });
  const router = useRouter();
  const openTask = (id: string) => {
    onNavigate();
    taskDetail.open(id);
  };
  const openProject = (id: string) => {
    onNavigate();
    router.push(`/projects/${id}`);
  };

  const { data } = widget;
  const title = (() => {
    switch (widget.spec.kind) {
      case "tasks":
        return t(`title.tasks.${widget.spec.view}`);
      case "week_load":
        return t(`title.week_${widget.spec.week}`);
      case "done":
      case "focus":
      case "mood":
        return t(`title.${widget.spec.kind}`, { days: widget.spec.days });
      default:
        return t(`title.${widget.spec.kind}`);
    }
  })();

  const body = (() => {
    switch (data.kind) {
      case "tasks":
        return data.rows.length === 0 ? null : (
          <>
            <ul>
              {data.rows.map((r) => (
                <li key={r.id}>
                  <TaskRowView row={r} today={widget.today} onOpen={openTask} />
                </li>
              ))}
            </ul>
            {data.total > data.rows.length && (
              <p className="px-1.5 pt-1 text-xs text-muted-foreground">{t("more", { count: data.total - data.rows.length })}</p>
            )}
          </>
        );
      case "week_load":
        return data.days.every((d) => d.count === 0) && data.overdue === 0 && data.unscheduled === 0 ? null : (
          <WeekLoad widget={widget} data={data} />
        );
      case "done":
        return data.total === 0 && data.previousTotal === 0 ? null : <DoneWidget widget={widget} data={data} />;
      case "focus":
        return data.total === 0 && data.previousTotal === 0 ? null : <FocusWidget widget={widget} data={data} />;
      case "projects":
        return <ProjectsWidget data={data} onOpen={openProject} />;
      case "waiting":
        return data.rows.length === 0 ? null : (
          <ul>
            {data.rows.map((r) => (
              <li key={r.taskId}>
                <button type="button" className={ROW} onClick={() => openTask(r.taskId)}>
                  <span className="min-w-0 flex-1 truncate">{r.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {t("waitingSince", { person: r.person, day: dayLabel(r.since) })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        );
      case "slipping":
        return data.rows.length === 0 ? null : (
          <ul>
            {data.rows.map((r) => (
              <li key={r.taskId}>
                <button type="button" className={ROW} onClick={() => openTask(r.taskId)}>
                  <span className="min-w-0 flex-1 truncate">{r.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{t("moved", { count: r.carryCount })}</span>
                </button>
              </li>
            ))}
          </ul>
        );
      case "mood":
        return data.days.every((d) => d.mood === null) ? null : <MoodWidget data={data} />;
    }
  })();

  return (
    <section className="rounded-xl border bg-card/60 p-3" aria-label={title}>
      <h3 className="mb-1.5 px-1.5 text-xs font-medium text-muted-foreground">{title}</h3>
      {body ?? <p className="px-1.5 py-1 text-sm text-muted-foreground">{t(`empties.${data.kind}`)}</p>}
      <AsOf asOf={widget.asOf} today={widget.today} />
    </section>
  );
}

function AsOf({ asOf, today }: { asOf: string; today: string }) {
  const t = useTranslations("buddy.chat.widgets");
  const dayLabel = useDayLabel(today, { inline: true });
  const at = new Date(asOf);
  if (Number.isNaN(at.getTime())) return null;
  const local = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
  const text =
    local === today
      ? t("asOf", { time: at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })
      : t("asOfDay", { day: dayLabel(today) });
  return <p className="mt-1.5 px-1.5 text-[11px] text-muted-foreground/70">{text}</p>;
}

function TaskRowView({ row, today, onOpen }: { row: TaskRow; today: string; onOpen: (id: string) => void }) {
  const t = useTranslations("buddy.chat.widgets");
  const day = useDayLabel(today);
  const inline = useDayLabel(today, { inline: true });
  const duration = useDuration();
  const time = shortTime(row.scheduledTime);
  const open = row.status === "open";
  const when = row.scheduledDate
    ? `${day(row.scheduledDate)}${time ? ` ${time}` : ""}`
    : row.dueDate
      ? t("due", { day: inline(row.dueDate) })
      : row.list === "someday"
        ? null
        : row.list === "inbox"
          ? t("inbox")
          : null;
  const late = open && ((row.scheduledDate && row.scheduledDate < today) || (!row.scheduledDate && row.dueDate && row.dueDate < today));
  const meta = [row.project, row.estimateMin ? duration(row.estimateMin) : null].filter(Boolean).join(" · ");
  return (
    <button type="button" className={ROW} onClick={() => onOpen(row.id)}>
      {row.focused && <Star className="size-3.5 shrink-0 translate-y-0.5 fill-primary text-primary" />}
      <span className={cn("min-w-0 flex-1 truncate", !open && "text-muted-foreground line-through")}>{row.title}</span>
      {row.priority > 0 && <Flag className={cn("size-3 shrink-0 translate-y-0.5 fill-current", PRIORITY_COLOR[row.priority as 1 | 2 | 3])} />}
      {meta && <span className="hidden max-w-[40%] shrink-0 truncate text-xs text-muted-foreground sm:inline">{meta}</span>}
      {when && <span className={cn("shrink-0 text-xs", late ? "text-destructive" : "text-muted-foreground")}>{when}</span>}
    </button>
  );
}

type Data<K extends Widget["data"]["kind"]> = Extract<Widget["data"], { kind: K }>;

function WeekLoad({ widget, data }: { widget: Widget; data: Data<"week_load"> }) {
  const t = useTranslations("buddy.chat.widgets");
  const duration = useDuration();
  const points = data.days.map((d) => ({
    label: axisLabel(d.date, data.days.length),
    value: d.count,
    today: d.date === widget.today,
    tip: `${longDay(d.date)}: ${t("load", { count: d.count })}${d.minutes > 0 ? ` · ${duration(d.minutes)}` : ""}`,
  }));
  const notes = [data.overdue > 0 && t("overdueLine", { count: data.overdue }), data.unscheduled > 0 && t("unscheduledLine", { count: data.unscheduled })].filter(Boolean);
  return (
    <>
      <BarsChart data={points} label={t("chart")} />
      {notes.length > 0 && <p className="px-1.5 pt-1 text-xs text-muted-foreground">{notes.join(" · ")}</p>}
    </>
  );
}

function Delta({ total, previous }: { total: number; previous: number }) {
  const t = useTranslations("buddy.chat.widgets");
  const diff = total - previous;
  return <>{diff > 0 ? t("up", { count: diff }) : diff < 0 ? t("down", { count: Math.abs(diff) }) : t("same")}</>;
}

function DoneWidget({ widget, data }: { widget: Widget; data: Data<"done"> }) {
  const t = useTranslations("buddy.chat.widgets");
  const points = data.days.map((d) => ({
    label: axisLabel(d.date, data.days.length),
    value: d.count,
    today: d.date === widget.today,
    tip: `${longDay(d.date)}: ${t("doneCount", { count: d.count })}`,
  }));
  return (
    <>
      <p className="px-1.5 pb-1 text-sm">
        <span className="font-medium">{t("doneCount", { count: data.total })}</span> ·{" "}
        <span className="text-muted-foreground">
          <Delta total={data.total} previous={data.previousTotal} />
        </span>
      </p>
      <BarsChart data={points} label={t("chart")} />
    </>
  );
}

function FocusWidget({ widget, data }: { widget: Widget; data: Data<"focus"> }) {
  const t = useTranslations("buddy.chat.widgets");
  const duration = useDuration();
  const points = data.days.map((d) => ({
    label: axisLabel(d.date, data.days.length),
    value: d.minutes,
    today: d.date === widget.today,
    tip: `${longDay(d.date)}: ${duration(d.minutes)}`,
  }));
  return (
    <>
      <p className="px-1.5 pb-1 text-sm">
        <span className="font-medium">{duration(data.total)}</span> ·{" "}
        <span className="text-muted-foreground">
          {t("sessions", { count: data.sessions })} · <Delta total={data.total} previous={data.previousTotal} />
        </span>
      </p>
      <BarsChart data={points} label={t("chart")} />
    </>
  );
}

const SEGMENTS = [
  ["overdue", "bg-destructive/70"],
  ["today", "bg-primary"],
  ["thisWeek", "bg-primary/55"],
  ["later", "bg-primary/25"],
  ["unscheduled", "bg-muted-foreground/25"],
] as const;

function ProjectsWidget({ data, onOpen }: { data: Data<"projects">; onOpen: (id: string) => void }) {
  const t = useTranslations("buddy.chat.widgets");
  if (data.one) {
    const p = data.one;
    return (
      <div className="space-y-2 px-1.5">
        <button type="button" className="text-left text-sm font-medium hover:underline" onClick={() => onOpen(p.id)}>
          {p.name}
        </button>
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={t("doneOpen", { done: p.done, open: p.open })}>
          {SEGMENTS.map(([key, color]) =>
            p[key] > 0 ? <div key={key} className={color} style={{ width: `${(p[key] / Math.max(p.open, 1)) * 100}%` }} /> : null,
          )}
        </div>
        <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          {SEGMENTS.filter(([key]) => p[key] > 0).map(([key, color]) => (
            <li key={key} className="inline-flex items-center gap-1">
              <span className={cn("size-2 rounded-full", color)} />
              {p[key]} {t(`segments.${key}`).toLowerCase()}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">{t("doneOpen", { done: p.done, open: p.open })}</p>
      </div>
    );
  }
  if (data.list.length === 0) return null;
  const max = Math.max(...data.list.map((p) => p.open), 1);
  return (
    <ul>
      {data.list.map((p) => (
        <li key={p.id}>
          <button type="button" className={cn(ROW, "flex-col gap-1")} onClick={() => onOpen(p.id)}>
            <span className="flex w-full items-baseline justify-between gap-2">
              <span className="truncate">{p.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{t("openCount", { count: p.open })}</span>
            </span>
            <span className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-primary/60" style={{ width: `${(p.open / max) * 100}%` }} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function MoodWidget({ data }: { data: Data<"mood"> }) {
  const t = useTranslations("buddy.chat.widgets");
  const tm = useTranslations("mood");
  const level = (n: number | null) => {
    const r = n === null ? null : Math.round(n);
    return r !== null && isMoodLevel(r) ? tm(`levels.${MOOD_KEYS[r]}`) : "";
  };
  const points = data.days.map((d) => ({
    label: axisLabel(d.date, data.days.length),
    mood: d.mood,
    tip: `${longDay(d.date)}${d.mood === null ? "" : `: ${level(d.mood)}`}`,
  }));
  return (
    <>
      {data.average !== null && (
        <p className="px-1.5 pb-1 text-sm">{t("average", { level: level(data.average) })}</p>
      )}
      <MoodChart data={points} label={t("chart")} />
      {data.tags.length > 0 && (
        <ul className="flex flex-wrap gap-1 px-1.5 pt-1.5">
          {data.tags.map((g) => (
            <li key={g.tag} className="rounded-full bg-accent px-2 py-0.5 text-xs text-muted-foreground">
              {tm(`tags.${g.tag as "sleptWell"}`)} · {g.count}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
