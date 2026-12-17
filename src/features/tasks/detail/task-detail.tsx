"use client";

import { format, parseISO } from "date-fns";
import { CalendarDays, Flag, Repeat, Star, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { TaskHandoffField } from "@/features/connections/task-handoff-field";
import { TaskFocusField } from "@/features/focus/task-focus-field";
import { TaskPeopleField } from "@/features/people/task-people-field";
import { TaskMeetingsField } from "@/features/meetings/task-meetings-field";
import { ProjectField } from "@/features/projects/project-field";
import { TaskPhaseField } from "@/features/projects/task-phase-field";
import type { UpdateTaskInput } from "@/server/tasks/actions";
import { cn } from "@/lib/utils";
import { currentQuickPlacement, PlacementPicker, QUICK_PLACEMENTS } from "../components/placement-picker";
import { PRIORITY_COLOR, useDayLabel, useDuration } from "../components/task-meta";
import { RECURRENCE_PRESETS } from "@/lib/tasks/recurrence";
import { shortTime, TITLE_MAX, type TaskListCtx, type TaskView } from "../lib/model";
import {
  describeRecurrence,
  planNextOccurrence,
  RECURRENCE_PRESET_KEYS,
  recurrencePresetOf,
} from "../lib/occurrence";
import { useTaskActions } from "../use-task-actions";
import type { DetailFocus } from "../use-task-detail";
import { Subtasks, type Subtask } from "./subtasks";

const ESTIMATES = [15, 30, 45, 60, 90, 120] as const;
const SAVE_DELAY_MS = 700;

function Section({
  label,
  children,
  className,
  ref,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
  ref?: React.Ref<HTMLElement>;
}) {
  return (
    <section ref={ref} className={cn("space-y-1.5", className)}>
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</h3>
      {children}
    </section>
  );
}

/** Text that saves after a pause, on blur and on Enter (single line). */
function useDraft(value: string, save: (next: string) => void) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  // Adopt outside changes (e.g. the same task edited elsewhere) while not mid-edit.
  if (value !== synced) {
    setSynced(value);
    if (draft === synced) setDraft(value);
  }

  useEffect(() => {
    if (draft === value) return;
    const timer = setTimeout(() => saveRef.current(draft), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, value]);

  const flush = () => {
    if (draft !== value) saveRef.current(draft);
  };

  // Closing the panel (Esc, another task) mid-edit unmounts the field before the pause ends or a
  // blur arrives: save what was typed instead of dropping it.
  const latestRef = useRef({ draft, value });
  useEffect(() => {
    latestRef.current = { draft, value };
  });
  useEffect(
    () => () => {
      const { draft, value } = latestRef.current;
      if (draft !== value) saveRef.current(draft);
    },
    [],
  );
  return [draft, setDraft, flush] as const;
}

export function TaskDetailBody({
  task,
  subtasks,
  ai = false,
  ctx,
  focus,
  onClose,
}: {
  task: TaskView;
  subtasks: Subtask[] | null;
  /** The user has an Anthropic key: offer "Suggest steps". */
  ai?: boolean;
  ctx: TaskListCtx;
  focus: DetailFocus | null;
  onClose: () => void;
}) {
  const t = useTranslations("tasks");
  const actions = useTaskActions(ctx);
  const dayLabel = useDayLabel(ctx.today);
  const inlineDay = useDayLabel(ctx.today, { inline: true });
  const duration = useDuration();
  const projectRef = useRef<HTMLDivElement>(null);
  const peopleRef = useRef<HTMLDivElement>(null);
  const stepsRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const [placeOpen, setPlaceOpen] = useState(focus === "date");
  const [dueOpen, setDueOpen] = useState(false);
  const [editingNotes, setEditingNotes] = useState(task.notes.trim() === "");

  const save = (patch: UpdateTaskInput) => void actions.update(task, patch);

  const [title, setTitle, flushTitle] = useDraft(task.title, (next) => {
    if (next.trim()) save({ title: next.trim() });
  });
  const [notes, setNotes, flushNotes] = useDraft(task.notes, (next) => save({ notes: next }));

  // Bring the requested field into view (P = project, A = people).
  useEffect(() => {
    const target = focus === "project" ? projectRef.current : focus === "people" ? peopleRef.current : null;
    if (focus === "title") titleRef.current?.focus();
    if (focus === "steps" || focus === "suggestSteps") stepsRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    if (!target) return;
    target.scrollIntoView({ block: "center", behavior: "smooth" });
    const focusable = target.querySelector<HTMLElement>("button, input, [tabindex]:not([tabindex='-1'])");
    (focusable ?? target).focus();
  }, [focus]);

  const focused = task.focusDate === ctx.today && task.status === "open";
  const current = currentQuickPlacement(task, ctx);
  const time = shortTime(task.scheduledTime);
  const repeat = recurrencePresetOf(task.recurrence);
  // Subtasks don't spawn occurrences (see setTaskStatus).
  const nextPlan = task.parentId ? null : planNextOccurrence(task, ctx.today);

  return (
    <div className="space-y-6 px-5 pb-8">
      {/* Title */}
      <textarea
        ref={titleRef}
        value={title}
        rows={1}
        onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
        onBlur={() => {
          // An emptied title isn't saved: show the real one again.
          if (!title.trim()) setTitle(task.title);
          else flushTitle();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            flushTitle();
            e.currentTarget.blur();
          }
        }}
        aria-label={t("detail.title")}
        maxLength={TITLE_MAX}
        className={cn(
          "field-sizing-content w-full resize-none bg-transparent text-xl leading-snug font-semibold tracking-tight outline-none",
          task.status === "done" && "text-muted-foreground line-through",
        )}
      />

      {/* Placement */}
      <Section label={t("detail.when")}>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PLACEMENTS.map(({ kind, icon: Icon }) => (
            <Button
              key={kind}
              variant={current === kind ? "secondary" : "ghost"}
              size="sm"
              onClick={() => void actions.move(task, { kind })}
              className={cn(current === kind && "bg-accent text-accent-foreground hover:bg-accent")}
            >
              <Icon /> {t(`place.${kind}`)}
            </Button>
          ))}
          <Popover open={placeOpen} onOpenChange={setPlaceOpen}>
            <PopoverTrigger asChild>
              <Button
                variant={current === null && task.list === "active" ? "secondary" : "ghost"}
                size="sm"
                className={cn(current === null && task.list === "active" && "bg-accent text-accent-foreground")}
              >
                <CalendarDays />
                {task.scheduledDate && current === null
                  ? dayLabel(task.scheduledDate)
                  : task.scheduledWeek && current === null
                    ? t("meta.week", { day: inlineDay(task.scheduledWeek) })
                    : t("place.pickDate")}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto min-w-64">
              <PlacementPicker
                task={task}
                ctx={ctx}
                onPick={(p) => {
                  setPlaceOpen(false);
                  void actions.move(task, p);
                }}
              />
            </PopoverContent>
          </Popover>
        </div>
        {task.scheduledDate && (
          <label className="flex items-center gap-2 pt-1 text-sm text-muted-foreground">
            {t("detail.startTime")}
            <input
              type="time"
              defaultValue={time ?? ""}
              key={time ?? "none"}
              onBlur={(e) => {
                const value = e.target.value || null;
                if (value !== time) save({ scheduledTime: value });
              }}
              className="h-8 rounded-lg border border-input bg-transparent px-2 text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
            />
            {time && (
              <Button variant="ghost" size="icon-xs" aria-label={t("detail.clear")} onClick={() => save({ scheduledTime: null })}>
                <X />
              </Button>
            )}
          </label>
        )}
      </Section>

      <div className="grid grid-cols-2 gap-5">
        {/* Due date */}
        <Section label={t("detail.due")}>
          <div className="flex items-center gap-1">
            <Popover open={dueOpen} onOpenChange={setDueOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="font-normal">
                  <Flag />
                  {task.dueDate ? dayLabel(task.dueDate) : t("detail.noDue")}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-auto">
                <Calendar
                  mode="single"
                  selected={task.dueDate ? parseISO(task.dueDate) : undefined}
                  defaultMonth={task.dueDate ? parseISO(task.dueDate) : parseISO(ctx.today)}
                  weekStartsOn={ctx.weekStartsOn as 0 | 1 | 2 | 3 | 4 | 5 | 6}
                  onSelect={(d) => {
                    setDueOpen(false);
                    save({ dueDate: d ? format(d, "yyyy-MM-dd") : null });
                  }}
                />
              </PopoverContent>
            </Popover>
            {task.dueDate && (
              <Button variant="ghost" size="icon-xs" aria-label={t("detail.clear")} onClick={() => save({ dueDate: null })}>
                <X />
              </Button>
            )}
          </div>
        </Section>

        {/* Focus */}
        <Section label={t("detail.focus")}>
          <div className="flex flex-col items-start gap-1.5">
          <Button
            variant={focused ? "secondary" : "outline"}
            size="sm"
            aria-pressed={focused}
            onClick={() => void actions.setFocus(task, !focused)}
            className={cn("font-normal", focused && "bg-accent text-accent-foreground")}
          >
            <Star className={cn(focused && "fill-primary text-primary")} />
            {focused ? t("detail.focusOn") : t("detail.focusOff")}
          </Button>
          {/* Focus session (owned by the focus feature) */}
          <TaskFocusField task={{ id: task.id, title: task.title, status: task.status }} />
          </div>
        </Section>
      </div>

      {/* Priority */}
      <Section label={t("detail.priority")}>
        <div className="flex gap-1">
          {([0, 1, 2, 3] as const).map((p) => (
            <Button
              key={p}
              variant={task.priority === p ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={task.priority === p}
              onClick={() => save({ priority: p })}
              className={cn("font-normal", task.priority === p && "bg-accent text-accent-foreground")}
            >
              {p > 0 && <Flag className={cn("fill-current", PRIORITY_COLOR[p])} />}
              {p === 0 ? t("priority.none") : t(`priority.${p}`)}
            </Button>
          ))}
        </div>
      </Section>

      {/* Estimate */}
      <Section label={t("detail.estimate")}>
        <div className="flex flex-wrap gap-1">
          {ESTIMATES.map((min) => (
            <Button
              key={min}
              variant={task.estimateMin === min ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={task.estimateMin === min}
              onClick={() => save({ estimateMin: task.estimateMin === min ? null : min })}
              className={cn("font-normal", task.estimateMin === min && "bg-accent text-accent-foreground")}
            >
              {duration(min)}
            </Button>
          ))}
          {task.estimateMin && !ESTIMATES.includes(task.estimateMin as (typeof ESTIMATES)[number]) && (
            <Button variant="secondary" size="sm" className="bg-accent font-normal text-accent-foreground">
              {duration(task.estimateMin)}
            </Button>
          )}
        </div>
      </Section>

      {/* Repeat */}
      <Section label={t("detail.repeat")}>
        <div className="flex flex-wrap gap-1" role="group" aria-label={t("detail.repeat")}>
          {(["none", ...RECURRENCE_PRESET_KEYS] as const).map((key) => (
            <Button
              key={key}
              variant={repeat === key ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={repeat === key}
              onClick={() => save({ recurrence: key === "none" ? null : RECURRENCE_PRESETS[key] })}
              className={cn("font-normal", repeat === key && "bg-accent text-accent-foreground")}
            >
              {key !== "none" && repeat === key && <Repeat />}
              {t(`repeat.${key}`)}
            </Button>
          ))}
          {repeat === "custom" && task.recurrence && (
            <Button
              variant="secondary"
              size="sm"
              aria-pressed
              title={t("detail.repeatCustom")}
              className="bg-accent font-normal text-accent-foreground"
            >
              <Repeat />
              {describeRecurrence(task.recurrence)}
            </Button>
          )}
        </div>
        {nextPlan && task.status === "open" && (
          <p className="pt-0.5 text-xs text-muted-foreground">
            {t("detail.repeatNext", { day: inlineDay(nextPlan.date) })}
          </p>
        )}
      </Section>

      {/* Project + people (owned by their features) */}
      <div ref={projectRef} tabIndex={-1} className="outline-none">
        <ProjectField taskId={task.id} project={task.project} />
        <TaskPhaseField taskId={task.id} projectId={task.project?.id ?? null} />
      </div>
      <div ref={peopleRef} tabIndex={-1} className="outline-none">
        <TaskPeopleField taskId={task.id} people={task.people} />
      </div>
      <TaskMeetingsField taskId={task.id} />
      <TaskHandoffField
        key={`${task.id}:${task.status}`}
        task={{ id: task.id, title: task.title, notes: task.notes, status: task.status, parentId: task.parentId }}
      />

      {/* Notes */}
      <Section label={t("detail.notes")}>
        {editingNotes ? (
          <Textarea
            value={notes}
            autoFocus={task.notes.trim() !== ""}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => {
              flushNotes();
              if (notes.trim()) setEditingNotes(false);
            }}
            placeholder={t("detail.notesPlaceholder")}
            className="min-h-28 resize-y"
          />
        ) : (
          <div
            role="button"
            tabIndex={0}
            onClick={(e) => {
              if (!(e.target as HTMLElement).closest("a")) setEditingNotes(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.target === e.currentTarget) {
                e.preventDefault();
                setEditingNotes(true);
              }
            }}
            aria-label={t("detail.editNotes")}
            className={cn(
              "cursor-text rounded-lg px-1 py-0.5 text-sm leading-relaxed transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/30",
              "[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground",
              "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_h1]:text-base [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-medium",
              "[&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1.5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-2",
              "[&_table]:text-xs [&_td]:border [&_td]:px-1.5 [&_th]:border [&_th]:px-1.5 [&_ul]:list-disc [&_ul]:pl-5",
              "[&_input[type=checkbox]]:mr-1.5 [&_li:has(input)]:list-none",
            )}
          >
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{ a: (props) => <a {...props} target="_blank" rel="noreferrer noopener" /> }}
            >
              {notes}
            </ReactMarkdown>
          </div>
        )}
      </Section>

      {/* Subtasks */}
      <Section label={t("detail.subtasks")} ref={stepsRef}>
        {subtasks ? (
          <Subtasks
            parentId={task.id}
            initial={subtasks}
            ai={ai}
            start={focus === "suggestSteps" && ai ? "suggest" : focus === "steps" || focus === "suggestSteps" ? "add" : null}
          />
        ) : (
          <div className="h-9 animate-pulse rounded-lg bg-muted/60" />
        )}
      </Section>

      {/* Meta + delete */}
      <footer className="flex items-end justify-between gap-4 border-t border-border/60 pt-4 text-xs text-muted-foreground">
        <div className="space-y-0.5">
          <div>{t("detail.created", { date: format(new Date(task.createdAt), "d MMM yyyy, HH:mm") })}</div>
          {task.completedAt && (
            <div>{t("detail.completed", { date: format(new Date(task.completedAt), "d MMM yyyy, HH:mm") })}</div>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-destructive"
          onClick={() => {
            onClose();
            void actions.remove(task);
          }}
        >
          <Trash2 /> {t("detail.delete")}
        </Button>
      </footer>
    </div>
  );
}
