import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { projectColor } from "@/features/tasks/lib/project-color";
import { formatDay } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { initials } from "../lib/group";
import type { MeetingSummary } from "../queries";

const MAX_AVATARS = 3;

/** One meeting in a list: date, title, project dot, attendee initials, action items. */
export function MeetingRow({
  meeting,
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
  const day = formatDay(meeting.date, today, { today: tDay("today"), tomorrow: tDay("tomorrow"), yesterday: tDay("yesterday") });
  const total = meeting.openCount + meeting.doneCount;
  const shown = meeting.attendees.slice(0, MAX_AVATARS);
  const extra = meeting.attendees.length - shown.length;

  return (
    <Link
      href={`/meetings/${meeting.id}`}
      data-meeting-row={meeting.id}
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
