"use client";

import { useDraggable } from "@dnd-kit/core";
import { Check, Flag, MoreHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PRIORITY_COLOR, TaskMeta, type TaskListCtx, type TaskView } from "@/features/tasks";
import { cn } from "@/lib/utils";
import type { BoardColumn } from "../../lib/board";

type CardProps = {
  task: TaskView;
  ctx: TaskListCtx;
  columns: BoardColumn[];
  /** The column the card is shown in. */
  columnId: string;
  selected: boolean;
  onOpen: () => void;
  onMove: (column: BoardColumn) => void;
};

/** The look of a card (also used by the drag overlay). */
export function CardFace({
  task,
  ctx,
  columns,
  columnId,
  selected,
  onOpen,
  onMove,
  menu = true,
}: CardProps & { menu?: boolean }) {
  const t = useTranslations("projects.board");
  const tTasks = useTranslations("tasks");
  const done = task.status === "done";
  return (
    <div
      data-task-row={task.id}
      className={cn(
        "lift group relative rounded-xl border bg-card px-3 py-2.5 text-sm shadow-xs outline-none dark:bg-muted",
        "has-[[data-card-open]:focus-visible]:ring-3 has-[[data-card-open]:focus-visible]:ring-ring/30",
        selected && "ring-2 ring-primary/40",
        done && "py-1.5 opacity-70 shadow-none",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        // Dragging starts on the card; this button only handles taps and Enter.
        data-card-open
        className="block w-full rounded-md pr-6 text-left outline-none"
      >
        <span
          title={done ? task.title : undefined}
          className={cn(
            "block text-[15px] leading-snug wrap-anywhere md:text-sm",
            // A single very long word (a pasted URL or file name) breaks anywhere so it stays next to the flag.
            /\S{28,}/.test(task.title) && "break-all",
            done && "truncate text-muted-foreground line-through",
          )}
        >
          {!done && task.priority > 0 && (
            <Flag
              aria-label={tTasks(`priority.${task.priority as 1 | 2 | 3}`)}
              className={cn("mr-1.5 inline size-3 -translate-y-px fill-current", PRIORITY_COLOR[task.priority as 1 | 2 | 3])}
            />
          )}
          {task.title}
        </span>
        {!done && <TaskMeta task={task} ctx={ctx} showProject={false} hidePriority className="mt-1" />}
      </button>
      {menu && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("cardMenu", { title: task.title })}
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute top-1 right-1 size-7 text-muted-foreground opacity-100 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 data-[state=open]:opacity-100"
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            <DropdownMenuItem onSelect={onOpen}>{t("open")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-muted-foreground">{t("moveTo")}</DropdownMenuLabel>
            {columns.map((c) => (
              <DropdownMenuItem key={c.id} disabled={c.id === columnId} onSelect={() => onMove(c)}>
                {c.name}
                {c.id === columnId && <Check className="ml-auto size-4" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

/** A card that can be dragged to another column (mouse, or a long press on touch screens). */
export function BoardCard(props: CardProps) {
  const t = useTranslations("projects.board");
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: props.task.id,
    data: { type: "card", task: props.task },
  });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      aria-roledescription={t("drag.cardRole")}
      aria-label={props.task.title}
      // Selection and Enter come from the board's own keys; the inner button is the tab stop.
      tabIndex={-1}
      role="group"
      className={cn("touch-manipulation", isDragging && "opacity-40")}
    >
      <CardFace {...props} />
    </div>
  );
}
