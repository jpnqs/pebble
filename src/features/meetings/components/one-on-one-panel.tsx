"use client";

import { ChevronRight, Hourglass, MessagesSquare, Users } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { TaskList, type TaskListCtx, type TaskView } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { inOneOnOne, type OneOnOne } from "../lib/one-on-one";

/**
 * Beside the notes: per attendee, what you're waiting on from them and their 1:1 agenda (the lists the
 * person page shows). Compact, folds away, and absent when no attendee has anything open.
 */
export function OneOnOnePanel({
  meetingId,
  groups,
  ctx,
}: {
  meetingId: string;
  groups: OneOnOne<TaskView>[];
  ctx: TaskListCtx;
}) {
  const t = useTranslations("meetings.oneOnOne");
  const [open, setOpen] = useState(true);
  if (groups.length === 0) return null;

  return (
    <section aria-label={t("label")} className="mt-6 rounded-xl border border-border/70 bg-card/40 p-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <ChevronRight className={cn("size-3.5 transition-transform", open && "rotate-90")} />
        <Users className="size-4" />
        {t("title")}
        {!open && (
          <span className="truncate text-xs font-normal">
            {groups.map((g) => g.person.name).join(", ")}
          </span>
        )}
      </button>
      {open && (
        <div className="space-y-4 px-1 pt-1 pb-2">
          {groups.map((g) => (
            <PersonBlock key={g.person.id} meetingId={meetingId} group={g} ctx={ctx} />
          ))}
        </div>
      )}
    </section>
  );
}

function PersonBlock({ meetingId, group, ctx }: { meetingId: string; group: OneOnOne<TaskView>; ctx: TaskListCtx }) {
  const t = useTranslations("meetings.oneOnOne");
  const { person } = group;
  const isWaiting = useCallback((x: TaskView) => inOneOnOne(x, person.id, "waiting_on", meetingId), [person.id, meetingId]);
  const isAgenda = useCallback((x: TaskView) => inOneOnOne(x, person.id, "related", meetingId), [person.id, meetingId]);

  return (
    <div className="space-y-1">
      <Link
        href={`/people/${person.id}`}
        className="px-2 text-sm font-medium underline-offset-2 hover:underline"
      >
        {person.name}
      </Link>
      {group.waiting.length > 0 && (
        <div>
          <h3 className="flex items-center gap-1.5 px-2 pt-1 text-xs text-muted-foreground">
            <Hourglass className="size-3" /> {t("waitingOn", { name: person.name })}
          </h3>
          <TaskList
            id={`meeting:${meetingId}:waiting:${person.id}`}
            tasks={group.waiting}
            ctx={ctx}
            match={isWaiting}
            sortable={false}
            focusToggle={false}
            hidePeople={[person.id]}
            aria-label={t("waitingOn", { name: person.name })}
          />
        </div>
      )}
      {group.agenda.length > 0 && (
        <div>
          <h3 className="flex items-center gap-1.5 px-2 pt-1 text-xs text-muted-foreground">
            <MessagesSquare className="size-3" /> {t("agenda")}
          </h3>
          <TaskList
            id={`meeting:${meetingId}:agenda:${person.id}`}
            tasks={group.agenda}
            ctx={ctx}
            match={isAgenda}
            sortable={false}
            focusToggle={false}
            hidePeople={[person.id]}
            aria-label={t("agendaOf", { name: person.name })}
          />
        </div>
      )}
    </div>
  );
}
