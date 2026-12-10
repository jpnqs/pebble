"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { createTask, deleteTask, restoreTask, setTaskStatus } from "@/server/tasks/actions";
import { cn } from "@/lib/utils";
import { TaskCheckbox } from "../components/task-checkbox";
import { optimistic } from "../lib/optimistic-store";

export type Subtask = { id: string; title: string; status: "open" | "done" | "cancelled" };

/** Checklist of subtasks: Enter adds, checkbox toggles, × deletes (with undo). */
export function Subtasks({ parentId, initial }: { parentId: string; initial: Subtask[] }) {
  const t = useTranslations("tasks.detail");
  const [items, setItems] = useState<Subtask[]>(initial);
  const [title, setTitle] = useState("");

  /** Keep the parent's "2/5" chip in lists in sync. */
  function syncParent(next: Subtask[]) {
    const live = next.filter((s) => s.status !== "cancelled");
    const settle = optimistic.patch(parentId, {
      subtaskCount: live.length,
      subtaskDoneCount: live.filter((s) => s.status === "done").length,
    });
    return settle;
  }

  function update(next: Subtask[]) {
    setItems(next);
    return syncParent(next);
  }

  async function add() {
    const value = title.trim();
    if (!value) return;
    setTitle("");
    const tempId = `temp-sub-${Date.now()}`;
    const next = [...items, { id: tempId, title: value, status: "open" as const }];
    const settle = update(next);
    const res = await createTask({ title: value, parentId });
    if (!res.ok) {
      toast.error(t("error"));
      setItems((list) => list.filter((s) => s.id !== tempId));
    } else {
      setItems((list) => list.map((s) => (s.id === tempId ? { id: res.data.id, title: value, status: "open" } : s)));
    }
    settle();
  }

  async function toggle(sub: Subtask) {
    if (sub.id.startsWith("temp-")) return;
    const status = sub.status === "done" ? "open" : "done";
    const settle = update(items.map((s) => (s.id === sub.id ? { ...s, status } : s)));
    const res = await setTaskStatus(sub.id, status);
    if (!res.ok) {
      toast.error(t("error"));
      setItems((list) => list.map((s) => (s.id === sub.id ? sub : s)));
    }
    settle();
  }

  async function remove(sub: Subtask) {
    if (sub.id.startsWith("temp-")) return;
    const index = items.indexOf(sub);
    const settle = update(items.filter((s) => s.id !== sub.id));
    const res = await deleteTask(sub.id);
    settle();
    if (!res.ok) {
      toast.error(t("error"));
      setItems((list) => [...list.slice(0, index), sub, ...list.slice(index)]);
      return;
    }
    toast(t("subtaskDeleted"), {
      action: {
        label: t("undo"),
        onClick: async () => {
          setItems((list) => [...list.slice(0, index), sub, ...list.slice(index)]);
          await restoreTask(res.data);
        },
      },
    });
  }

  return (
    <div className="space-y-0.5">
      {items.map((sub) => (
        <div key={sub.id} className="group/sub flex min-h-9 items-center gap-1 rounded-lg pr-1 hover:bg-muted/50">
          <TaskCheckbox
            size="sm"
            checked={sub.status === "done"}
            onToggle={() => void toggle(sub)}
            label={sub.status === "done" ? t("reopenSubtask") : t("completeSubtask")}
          />
          <span className={cn("flex-1 truncate text-sm", sub.status === "done" && "text-muted-foreground line-through")}>
            {sub.title}
          </span>
          <button
            type="button"
            onClick={() => void remove(sub)}
            aria-label={t("deleteSubtask")}
            className="grid size-7 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover/sub:opacity-100 hover:bg-background hover:text-foreground focus-visible:opacity-100"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ))}
      <div className="flex min-h-9 items-center gap-1 pr-1">
        <span className="grid size-9 place-items-center text-muted-foreground md:size-7">
          <Plus className="size-3.5" />
        </span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void add();
            }
          }}
          placeholder={t("addSubtask")}
          aria-label={t("addSubtask")}
          className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
        />
      </div>
    </div>
  );
}
