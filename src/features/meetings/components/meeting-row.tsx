"use client";

import { Ban, CircleCheck, FolderKanban, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { startTransition, useOptimistic } from "react";
import { toast } from "sonner";
import type { MenuContent, MenuItem } from "@/components/item-menu/menu";
import { itemMenu } from "@/components/item-menu/store";
import { useItemMenu } from "@/components/item-menu/use-item-menu";
import { useLinkItems } from "@/components/item-menu/use-link-items";
import { projectOptions } from "@/features/projects/lib/options-store";
import { projectColor } from "@/features/tasks/lib/project-color";
import { formatDay } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { deleteMeeting, restoreMeeting, updateMeeting } from "../actions";
import { initials } from "../lib/group";
import { refreshRecentMeetings } from "../lib/stores";
import type { MeetingSummary } from "../queries";

const MAX_AVATARS = 3;

/** One meeting in a list: date, title, project dot, attendee initials, action items. Its menu files or deletes it. */
export function MeetingRow({
  meeting: saved,
  today,
  compact = false,
  showProject = true,
}: {
  meeting: MeetingSummary;
  today: string;
  compact?: boolean;
  showProject?: boolean;
}) {
  const t = useTranslations("meetings");
  const tDay = useTranslations("tasks.day");
  const [meeting, change] = useOptimistic(saved, (m: MeetingSummary | null, next: Partial<MeetingSummary> | null) => (m && next ? { ...m, ...next } : null));
  const link = useLinkItems();

  function setProject(project: MeetingSummary["project"], undoTo?: MeetingSummary["project"]) {
    startTransition(async () => {
      change({ project });
      const res = await updateMeeting(saved.id, { projectId: project?.id ?? null });
      if (!res.ok) return void toast.error(t("toast.error"));
      if (undoTo === undefined) return;
      toast(project ? t("toast.filed", { name: project.name }) : t("toast.unfiled"), {
        action: { label: t("toast.undo"), onClick: () => setProject(undoTo) },
      });
    });
  }

  function remove() {
    startTransition(async () => {
      change(null);
      const res = await deleteMeeting(saved.id);
      if (!res.ok) return void toast.error(t("toast.error"));
      void refreshRecentMeetings();
      toast(t("toast.deleted"), {
        action: {
          label: t("toast.undo"),
          onClick: async () => {
            const restored = await restoreMeeting(res.data);
            if (!restored.ok) return void toast.error(t("toast.error"));
            void refreshRecentMeetings();
          },
        },
      });
    });
  }

  function menu(): MenuContent | null {
    if (!meeting) return null;
    const current = meeting.project;
    const known = projectOptions.get();
    if (!known.loaded) void projectOptions.load().then(itemMenu.refresh);
    const projects: MenuItem[] = known.options
      .filter((p) => p.status === "active" || p.id === current?.id)
      .map((p) => ({
        id: p.id,
        label: p.name,
        dot: projectColor(p.color),
        checked: p.id === current?.id,
        onSelect: () => p.id !== current?.id && setProject({ id: p.id, name: p.name, color: p.color }, current),
      }));
    return {
      title: meeting.title,
      about: day,
      groups: [
        link(`/meetings/${meeting.id}`),
        projects.length > 0
          ? [
              {
                id: "project",
                label: t("header.project"),
                icon: FolderKanban,
                items: [...projects, { id: "none", label: t("header.noProject"), icon: Ban, checked: !current, onSelect: () => current && setProject(null, current) }],
              },
            ]
          : [],
        [{ id: "delete", label: t("header.delete"), icon: Trash2, destructive: true, onSelect: remove }],
      ],
    };
  }
  const rowMenu = useItemMenu(menu);

  const day = formatDay(saved.date, today, { today: tDay("today"), tomorrow: tDay("tomorrow"), yesterday: tDay("yesterday") });
  if (!meeting) return null;
  const total = meeting.openCount + meeting.doneCount;
  const shown = meeting.attendees.slice(0, MAX_AVATARS);
  const extra = meeting.attendees.length - shown.length;

  return (
    <Link
      href={`/meetings/${meeting.id}`}
      data-meeting-row={meeting.id}
      {...rowMenu.props}
      className={cn(
        "group/meeting flex items-center gap-3 rounded-xl px-2 outline-none transition-colors hover:bg-muted/60 focus-visible:bg-accent/70 focus-visible:ring-3 focus-visible:ring-ring/40",
        compact ? "min-h-10 py-1.5" : "min-h-12 py-2",
      )}
    >
      <span
        className={cn(
          "w-20 shrink-0 text-xs tabular-nums text-muted-foreground",
          meeting.date === today && "font-medium text-primary",
          compact && "w-16",
        )}
      >
        {day}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-2">
        {showProject &&
          (meeting.project ? (
            <span
              aria-label={meeting.project.name}
              title={meeting.project.name}
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: projectColor(meeting.project.color) }}
            />
          ) : (
            // Keeps titles aligned with rows that have a project dot.
            <span aria-hidden className="size-2 shrink-0" />
          ))}
        <span className="truncate text-sm">{meeting.title}</span>
      </span>
      {shown.length > 0 && (
        <span className="hidden shrink-0 -space-x-1.5 sm:flex" aria-label={meeting.attendees.map((a) => a.name).join(", ")}>
          {shown.map((a) => (
            <span
              key={a.id}
              title={a.name}
              className="grid size-6 place-items-center rounded-full bg-accent text-[10px] font-medium text-accent-foreground ring-2 ring-background"
            >
              {initials(a.name)}
            </span>
          ))}
          {extra > 0 && (
            <span className="grid size-6 place-items-center rounded-full bg-muted text-[10px] text-muted-foreground ring-2 ring-background">
              {t("row.more", { count: extra })}
            </span>
          )}
        </span>
      )}
      {total > 0 && (
        <span
          className={cn(
            "flex shrink-0 items-center gap-1 text-xs tabular-nums text-muted-foreground",
            meeting.openCount === 0 && "text-primary",
          )}
          title={t("row.actionItems", { open: meeting.openCount, done: meeting.doneCount })}
        >
          <CircleCheck className="size-3.5" />
          {meeting.doneCount}/{total}
        </span>
      )}
    </Link>
  );
}
