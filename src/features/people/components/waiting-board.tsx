"use client";

import { BellRing, Check, CircleCheck, Hourglass, UserMinus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { startTransition, useEffect, useMemo, useOptimistic, useState } from "react";
import { toast } from "sonner";
import type { MenuEntry } from "@/components/item-menu/menu";
import { Shortcut } from "@/components/shortcut";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ListSection, TaskList, useDayLabel, useTaskActions, type TaskListCtx, type TaskView } from "@/features/tasks";
import type { ISODate } from "@/lib/dates";
import { followsGoKey, trackKeys } from "@/features/tasks/lib/go-keys";
import { useHotkeys } from "@/lib/keyboard/use-hotkeys";
import { cn } from "@/lib/utils";
import { resolveWaiting, restoreWaiting, setFollowUp, type PeopleActionResult } from "../actions";
import { batchCandidates } from "../lib/batch-nudge";
import { peopleKeysBlocked, selectedTaskIn } from "../lib/key-guard";
import {
  applyLinkPatches,
  buildWaitingBoard,
  bumpFollowUp,
  FOLLOW_UP_CHOICES,
  daysWaiting,
  isFollowUpDue,
  waitingLinks,
  type LinkPatch,
  type PersonMeta,
} from "../lib/waiting";
import { refreshPeople } from "../store";
import { BatchNudge } from "./batch-nudge";
import { FollowUpPicker } from "./follow-up-picker";
import { NudgeDraft } from "./nudge-draft";
import { PersonAvatar } from "./person-avatar";

type Mode =
  /** The Waiting view: "Due for a nudge" (today or earlier) first, then one group per person. */
  | "board"
  /** One person's waiting-ons (person page). */
  | "person"
  /** One flat list (project page). */
  | "compact";

export type WaitingBoardProps = {
  tasks: TaskView[];
  /** Day each task started waiting (by task id). */
  since: Record<string, ISODate>;
  meta?: Record<string, PersonMeta>;
  ctx: TaskListCtx;
  mode: Mode;
  /** Required for mode "person". */
  personId?: string;
  /** Prefix for list ids (keeps keyboard selection stable per page). */
  idPrefix: string;
  emptyState?: React.ReactNode;
  /** Show the keyboard hint line under the lists. */
  showKeysHint?: boolean;
  /** Show the project chip on rows. Default true (turn off inside a project). */
  showProject?: boolean;
};

type Ops = {
  followUp: (task: TaskView, personIds: string[], date: ISODate | null) => void;
  /** Several tasks followed up with one person at once (batch nudge), one undo for all. */
  followUpMany: (tasks: TaskView[], personId: string, date: ISODate) => void;
  resolve: (task: TaskView, personIds: string[]) => void;
  complete: (task: TaskView) => void;
};

function sortByFollowUp(list: TaskView[], personId: string) {
  const date = (t: TaskView) => t.people.find((p) => p.id === personId)?.followUpDate ?? "9999";
  return [...list].sort((a, b) => date(a).localeCompare(date(b)));
}

/**
 * Waiting-on items with optimistic "Followed up" / "Got it" actions and undo toasts.
 * Rows are regular task rows (J/K, X, Enter work as everywhere); U = followed up (+3 days), R = got it.
 */
export function WaitingBoard({
  tasks,
  since,
  meta = {},
  ctx,
  mode,
  personId,
  idPrefix,
  emptyState,
  showKeysHint = false,
  showProject = true,
}: WaitingBoardProps) {
  const t = useTranslations("people.waiting");
  const dayLabel = useDayLabel(ctx.today);
  const taskActions = useTaskActions(ctx);
  const [view, patchLinks] = useOptimistic(tasks, (state: TaskView[], patches: LinkPatch[]) =>
    applyLinkPatches(state, patches),
  );

  const ops = useMemo<Ops>(() => {
    const failed = (results: PeopleActionResult<unknown>[]) => {
      if (results.every((r) => r.ok)) return false;
      toast.error(t("error"));
      return true;
    };

    function followUp(task: TaskView, personIds: string[], date: ISODate | null, withUndo = true) {
      const previous = personIds.map((id) => task.people.find((p) => p.id === id)?.followUpDate ?? null);
      startTransition(async () => {
        patchLinks(personIds.map((personId) => ({ taskId: task.id, personId, kind: "followUp", followUpDate: date })));
        const results = await Promise.all(personIds.map((id) => setFollowUp(task.id, id, date)));
        if (failed(results)) return;
        void refreshPeople();
        if (!withUndo) return;
        toast(date ? t("toastFollowedUp", { day: dayLabel(date) }) : t("toastCleared"), {
          action: {
            label: t("undo"),
            onClick: () =>
              startTransition(async () => {
                patchLinks(
                  personIds.map((personId, i) => ({
                    taskId: task.id,
                    personId,
                    kind: "followUp",
                    followUpDate: previous[i] ?? null,
                  })),
                );
                failed(await Promise.all(personIds.map((id, i) => setFollowUp(task.id, id, previous[i] ?? null))));
              }),
          },
        });
      });
    }

    function followUpMany(list: TaskView[], personId: string, date: ISODate) {
      const previous = list.map((task) => task.people.find((p) => p.id === personId)?.followUpDate ?? null);
      const patch = (dates: (ISODate | null)[]) =>
        patchLinks(list.map((task, i) => ({ taskId: task.id, personId, kind: "followUp", followUpDate: dates[i] ?? null })));
      startTransition(async () => {
        patch(list.map(() => date));
        const results = await Promise.all(list.map((task) => setFollowUp(task.id, personId, date)));
        if (failed(results)) return;
        void refreshPeople();
        toast(t("toastFollowedUpMany", { count: list.length, day: dayLabel(date) }), {
          action: {
            label: t("undo"),
            onClick: () =>
              startTransition(async () => {
                patch(previous);
                failed(await Promise.all(list.map((task, i) => setFollowUp(task.id, personId, previous[i] ?? null))));
                void refreshPeople();
              }),
          },
        });
      });
    }

    function resolve(task: TaskView, personIds: string[]) {
      const names = personIds.map((id) => task.people.find((p) => p.id === id)?.name ?? "").join(", ");
      startTransition(async () => {
        patchLinks(personIds.map((personId) => ({ taskId: task.id, personId, kind: "remove" })));
        const results = await Promise.all(personIds.map((id) => resolveWaiting(task.id, id)));
        if (failed(results)) return;
        void refreshPeople();
        toast(t("toastResolved", { name: names }), {
          action: {
            label: t("undo"),
            onClick: () =>
              startTransition(async () => {
                failed(
                  await Promise.all(
                    personIds.map((id, i) => {
                      const r = results[i];
                      return restoreWaiting(task.id, id, r?.ok ? r.data.followUpDate : null, r?.ok ? r.data.linkedAt : null);
                    }),
                  ),
                );
              }),
          },
        });
      });
    }

    return {
      followUp: (task, ids, date) => followUp(task, ids, date),
      followUpMany,
      resolve,
      complete: (task) => void taskActions.complete(task),
    };
  }, [t, dayLabel, patchLinks, taskActions]);

  const listProps = { ctx, since, ops, showProject };

  if (mode === "board") {
    const board = buildWaitingBoard(view, ctx.today, meta);
    if (board.due.length === 0 && board.groups.length === 0) return <>{emptyState}</>;
    return (
      <div className="@container space-y-8">
        {board.due.length > 0 && (
          <ListSection
            title={t("followUpToday")}
            icon={<BellRing className="size-4 text-chart-2" />}
            count={board.due.length}
            hint={t("followUpTodayHint")}
            action={
              <BatchNudge
                candidates={batchCandidates(board.due, board.duePeople)}
                since={since}
                today={ctx.today}
                onFollowedUp={(list, personId) => ops.followUpMany(list, personId, bumpFollowUp(ctx.today))}
              />
            }
            className="rounded-2xl border border-chart-2/25 bg-chart-2/5 p-2 dark:bg-chart-2/10"
          >
            <WaitingTaskList
              {...listProps}
              id={`${idPrefix}:due`}
              tasks={board.due}
              personIdsFor={(task) => board.duePeople[task.id] ?? []}
            />
          </ListSection>
        )}
        {board.groups.map(({ person, tasks: list }) => (
          <section key={person.id} className="space-y-1">
            <div className="flex min-h-9 items-center gap-2.5 px-1">
              <PersonAvatar name={person.name} isTeam={person.isTeam} size="sm" />
              <Link
                href={`/people/${person.id}`}
                className="min-w-0 truncate text-sm font-medium hover:underline hover:underline-offset-4"
                aria-label={t("openPerson", { name: person.name })}
              >
                {person.name}
              </Link>
              {person.team && <span className="truncate text-xs text-muted-foreground">{person.team}</span>}
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">{t("count", { count: list.length })}</span>
            </div>
            <WaitingTaskList
              {...listProps}
              id={`${idPrefix}:p:${person.id}`}
              tasks={list}
              personIdsFor={() => [person.id]}
              hidePeople={[person.id]}
            />
          </section>
        ))}
        {showKeysHint && <KeysHint />}
      </div>
    );
  }

  const list =
    mode === "person" && personId
      ? sortByFollowUp(
          view.filter((task) => task.status === "open" && waitingLinks(task).some((l) => l.id === personId)),
          personId,
        )
      : view.filter((task) => task.status === "open" && waitingLinks(task).length > 0);

  // The row's extras follow the list's own width (a side column is narrower than the screen).
  return (
    <div className="@container">
    <WaitingTaskList
      {...listProps}
      id={`${idPrefix}:list`}
      tasks={list}
      personIdsFor={(task) => (mode === "person" && personId ? [personId] : waitingLinks(task).map((l) => l.id))}
      hidePeople={mode === "person" && personId ? [personId] : undefined}
      emptyState={emptyState}
    />
    </div>
  );
}

function KeysHint() {
  const t = useTranslations("people.waiting");
  return (
    <p className="hidden items-center gap-1.5 px-1 text-xs text-muted-foreground md:flex">
      {t.rich("keysHint", {
        followUp: () => <Shortcut keys="u" />,
        resolve: () => <Shortcut keys="r" />,
        complete: () => <Shortcut keys="x" />,
        open: () => <Shortcut keys="enter" />,
      })}
    </p>
  );
}

function WaitingTaskList({
  id,
  tasks,
  ctx,
  since,
  ops,
  personIdsFor,
  hidePeople,
  showProject,
  emptyState,
}: {
  id: string;
  tasks: TaskView[];
  ctx: TaskListCtx;
  since: Record<string, ISODate>;
  ops: Ops;
  personIdsFor: (task: TaskView) => string[];
  hidePeople?: readonly string[];
  showProject: boolean;
  emptyState?: React.ReactNode;
}) {
  const ids = useMemo(() => new Set(tasks.map((task) => task.id)), [tasks]);
  // Keep membership by id (not by place), so moving a waiting task to Today keeps it here.
  const match = useMemo(() => (task: TaskView) => ids.has(task.id) && task.status === "open", [ids]);

  function onSelected(fn: (task: TaskView) => void) {
    return (e: KeyboardEvent) => {
      // G R goes to Routines; don't also resolve the selected item.
      if (peopleKeysBlocked() || followsGoKey(e)) return;
      const taskId = selectedTaskIn(id);
      const task = taskId ? tasks.find((x) => x.id === taskId) : undefined;
      if (task) fn(task);
    };
  }

  const t = useTranslations("people.waiting");
  const menuExtra = (task: TaskView): MenuEntry[] => {
    const personIds = personIdsFor(task);
    return [
      {
        id: "follow-up",
        label: t("followedUp"),
        icon: BellRing,
        items: [
          ...FOLLOW_UP_CHOICES.map((days) => ({
            id: String(days),
            label: t("inDays", { days }),
            shortcut: bumpFollowUp(ctx.today, days) === bumpFollowUp(ctx.today) ? "u" : undefined,
            onSelect: () => ops.followUp(task, personIds, bumpFollowUp(ctx.today, days)),
          })),
          { id: "clear", label: t("clear"), onSelect: () => ops.followUp(task, personIds, null) },
        ],
      },
      { id: "resolve", label: t("gotItRemove"), icon: UserMinus, shortcut: "r", onSelect: () => ops.resolve(task, personIds) },
    ];
  };

  useEffect(trackKeys, []);
  useHotkeys([
    { keys: "u", handler: onSelected((task) => ops.followUp(task, personIdsFor(task), bumpFollowUp(ctx.today))) },
    { keys: "r", handler: onSelected((task) => ops.resolve(task, personIdsFor(task))) },
  ]);

  return (
    <TaskList
      id={id}
      tasks={tasks}
      ctx={ctx}
      match={match}
      sort="none"
      sortable={false}
      focusToggle={false}
      hidePeople={hidePeople}
      showProject={showProject}
      emptyState={emptyState}
      menuExtra={menuExtra}
      renderActions={(task) => (
        <WaitingActions task={task} personIds={personIdsFor(task)} since={since[task.id]} ctx={ctx} ops={ops} />
      )}
    />
  );
}

function WaitingActions({
  task,
  personIds,
  since,
  ctx,
  ops,
}: {
  task: TaskView;
  personIds: string[];
  since: ISODate | undefined;
  ctx: TaskListCtx;
  ops: Ops;
}) {
  const t = useTranslations("people.waiting");
  const dayLabel = useDayLabel(ctx.today);
  const [open, setOpen] = useState(false);
  const links = task.people.filter((p) => personIds.includes(p.id));
  const next = links
    .map((l) => l.followUpDate)
    .filter((d): d is string => Boolean(d))
    .sort()[0];
  const due = links.some((l) => isFollowUpDue(l, ctx.today));
  const days = since ? daysWaiting(since, ctx.today) : null;
  const nudgee = links.find((l) => l.role === "waiting_on") ?? links[0];

  return (
    <>
      {nudgee && <NudgeDraft taskId={task.id} personId={nudgee.id} personName={nudgee.name} daysWaiting={days} />}
      {/* "Since" is the day the person was linked as "waiting on"; a same-day "since today" says
          nothing, so only whole days show. */}
      {days !== null && days > 0 && (
        <span
          className="hidden items-center gap-1 px-1.5 text-xs text-muted-foreground tabular-nums @2xl:inline-flex"
          title={t("sinceTitle", { date: dayLabel(since!) })}
        >
          <Hourglass className="size-3" />
          {t("since", { days })}
        </span>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className={cn(
              "font-normal text-muted-foreground max-sm:gap-1 max-sm:px-1.5 max-sm:text-xs",
              due && "text-chart-2 hover:text-chart-2",
            )}
            aria-label={next ? t("followUp", { day: dayLabel(next) }) : t("noFollowUp")}
          >
            <BellRing />
            <span className={cn(!next && "hidden @xl:inline")}>{next ? dayLabel(next) : t("noFollowUp")}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto min-w-64" onCloseAutoFocus={(e) => e.preventDefault()}>
          <FollowUpPicker
            today={ctx.today}
            weekStartsOn={ctx.weekStartsOn}
            value={next ?? null}
            heading={`${t("followedUp")} · ${t("followedUpHint")}`}
            onPick={(date) => {
              setOpen(false);
              ops.followUp(task, personIds, date);
            }}
          />
        </PopoverContent>
      </Popover>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="font-normal text-muted-foreground" aria-label={t("gotIt")}>
            <Check />
            <span className="hidden @xl:inline">{t("gotIt")}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
          <DropdownMenuItem onSelect={() => ops.resolve(task, personIds)}>
            <UserMinus /> {t("gotItRemove")}
            <DropdownMenuShortcut>R</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => ops.complete(task)}>
            <CircleCheck /> {t("gotItComplete")}
            <DropdownMenuShortcut>X</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
