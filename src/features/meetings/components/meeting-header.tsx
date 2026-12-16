"use client";

import { format, parseISO } from "date-fns";
import { ArrowLeft, CalendarDays, Check, FolderKanban, MoreHorizontal, Plus, Trash2, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDayLabel } from "@/features/tasks/components/task-meta";
import { projectColor } from "@/features/tasks/lib/project-color";
import { cn } from "@/lib/utils";
import { deleteMeeting, restoreMeeting, setAttendees, updateMeeting, type UpdateMeetingInput } from "../actions";
import { initials } from "../lib/group";
import { refreshMeetingOptions, refreshRecentMeetings, useMeetingOptions } from "../lib/stores";
import type { MeetingAttendee, MeetingDetail, MeetingProject } from "../queries";

const pill =
  "inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40";

export function MeetingHeader({
  meeting,
  ctx,
  autoFocusTitle,
}: {
  meeting: MeetingDetail;
  ctx: { today: string; weekStartsOn: number };
  autoFocusTitle?: boolean;
}) {
  const t = useTranslations("meetings");
  const router = useRouter();
  const [title, setTitle] = useState(meeting.title);
  const [date, setDate] = useState(meeting.date);
  const [project, setProject] = useState<MeetingProject | null>(meeting.project);
  // The server can set the project too (a `!decision` line in a meeting without one).
  const [syncedProject, setSyncedProject] = useState(meeting.project?.id);
  if (meeting.project?.id !== syncedProject) {
    setSyncedProject(meeting.project?.id);
    if (meeting.project) setProject(meeting.project);
  }
  const savedTitle = useRef(meeting.title);
  const titleRef = useRef<HTMLInputElement>(null);
  // Escape blurs before the reset title renders: skip the blur's save so the edit is really dropped.
  const skipTitleSave = useRef(false);

  useEffect(() => {
    if (!autoFocusTitle) return;
    titleRef.current?.focus();
    titleRef.current?.select();
    // Drop ?new=1 so a reload doesn't select the title again.
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [autoFocusTitle]);

  async function save(patch: UpdateMeetingInput, rollback: () => void) {
    const res = await updateMeeting(meeting.id, patch);
    if (!res.ok) {
      rollback();
      toast.error(t("toast.error"));
      return false;
    }
    if (patch.title || patch.date) void refreshRecentMeetings();
    return true;
  }

  async function saveTitle(raw: string) {
    const next = raw.trim();
    if (!next) return setTitle(savedTitle.current);
    if (next === savedTitle.current) return;
    const prev = savedTitle.current;
    savedTitle.current = next;
    await save({ title: next }, () => {
      savedTitle.current = prev;
      setTitle(prev);
    });
  }

  function changeDate(next: string) {
    if (!next || next === date) return;
    const prev = date;
    setDate(next);
    void save({ date: next }, () => setDate(prev));
  }

  function changeProject(next: MeetingProject | null) {
    if (next?.id === project?.id) return;
    const prev = project;
    setProject(next);
    void save({ projectId: next?.id ?? null }, () => setProject(prev));
  }

  async function remove() {
    const res = await deleteMeeting(meeting.id);
    if (!res.ok) return void toast.error(t("toast.error"));
    void refreshRecentMeetings();
    router.push("/meetings");
    toast(t("toast.deleted"), {
      action: {
        label: t("toast.undo"),
        onClick: async () => {
          const restored = await restoreMeeting(res.data);
          if (!restored.ok) return void toast.error(t("toast.error"));
          void refreshRecentMeetings();
          router.push(`/meetings/${restored.data.id}`);
        },
      },
    });
  }

  return (
    <header className="mb-6 space-y-3">
      <div className="flex items-center justify-between">
        <Link href="/meetings" className={cn(pill, "-ml-2.5")}>
          <ArrowLeft className="size-4" /> {t("back")}
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t("header.more")} className="rounded-xl text-muted-foreground">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem variant="destructive" onSelect={() => void remove()}>
              <Trash2 /> {t("header.delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <input
        ref={titleRef}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={(e) => {
          if (skipTitleSave.current) {
            skipTitleSave.current = false;
            return;
          }
          void saveTitle(e.currentTarget.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            document.querySelector<HTMLTextAreaElement>("[data-meeting-notes]")?.focus();
          } else if (e.key === "Escape") {
            skipTitleSave.current = true;
            setTitle(savedTitle.current);
            e.currentTarget.blur();
          }
        }}
        placeholder={t("header.titlePlaceholder")}
        aria-label={t("header.titlePlaceholder")}
        maxLength={300}
        className="w-full bg-transparent text-2xl font-semibold tracking-tight outline-none placeholder:text-muted-foreground/60 md:text-3xl"
      />

      <div className="-ml-2.5 flex flex-wrap items-center gap-1">
        <DatePicker value={date} ctx={ctx} onChange={changeDate} />
        <ProjectPicker value={project} onChange={changeProject} />
        <AttendeePicker meetingId={meeting.id} initial={meeting.attendees} />
      </div>
    </header>
  );
}

// ── Date picker ──────────────────────────────────────────────────────────────

function DatePicker({
  value,
  ctx,
  onChange,
}: {
  value: string;
  ctx: { today: string; weekStartsOn: number };
  onChange: (day: string) => void;
}) {
  const t = useTranslations("meetings.header");
  const dayLabel = useDayLabel(ctx.today);
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={cn(pill, "text-foreground")} aria-label={t("date")} title={format(parseISO(value), "PPPP")}>
        <CalendarDays className="size-4 text-muted-foreground" />
        {dayLabel(value)}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2">
        <Calendar
          mode="single"
          required
          selected={parseISO(value)}
          defaultMonth={parseISO(value)}
          weekStartsOn={ctx.weekStartsOn as 0 | 1 | 2 | 3 | 4 | 5 | 6}
          onSelect={(d) => {
            onChange(format(d, "yyyy-MM-dd"));
            setOpen(false);
          }}
          className="p-0"
        />
      </PopoverContent>
    </Popover>
  );
}

// ── Project picker ───────────────────────────────────────────────────────────

function ProjectPicker({ value, onChange }: { value: MeetingProject | null; onChange: (p: MeetingProject | null) => void }) {
  const t = useTranslations("meetings.header");
  const options = useMeetingOptions();
  const [open, setOpen] = useState(false);

  function pick(p: MeetingProject | null) {
    onChange(p);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={cn(pill, value && "text-foreground")} aria-label={t("project")}>
        {value ? (
          <span className="size-2 rounded-full" style={{ backgroundColor: projectColor(value.color) }} />
        ) : (
          <FolderKanban className="size-4" />
        )}
        {value?.name ?? t("noProject")}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <Command>
          <CommandInput placeholder={t("searchProjects")} />
          <CommandList>
            <CommandEmpty>{t("noProjects")}</CommandEmpty>
            <CommandGroup>
              <CommandItem value="__none" onSelect={() => pick(null)}>
                <X className="text-muted-foreground" /> {t("noProject")}
                {!value && <Check className="ml-auto" />}
              </CommandItem>
              {options?.projects.map((p) => (
                <CommandItem key={p.id} value={`${p.name} ${p.id}`} onSelect={() => pick(p)}>
                  <span className="size-2 rounded-full" style={{ backgroundColor: projectColor(p.color) }} />
                  <span className="truncate">{p.name}</span>
                  {value?.id === p.id && <Check className="ml-auto" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// ── Attendees ────────────────────────────────────────────────────────────────

function AttendeePicker({ meetingId, initial }: { meetingId: string; initial: MeetingAttendee[] }) {
  const t = useTranslations("meetings");
  const options = useMeetingOptions();
  const [attendees, setAttendeesState] = useState(initial);
  // Latest list for callbacks that outlive a render (the undo toast).
  const latest = useRef(initial);
  const setLocal = (next: MeetingAttendee[]) => {
    latest.current = next;
    setAttendeesState(next);
  };
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const version = useRef(0);

  async function commit(next: (MeetingAttendee & { isNew?: boolean })[]) {
    const prev = latest.current;
    const v = ++version.current;
    setLocal(next);
    const res = await setAttendees(
      meetingId,
      next.map((a) => (a.isNew ? { name: a.name } : { personId: a.id })),
    );
    if (v !== version.current) return;
    if (!res.ok) {
      setLocal(prev);
      toast.error(t("toast.error"));
      return;
    }
    setLocal(res.data);
    if (next.some((a) => a.isNew)) void refreshMeetingOptions();
  }

  const attendingIds = new Set(attendees.map((a) => a.id));
  const query = search.trim();
  const available = (options?.people ?? []).filter((p) => !attendingIds.has(p.id));
  const exists = [...(options?.people ?? []), ...attendees].some((p) => p.name.toLowerCase() === query.toLowerCase());

  function add(person: MeetingAttendee & { isNew?: boolean }) {
    setSearch("");
    void commit([...attendees, person]);
  }

  /** The chip's × is small and easy to hit by accident, so removing gets an undo toast. */
  async function remove(person: MeetingAttendee) {
    const at = attendees.findIndex((x) => x.id === person.id);
    await commit(attendees.filter((x) => x.id !== person.id));
    if (latest.current.some((x) => x.id === person.id)) return;
    toast(t("toast.attendeeRemoved", { name: person.name }), {
      action: {
        label: t("toast.undo"),
        onClick: () => {
          const current = latest.current;
          if (current.some((x) => x.id === person.id)) return;
          void commit([...current.slice(0, at), person, ...current.slice(at)]);
        },
      },
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      {attendees.map((a) => (
        <span
          key={a.id}
          className="group/chip inline-flex h-8 items-center gap-1.5 rounded-xl bg-muted/70 pr-1 pl-1 text-sm"
        >
          <span className="grid size-6 place-items-center rounded-full bg-accent text-[10px] font-medium text-accent-foreground">
            {initials(a.name)}
          </span>
          <span className="max-w-40 truncate">{a.name}</span>
          <button
            type="button"
            onClick={() => void remove(a)}
            aria-label={t("header.removeAttendee", { name: a.name })}
            className="grid size-6 place-items-center rounded-lg text-muted-foreground opacity-70 transition hover:bg-background hover:text-foreground hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none"
          >
            <X className="size-3.5" />
          </button>
        </span>
      ))}
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setSearch("");
        }}
      >
        <PopoverTrigger className={pill} aria-label={t("header.addAttendee")}>
          {attendees.length ? <Plus className="size-4" /> : <UserPlus className="size-4" />}
          {attendees.length === 0 && t("header.attendees")}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-0">
          <Command>
            <CommandInput placeholder={t("header.searchPeople")} value={search} onValueChange={setSearch} />
            <CommandList>
              <CommandEmpty>{t("header.noPeople")}</CommandEmpty>
              <CommandGroup>
                {available.map((p) => (
                  <CommandItem key={p.id} value={`${p.name} ${p.team ?? ""} ${p.id}`} onSelect={() => add(p)}>
                    <span className="grid size-5 place-items-center rounded-full bg-accent text-[9px] font-medium text-accent-foreground">
                      {initials(p.name)}
                    </span>
                    <span className="truncate">{p.name}</span>
                    {p.team && <span className="ml-auto truncate text-xs text-muted-foreground">{p.team}</span>}
                  </CommandItem>
                ))}
                {query && !exists && (
                  <CommandItem
                    value={`__create ${query}`}
                    forceMount
                    onSelect={() => add({ id: `new-${query}`, name: query, isNew: true })}
                  >
                    <UserPlus /> {t("header.createPerson", { name: query })}
                  </CommandItem>
                )}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
