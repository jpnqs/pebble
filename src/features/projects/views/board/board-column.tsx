"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Check, GripVertical, MoreHorizontal, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TITLE_MAX, type TaskListCtx, type TaskView } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { COLUMN_NAME_MAX, DONE_VISIBLE, type BoardColumn } from "../../lib/board";
import { BoardCard } from "./board-card";

export type ColumnHandlers = {
  rename: (column: BoardColumn, name: string) => void;
  step: (column: BoardColumn, dir: -1 | 1) => void;
  makeDone: (column: BoardColumn) => void;
  remove: (column: BoardColumn) => void;
  addTask: (column: BoardColumn, title: string) => void;
  open: (task: TaskView) => void;
  move: (task: TaskView, column: BoardColumn) => void;
};

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function BoardColumnView({
  column,
  columns,
  tasks,
  ctx,
  selectedId,
  handlers,
  canDelete,
  showAdd,
  total,
}: {
  column: BoardColumn;
  columns: BoardColumn[];
  tasks: TaskView[];
  ctx: TaskListCtx;
  selectedId: string | null;
  handlers: ColumnHandlers;
  canDelete: boolean;
  /** Done columns have no "Add task". */
  showAdd: boolean;
  /** Count to show when more tasks exist than were loaded (the done column). */
  total?: number;
}) {
  const t = useTranslations("projects.board");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isOver } = useSortable({
    id: column.id,
    data: { type: "column" },
  });
  const [renaming, setRenaming] = useState(false);
  const nameRef = useRef<HTMLButtonElement>(null);
  const refocusName = useRef(false);
  useEffect(() => {
    if (!renaming && refocusName.current) {
      refocusName.current = false;
      nameRef.current?.focus();
    }
  }, [renaming]);
  const [limit, setLimit] = useState(DONE_VISIBLE);
  const index = columns.findIndex((c) => c.id === column.id);
  const shown = column.isDone ? tasks.slice(0, limit) : tasks;

  return (
    <section
      ref={setNodeRef}
      aria-label={column.name}
      data-board-column={column.id}
      style={{ transform: CSS.Translate.toString(transform), transition: reducedMotion() ? undefined : transition }}
      className={cn(
        "flex w-[82vw] max-w-72 shrink-0 snap-start flex-col self-start rounded-2xl bg-muted/50 p-2 transition-colors dark:bg-muted/40 md:max-h-[calc(100dvh-14rem)] md:min-h-64 md:w-auto md:max-w-96 md:min-w-60 md:flex-1 md:basis-0 md:self-stretch md:p-2.5",
        isOver && "bg-accent/60 dark:bg-accent/60",
        isDragging && "z-10 opacity-60",
      )}
    >
      <header
        className="group/header mb-2 flex items-center gap-1 px-1"
        onKeyDown={(e) => {
          // Alt + ← / → reorders the column from its header.
          if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
          e.preventDefault();
          e.stopPropagation();
          handlers.step(column, e.key === "ArrowLeft" ? -1 : 1);
        }}
      >
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-roledescription={t("drag.columnRole")}
          aria-label={t("dragColumn", { name: column.name })}
          className="grid size-6 shrink-0 cursor-grab place-items-center rounded-md text-muted-foreground/60 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 active:cursor-grabbing"
        >
          <GripVertical className="size-4" />
        </button>
        {renaming ? (
          <RenameInput
            initial={column.name}
            label={t("columnName")}
            onDone={(name, byKey) => {
              refocusName.current = byKey;
              setRenaming(false);
              if (name && name !== column.name) handlers.rename(column, name);
            }}
          />
        ) : (
          <button
            ref={nameRef}
            type="button"
            onClick={() => setRenaming(true)}
            title={column.name}
            className="min-w-0 flex-1 truncate rounded-md px-1 text-left text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
          >
            {column.name}
          </button>
        )}
        {column.isDone && <Check className="size-3.5 shrink-0 text-primary" aria-label={t("doneColumn")} />}
        <span className="min-w-5 rounded-full bg-background/80 px-1.5 text-center text-[11px] leading-5 text-muted-foreground tabular-nums dark:bg-background/40">
          {total ?? tasks.length}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={t("columnMenu", { name: column.name })} className="size-7 text-muted-foreground">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            <DropdownMenuItem onSelect={() => setRenaming(true)}>{t("rename")}</DropdownMenuItem>
            {!column.isDone && <DropdownMenuItem onSelect={() => handlers.makeDone(column)}>{t("markDone")}</DropdownMenuItem>}
            <DropdownMenuItem disabled={index <= 0} onSelect={() => handlers.step(column, -1)}>
              {t("moveLeft")}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={index >= columns.length - 1} onSelect={() => handlers.step(column, 1)}>
              {t("moveRight")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" className={cn(!canDelete && "opacity-50")} onSelect={() => handlers.remove(column)}>
              {t("delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <div className="flex min-h-12 flex-col gap-2 overflow-y-auto overscroll-contain px-0.5 pb-0.5">
        {shown.map((task) => (
          <BoardCard
            key={task.id}
            task={task}
            ctx={ctx}
            columns={columns}
            columnId={column.id}
            selected={task.id === selectedId}
            onOpen={() => handlers.open(task)}
            onMove={(target) => handlers.move(task, target)}
          />
        ))}
        {tasks.length === 0 && (
          <p className="rounded-xl border border-dashed border-border px-2 py-6 text-center text-xs text-muted-foreground">
            {t("empty")}
          </p>
        )}
        {column.isDone && tasks.length > limit && (
          <Button variant="ghost" size="sm" className="font-normal text-muted-foreground" onClick={() => setLimit((n) => n + DONE_VISIBLE)}>
            {t("showMore", { count: Math.min(DONE_VISIBLE, tasks.length - limit) })}
          </Button>
        )}
      </div>

      {showAdd && <AddCard label={t("addTask")} placeholder={t("addTaskPlaceholder")} onAdd={(title) => handlers.addTask(column, title)} />}
    </section>
  );
}

/** Inline name field: Enter saves, Esc or blur-with-no-change cancels. */
export function RenameInput({
  initial = "",
  label,
  placeholder,
  onDone,
}: {
  initial?: string;
  label: string;
  placeholder?: string;
  /** The cleaned-up name to save, or null when cancelled; `byKey` is false when the field just lost focus. */
  onDone: (name: string | null, byKey: boolean) => void;
}) {
  const [value, setValue] = useState(initial);
  const finished = useRef(false);
  const finish = (save: boolean, byKey = true) => {
    if (finished.current) return;
    finished.current = true;
    onDone(save ? value.replace(/\s+/g, " ").trim() || null : null, byKey);
  };
  return (
    <input
      autoFocus
      value={value}
      maxLength={COLUMN_NAME_MAX}
      placeholder={placeholder}
      aria-label={label}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(true, false)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          finish(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish(false);
        }
      }}
      className="h-7 min-w-0 flex-1 rounded-md bg-background px-1.5 text-sm font-medium outline-none ring-1 ring-border focus-visible:ring-2 focus-visible:ring-ring/50"
    />
  );
}

/** "+ Add task" at the bottom of a column: Enter adds and keeps the field open for the next one. */
function AddCard({ label, placeholder, onAdd }: { label: string; placeholder: string; onAdd: (title: string) => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const cancelled = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const refocusTrigger = useRef(false);
  useEffect(() => {
    if (!open && refocusTrigger.current) {
      refocusTrigger.current = false;
      trigger.current?.focus();
    }
  }, [open]);

  // On a phone the keyboard covers the bottom of the screen: keep the field visible once it has opened.
  useEffect(() => {
    if (!open) return;
    const show = () => field.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    show();
    const timer = window.setTimeout(show, 350);
    window.visualViewport?.addEventListener("resize", show);
    return () => {
      window.clearTimeout(timer);
      window.visualViewport?.removeEventListener("resize", show);
    };
  }, [open]);

  const submit = () => {
    const value = title.trim();
    if (!value) return;
    onAdd(value);
    setTitle("");
  };

  if (!open) {
    return (
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 flex min-h-10 w-full items-center gap-1.5 rounded-xl px-2 text-left text-sm text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
      >
        <Plus className="size-4" />
        {label}
      </button>
    );
  }
  return (
    <input
      ref={field}
      autoFocus
      value={title}
      maxLength={TITLE_MAX}
      placeholder={placeholder}
      aria-label={label}
      onChange={(e) => setTitle(e.target.value)}
      onBlur={() => {
        if (!cancelled.current) submit();
        cancelled.current = false;
        setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          submit();
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          cancelled.current = true;
          refocusTrigger.current = true;
          setTitle("");
          setOpen(false);
        }
      }}
      className="mt-2 h-10 w-full rounded-xl bg-background px-3 text-[15px] outline-none ring-1 ring-border placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring/50 md:text-sm"
    />
  );
}
