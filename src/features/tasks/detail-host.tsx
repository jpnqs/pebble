"use client";

import { useTranslations } from "next-intl";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useHotkeys } from "@/lib/keyboard/use-hotkeys";
import { cn } from "@/lib/utils";
import { getTaskDetail, type TaskDetail } from "./actions";
import { TaskDetailBody } from "./detail/task-detail";
import { isTempId } from "./lib/model";
import { optimistic, useOptimisticTask } from "./lib/optimistic-store";
import { usePageCtx } from "./lib/page-ctx";
import { NARROW_QUERY, useHydrated, useMediaQuery } from "./lib/use-media-query";
import { undoLast } from "./use-task-actions";
import { TaskUrlOpener } from "./url-opener";
import { taskDetail, useTaskDetail } from "./use-task-detail";

/**
 * Mounted once in the app shell: the task detail panel (side sheet on desktop, bottom sheet on
 * mobile) plus the global task undo key. Non-modal, so list shortcuts keep working while it is open.
 */
export function TaskDetailHost() {
  const t = useTranslations("tasks");
  const { id, focus, nonce, close } = useTaskDetail();
  // Mobile-first: narrow until measured, and the sheet only renders once hydrated, so its first
  // frame always uses the real viewport (bottom sheet on phones, side panel from `md` up).
  const hydrated = useHydrated();
  const desktop = !useMediaQuery(NARROW_QUERY, true);
  const pageCtx = usePageCtx();
  const live = useOptimisticTask(id);
  const [loaded, setLoaded] = useState<{ id: string; nonce: number; detail: TaskDetail | null } | null>(null);

  useHotkeys([
    {
      keys: "mod+z",
      handler: () => {
        if (!undoLast()) toast(t("toast.nothingToUndo"));
      },
    },
  ]);

  // A draft was opened before the server confirmed it: switch to the real id once known.
  useEffect(() => {
    if (!id || !isTempId(id)) return;
    void optimistic.resolveId(id).then((realId) => {
      if (realId && taskDetail.get().id === id) taskDetail.open(realId, taskDetail.get().focus);
    });
  }, [id]);

  // Load notes/subtasks for the open task (drafts that aren't saved yet have nothing to load).
  useEffect(() => {
    if (!id || isTempId(id)) return;
    let cancelled = false;
    getTaskDetail(id)
      .then((detail) => {
        if (!cancelled) setLoaded({ id, nonce, detail });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ id, nonce, detail: null });
      });
    return () => {
      cancelled = true;
    };
  }, [id, nonce]);

  // Refetched on every open, so subtasks added in an earlier visit show up.
  const detail = loaded?.id === id && loaded.nonce === nonce ? loaded.detail : undefined;
  // Prefer the live (optimistic) version shown in lists; fall back to the fetched one.
  const task = live ?? detail?.task;
  const ctx = detail?.ctx ?? pageCtx;
  const subtasks = detail ? detail.task.subtasks.map((s) => ({ id: s.id, title: s.title, status: s.status })) : null;
  const missing = detail === null && !live;

  return (
    <>
      <Suspense fallback={null}>
        <TaskUrlOpener />
      </Suspense>
      <Sheet open={hydrated && Boolean(id)} onOpenChange={(open) => !open && close()} modal={false}>
        <SheetContent
          side={desktop ? "right" : "bottom"}
          data-task-detail=""
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => {
            // A field that reverts on Esc (e.g. renaming a subtask) gets Esc first: the panel stays.
            if ((e.target as HTMLElement | null)?.closest?.("[data-escape-reverts]")) e.preventDefault();
          }}
          onInteractOutside={(e) => {
            // Clicking another task (or a toast) switches/keeps the panel instead of closing it.
            const target = e.target as HTMLElement | null;
            if (target?.closest("[data-task-row], [data-sonner-toaster], [data-radix-popper-content-wrapper], [data-item-menu-sheet]")) {
              e.preventDefault();
            }
            // The command palette acts on the open task ("Attach to meeting…"), so it keeps the panel.
            if (target?.closest("[role=dialog]")?.querySelector("[cmdk-root]")) e.preventDefault();
          }}
          className={cn(
            "gap-0 overflow-y-auto",
            desktop
              ? "data-[side=right]:w-full data-[side=right]:sm:max-w-md"
              : "max-h-[88dvh] rounded-t-2xl pb-[env(safe-area-inset-bottom)]",
          )}
        >
          <SheetHeader className="px-5 pt-5 pb-2">
            <SheetTitle className="sr-only">{t("detail.heading")}</SheetTitle>
            <SheetDescription className="sr-only">{t("detail.description")}</SheetDescription>
            {!desktop && <div className="mx-auto -mt-2 mb-1 h-1 w-10 rounded-full bg-muted-foreground/20" aria-hidden />}
          </SheetHeader>
          {task && ctx ? (
            <TaskDetailBody
              key={`${task.id}-${nonce}`}
              task={task}
              subtasks={isTempId(task.id) ? [] : subtasks}
              ai={Boolean(detail?.ai) && !isTempId(task.id)}
              ctx={ctx}
              focus={focus}
              onClose={close}
            />
          ) : missing ? (
            <p className="px-5 pb-8 text-sm text-muted-foreground">{t("detail.notFound")}</p>
          ) : (
            <div className="space-y-4 px-5 pb-8">
              <Skeleton className="h-7 w-3/4" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
