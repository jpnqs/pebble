"use client";

import { useDraggable } from "@dnd-kit/core";
import { Flag, MoreHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { MenuContent } from "@/components/item-menu/menu";
import { useItemMenu } from "@/components/item-menu/use-item-menu";
import { PRIORITY_COLOR, TaskMeta, type TaskListCtx, type TaskView } from "@/features/tasks";
import { cn } from "@/lib/utils";

type CardProps = {
  task: TaskView;
  ctx: TaskListCtx;
  selected: boolean;
  onOpen: () => void;
};

/** The look of a card (also used by the drag overlay). */
export function CardFace({
  task,
  ctx,
  selected,
  onOpen,
  trigger,
}: CardProps & {
  /** Makes the "⋯" button (none on the drag overlay). */
  trigger?: ReturnType<typeof useItemMenu>["trigger"];
}) {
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
      {trigger && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("cardMenu", { title: task.title })}
          {...trigger}
          className="absolute top-1 right-1 size-7 text-muted-foreground opacity-100 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100"
        >
          <MoreHorizontal />
        </Button>
      )}
    </div>
  );
}

/**
 * A card that can be dragged to another column (mouse, or a long press on touch screens). Right-click,
 * "⋯", or a long press let go in place opens its menu.
 */
export function BoardCard({ menu, onMenu, ...props }: CardProps & { menu: () => MenuContent; onMenu: () => void }) {
  const t = useTranslations("projects.board");
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: props.task.id,
    data: { type: "card", task: props.task },
  });
  const itemMenu = useItemMenu(menu, { selected: props.selected, onOpen: onMenu, draggable: true });
  return (
    <div
      ref={setNodeRef}
      {...itemMenu.props}
      {...attributes}
      {...listeners}
      aria-roledescription={t("drag.cardRole")}
      aria-label={props.task.title}
      // Selection and Enter come from the board's own keys; the inner button is the tab stop.
      tabIndex={-1}
      role="group"
      className={cn("touch-manipulation", isDragging && "opacity-40")}
    >
      <CardFace {...props} trigger={itemMenu.trigger} />
    </div>
  );
}
