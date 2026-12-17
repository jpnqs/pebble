"use client";

import { useDraggable } from "@dnd-kit/core";
import { Check, MoreHorizontal } from "lucide-react";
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
import { TaskMeta, type TaskListCtx, type TaskView } from "@/features/tasks";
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
  const done = task.status === "done";
  return (
    <div
      data-task-row={task.id}
      className={cn(
        "lift group relative rounded-xl border bg-card px-3 py-2.5 text-sm shadow-xs outline-none dark:bg-muted",
        selected && "ring-2 ring-primary/40",
        done && "opacity-70",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        // Dragging starts on the card; this button only handles taps and Enter.
        className="block w-full rounded-md pr-6 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
      >
        <span className={cn("block text-[15px] leading-snug break-words md:text-sm", done && "line-through")}>
          {task.title}
        </span>
        <TaskMeta task={task} ctx={ctx} showProject={false} className="mt-1" />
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
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: props.task.id,
    data: { type: "card", task: props.task },
  });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      // Selection and Enter come from the board's own keys; the inner button is the tab stop.
      tabIndex={-1}
      role="group"
      className={cn("touch-manipulation", isDragging && "opacity-40")}
    >
      <CardFace {...props} />
    </div>
  );
}
