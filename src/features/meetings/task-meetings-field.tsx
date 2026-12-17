"use client";

import { NotebookPen, Plus, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDayLabel, useTaskDetail } from "@/features/tasks";
import { useTaskErrorMessage } from "@/features/tasks/use-task-error";
import { setTaskMeetings, updateTask } from "@/server/tasks/actions";
import { loadMeetingChoices, loadTaskMeetings } from "./actions";
import { pickableMeetings, type TaskMeeting } from "./lib/task-meetings";

const NONE: TaskMeeting[] = [];
type Choice = { id: string; title: string; date: string };

/**
 * Meetings of a task inside the task detail panel: the one it was made from ("from") and any it is
 * attached to. Owned by the meetings feature; rendered by the tasks feature, which passes only the
 * task id (it loads its own data). Attaches via `setTaskMeetings`, clears the origin via `updateTask`.
 * The palette's "Attach to meeting…" opens the picker through the detail panel's focus ("meetings").
 */
export function TaskMeetingsField({ taskId }: { taskId: string }) {
  const t = useTranslations("meetings.taskField");
  const taskError = useTaskErrorMessage();
  const detail = useTaskDetail();
  const [state, setState] = useState<{ taskId: string; today: string; meetings: TaskMeeting[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const draft = taskId.startsWith("temp-");
  const current = state?.taskId === taskId ? state : null;
  const meetings = current ? current.meetings : NONE;
  const today = current?.today ?? "";
  const dayLabel = useDayLabel(today || "1970-01-01");
  // Latest list for handlers that run after an await (undo toasts).
  const sectionRef = useRef<HTMLElement>(null);
  const latest = useRef(meetings);
  useEffect(() => {
    latest.current = meetings;
  }, [meetings]);

  useEffect(() => {
    if (draft) return;
    let cancelled = false;
    void loadTaskMeetings(taskId).then((res) => {
      if (!cancelled && res.ok) setState({ taskId, ...res.data });
    });
    return () => {
      cancelled = true;
    };
  }, [taskId, draft]);

  // The palette asks for the picker through the panel's focus; every ask bumps `nonce`.
  const [seenAsk, setSeenAsk] = useState<number | null>(null);
  if (seenAsk !== detail.nonce) {
    setSeenAsk(detail.nonce);
    if (detail.id === taskId && detail.focus === "meetings") setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    // Room for the list below the button (the panel scrolls; the popover follows the anchor).
    sectionRef.current?.scrollIntoView({ block: "center" });
    let cancelled = false;
    void loadMeetingChoices().then((res) => {
      if (!cancelled && res.ok) setChoices(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  function replace(next: TaskMeeting[]) {
    latest.current = next;
    setState({ taskId, today, meetings: next });
  }

  /** Saves the attached (non-origin) meetings; rolls back and tells why when it fails. */
  async function saveAttached(next: TaskMeeting[], rollback: TaskMeeting[]) {
    replace(next);
    const res = await setTaskMeetings(taskId, next.filter((m) => !m.origin).map((m) => m.id));
    if (!res.ok) {
      replace(rollback);
      toast.error(taskError(res));
      return false;
    }
    return true;
  }

  async function attach(meeting: Choice, quiet = false) {
    const prev = latest.current;
    if (prev.some((m) => m.id === meeting.id)) return; // already there: nothing to do
    const next = [...prev, { ...meeting, origin: false }].sort((a, b) => b.date.localeCompare(a.date));
    if (!(await saveAttached(next, prev)) || quiet) return;
    toast(t("attached", { title: meeting.title }), {
      action: { label: t("undo"), onClick: () => void detach(meeting.id, true) },
    });
  }

  async function detach(id: string, quiet = false) {
    const prev = latest.current;
    const gone = prev.find((m) => m.id === id);
    if (!gone) return;
    const next = prev.filter((m) => m.id !== id);
    let ok: boolean;
    if (gone.origin) {
      replace(next);
      const res = await updateTask(taskId, { meetingId: null });
      ok = res.ok;
      if (!res.ok) {
        replace(prev);
        toast.error(taskError(res));
      }
    } else {
      ok = await saveAttached(next, prev);
    }
    if (!ok || quiet) return;
    toast(t("detached", { title: gone.title }), {
      action: {
        label: t("undo"),
        onClick: () => {
          if (gone.origin) void restoreOrigin(gone);
          else void attach(gone, true);
        },
      },
    });
  }

  async function restoreOrigin(meeting: TaskMeeting) {
    const prev = latest.current;
    replace([...prev.filter((m) => m.id !== meeting.id), meeting].sort((a, b) => b.date.localeCompare(a.date)));
    const res = await updateTask(taskId, { meetingId: meeting.id });
    if (!res.ok) {
      replace(prev);
      toast.error(taskError(res));
    }
  }

  if (draft) return null; // a draft isn't saved yet; nothing to attach to

  const pickable = pickableMeetings(choices ?? [], meetings, query).slice(0, 50);

  return (
    <section ref={sectionRef} className="space-y-1.5" data-task-meetings="">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("label")}</h3>
      <div className="flex flex-wrap items-center gap-1.5">
        {meetings.map((m) => (
          <MeetingChip
            key={m.id}
            meeting={m}
            day={dayLabel(m.date)}
            onRemove={() => void detach(m.id)}
          />
        ))}
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) setQuery("");
          }}
        >
          <PopoverTrigger asChild>
            <Button variant="ghost" size="sm" className="font-normal text-muted-foreground">
              <Plus /> {t("add")}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 p-0">
            <Command shouldFilter={false} loop>
              <CommandInput value={query} onValueChange={setQuery} placeholder={t("search")} />
              <CommandList>
                {choices !== null && pickable.length === 0 && (
                  <CommandEmpty>{query.trim() ? t("noMatches") : t("empty")}</CommandEmpty>
                )}
                {pickable.length > 0 && (
                  <CommandGroup>
                    {pickable.map((m) => (
                      <CommandItem
                        key={m.id}
                        value={m.id}
                        onSelect={() => {
                          setOpen(false);
                          setQuery("");
                          void attach(m);
                        }}
                      >
                        <NotebookPen className="text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate">{m.title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{dayLabel(m.date)}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>
    </section>
  );
}

function MeetingChip({ meeting, day, onRemove }: { meeting: TaskMeeting; day: string; onRemove: () => void }) {
  const t = useTranslations("meetings.taskField");
  return (
    <span className="inline-flex h-7 max-w-full items-center rounded-full border border-border text-[0.8rem] transition-colors focus-within:ring-3 focus-within:ring-ring/30 hover:bg-muted/60">
      <Link
        href={`/meetings/${meeting.id}`}
        title={t("open")}
        aria-label={t(meeting.origin ? "chipLabelFrom" : "chipLabel", { title: meeting.title, day })}
        className="inline-flex min-w-0 items-center gap-1.5 rounded-full pr-1 pl-2.5 outline-none"
      >
        <NotebookPen className="size-3 shrink-0 text-muted-foreground" />
        {meeting.origin && <span className="shrink-0 text-xs text-primary">{t("from")}</span>}
        <span className="truncate">{meeting.title}</span>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{day}</span>
      </Link>
      <button
        type="button"
        aria-label={t("remove", { title: meeting.title })}
        onClick={onRemove}
        className="mr-1 grid size-5 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:bg-background/70 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 pointer-coarse:size-7"
      >
        <X className="size-3" />
      </button>
    </span>
  );
}
