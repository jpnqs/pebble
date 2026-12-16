"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import type { Placement } from "@/lib/tasks/placement";
import type { CreateTaskInput } from "@/server/tasks/actions";
import { TITLE_MAX } from "../lib/model";
import type { TaskActions } from "../use-task-actions";

/** Inline "Add task" row at the bottom of a list. Enter adds and keeps the input open for the next one. */
export function AddTaskRow({
  actions,
  listId,
  placement,
  defaults,
  label,
}: {
  actions: TaskActions;
  listId: string;
  placement: Placement;
  defaults?: Omit<Partial<CreateTaskInput>, "title" | "placement">;
  label?: string;
}) {
  const t = useTranslations("tasks.add");
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  // Esc closes without adding; the blur that follows must not add the typed text after all.
  const cancelledRef = useRef(false);

  function submit() {
    const value = title.trim();
    if (!value) return;
    void actions.create({ ...defaults, title: value, placement }, listId);
    setTitle("");
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-11 w-full items-center gap-1 rounded-xl pr-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground md:min-h-10"
      >
        <span className="grid size-11 place-items-center md:size-8">
          <Plus className="size-4" />
        </span>
        {label ?? t("label")}
      </button>
    );
  }

  return (
    <div className="flex min-h-11 items-center gap-1 rounded-xl bg-muted/40 pr-2 md:min-h-10">
      <span className="grid size-11 shrink-0 place-items-center md:size-8">
        <span className="size-[18px] rounded-full border-[1.5px] border-dashed border-muted-foreground/40" />
      </span>
      <input
        ref={inputRef}
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            cancelledRef.current = true;
            setTitle("");
            setOpen(false);
          }
        }}
        onBlur={() => {
          if (!cancelledRef.current) submit();
          cancelledRef.current = false;
          setOpen(false);
        }}
        maxLength={TITLE_MAX}
        placeholder={t("placeholder")}
        aria-label={label ?? t("label")}
        className="h-10 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground/70 md:text-sm"
      />
      <span className="hidden text-xs text-muted-foreground md:inline">{t("hint")}</span>
    </div>
  );
}
