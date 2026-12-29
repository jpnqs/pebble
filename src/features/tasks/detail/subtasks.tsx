"use client";

import { CircleCheck, ListPlus, Loader2, Pencil, Plus, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { MenuContent } from "@/components/item-menu/menu";
import { useItemMenu } from "@/components/item-menu/use-item-menu";
import { useAiErrorToast } from "@/components/ai/use-ai-error";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { createTask, deleteTask, restoreTask, setTaskStatus, updateTask } from "@/server/tasks/actions";
import { cn } from "@/lib/utils";
import { suggestSteps } from "../ai-actions";
import { TaskCheckbox } from "../components/task-checkbox";
import { TITLE_MAX } from "../lib/model";
import { optimistic } from "../lib/optimistic-store";
import { useTaskErrorMessage } from "../use-task-error";
import { buddy } from "@/features/buddy/store";

let tempSeq = 0;
/** Placeholder id for a subtask the server hasn't confirmed yet. */
const tempId = () => `temp-sub-${++tempSeq}`;

export type Subtask = { id: string; title: string; status: "open" | "done" | "cancelled" };

/** The parent's subtask chip numbers for a checklist. */
function counts(list: Subtask[]) {
  const live = list.filter((s) => s.status !== "cancelled");
  return { subtaskCount: live.length, subtaskDoneCount: live.filter((s) => s.status === "done").length };
}

/** One line of the checklist, with its menu on right-click or hold. */
function SubtaskItem({ menu, ...props }: React.ComponentProps<"div"> & { menu?: () => MenuContent }) {
  const itemMenu = useItemMenu(menu);
  return <div {...props} {...itemMenu.props} />;
}

/** Checklist of subtasks: Enter adds, checkbox toggles, × deletes (with undo). */
export function Subtasks({
  parentId,
  initial,
  ai = false,
  start = null,
}: {
  parentId: string;
  initial: Subtask[];
  ai?: boolean;
  /** Opened to make the task smaller: "suggest" asks Pebble for steps (a click), "add" focuses the field. */
  start?: "suggest" | "add" | null;
}) {
  const t = useTranslations("tasks.detail");
  const errorMessage = useTaskErrorMessage();
  const [items, setItems] = useState<Subtask[]>(initial);
  // The latest list, for undo toasts that outlive the render they were made in.
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  });
  const [title, setTitle] = useState("");
  // Claude's suggested steps (nothing is added until you pick them).
  const aiError = useAiErrorToast();
  const [thinking, setThinking] = useState(false);
  const [ideas, setIdeas] = useState<string[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());

  async function suggest() {
    setThinking(true);
    const res = await buddy.think(suggestSteps(parentId)).catch(() => ({ ok: false as const, error: "failed" as const }));
    setThinking(false);
    if (!res.ok) return aiError(res.error);
    setIdeas(res.data);
    setPicked(new Set(res.data.map((_, i) => i)));
  }

  // Run the requested start once the checklist is on screen (a timer, so Strict Mode's second
  // mount doesn't ask twice: the first one is cleared).
  const startRef = useRef({ start, suggest });
  useEffect(() => {
    startRef.current = { start, suggest };
  });
  const addRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      const { start, suggest } = startRef.current;
      if (start === "suggest") void suggest();
      else if (start === "add") addRef.current?.focus();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  async function addIdeas() {
    if (!ideas) return;
    const chosen = ideas.filter((_, i) => picked.has(i));
    setIdeas(null);
    const temps = chosen.map((value) => ({ id: tempId(), title: value, status: "open" as const }));
    const settle = update([...items, ...temps]);
    for (const temp of temps) {
      const res = await createTask({ title: temp.title, parentId });
      setItems((list) =>
        res.ok
          ? list.map((s) => (s.id === temp.id ? { id: res.data.id, title: temp.title, status: "open" } : s))
          : list.filter((s) => s.id !== temp.id),
      );
      if (!res.ok) {
        toast.error(errorMessage(res));
        break;
      }
    }
    settle();
  }

  /** Keep the parent's "2/5" chip in lists in sync. */
  function syncParent(next: Subtask[]) {
    return optimistic.patch(parentId, counts(next));
  }

  function update(next: Subtask[]) {
    setItems(next);
    return syncParent(next);
  }

  async function add() {
    const value = title.trim();
    if (!value) return;
    setTitle("");
    const temp = tempId();
    const next = [...items, { id: temp, title: value, status: "open" as const }];
    const settle = update(next);
    const res = await createTask({ title: value, parentId });
    if (!res.ok) {
      toast.error(errorMessage(res));
      setItems((list) => list.filter((s) => s.id !== temp));
    } else {
      setItems((list) => list.map((s) => (s.id === temp ? { id: res.data.id, title: value, status: "open" } : s)));
    }
    settle();
  }

  async function toggle(sub: Subtask) {
    if (sub.id.startsWith("temp-")) return;
    const status = sub.status === "done" ? "open" : "done";
    const settle = update(items.map((s) => (s.id === sub.id ? { ...s, status } : s)));
    const res = await setTaskStatus(sub.id, status);
    if (!res.ok) {
      toast.error(errorMessage(res));
      setItems((list) => list.map((s) => (s.id === sub.id ? sub : s)));
      return settle(counts(items));
    }
    settle();
  }

  // ── Renaming (click or Enter on a title; Enter/blur saves, Esc reverts) ──
  const [editing, setEditing] = useState<{ id: string; draft: string } | null>(null);

  function setTitleOf(id: string, value: string) {
    setItems((list) => list.map((s) => (s.id === id ? { ...s, title: value } : s)));
  }

  async function rename(sub: Subtask, value: string, withUndo = true) {
    const next = value.trim();
    if (!next || next === sub.title || sub.id.startsWith("temp-")) return;
    setTitleOf(sub.id, next);
    const res = await updateTask(sub.id, { title: next });
    if (!res.ok) {
      toast.error(errorMessage(res));
      return setTitleOf(sub.id, sub.title);
    }
    if (!withUndo) return;
    toast(t("subtaskRenamed"), {
      action: { label: t("undo"), onClick: () => void rename({ ...sub, title: next }, sub.title, false) },
    });
  }

  function finishEditing(save: boolean) {
    if (!editing) return;
    const sub = items.find((s) => s.id === editing.id);
    setEditing(null);
    if (save && sub) void rename(sub, editing.draft);
  }

  async function remove(sub: Subtask) {
    if (sub.id.startsWith("temp-")) return;
    const index = items.indexOf(sub);
    const settle = update(items.filter((s) => s.id !== sub.id));
    const res = await deleteTask(sub.id);
    if (!res.ok) {
      toast.error(errorMessage(res));
      setItems((list) => [...list.slice(0, index), sub, ...list.slice(index)]);
      return settle(counts(items));
    }
    settle();
    toast(t("subtaskDeleted"), {
      action: {
        label: t("undo"),
        onClick: async () => {
          const list = itemsRef.current;
          const restored = [...list.slice(0, index), sub, ...list.slice(index)];
          const back = update(restored);
          const again = await restoreTask(res.data);
          if (!again.ok) {
            toast.error(errorMessage(again));
            setItems((list) => list.filter((s) => s.id !== sub.id));
            return back(counts(restored.filter((s) => s.id !== sub.id)));
          }
          back();
        },
      },
    });
  }

  const menuFor = (sub: Subtask): MenuContent => ({
    title: sub.title,
    groups: [
      [
        {
          id: "done",
          label: t(sub.status === "done" ? "reopenSubtask" : "completeSubtask"),
          icon: sub.status === "done" ? RotateCcw : CircleCheck,
          onSelect: () => void toggle(sub),
        },
        { id: "rename", label: t("renameSubtask"), icon: Pencil, onSelect: () => setEditing({ id: sub.id, draft: sub.title }) },
      ],
      [{ id: "delete", label: t("deleteSubtask"), icon: Trash2, destructive: true, onSelect: () => void remove(sub) }],
    ],
  });

  return (
    <div className="space-y-0.5">
      {items.map((sub) => (
        <SubtaskItem key={sub.id} menu={sub.id.startsWith("temp-") ? undefined : () => menuFor(sub)} className="group/sub flex min-h-9 items-center gap-1 rounded-lg pr-1 hover:bg-muted/50">
          <TaskCheckbox
            size="sm"
            checked={sub.status === "done"}
            onToggle={() => void toggle(sub)}
            label={sub.status === "done" ? t("reopenSubtask") : t("completeSubtask")}
          />
          {editing?.id === sub.id ? (
            <input
              autoFocus
              value={editing.draft}
              onChange={(e) => setEditing({ id: sub.id, draft: e.target.value })}
              onBlur={() => finishEditing(true)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Enter") {
                  e.preventDefault();
                  finishEditing(true);
                } else if (e.key === "Escape") {
                  // Revert this field only; the panel stays open.
                  e.preventDefault();
                  e.stopPropagation();
                  finishEditing(false);
                }
              }}
              aria-label={t("editSubtask")}
              data-escape-reverts=""
              maxLength={TITLE_MAX}
              className="h-8 min-w-0 flex-1 rounded-md bg-background px-1.5 text-sm outline-none ring-1 ring-ring/40"
            />
          ) : (
            <span
              role="button"
              tabIndex={sub.id.startsWith("temp-") ? -1 : 0}
              title={t("editSubtask")}
              onClick={() => !sub.id.startsWith("temp-") && setEditing({ id: sub.id, draft: sub.title })}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !sub.id.startsWith("temp-")) {
                  e.preventDefault();
                  setEditing({ id: sub.id, draft: sub.title });
                }
              }}
              className={cn(
                "flex-1 cursor-text truncate rounded-md px-1.5 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                sub.status === "done" && "text-muted-foreground line-through",
              )}
            >
              {sub.title}
            </span>
          )}
          <button
            type="button"
            onClick={() => void remove(sub)}
            aria-label={t("deleteSubtask")}
            className="grid size-7 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover/sub:opacity-100 hover:bg-background hover:text-foreground focus-visible:opacity-100 pointer-coarse:size-9 pointer-coarse:opacity-100"
          >
            <X className="size-3.5" />
          </button>
        </SubtaskItem>
      ))}
      <div className="flex min-h-9 items-center gap-1 pr-1">
        <span className="grid size-9 place-items-center text-muted-foreground md:size-7">
          <Plus className="size-3.5" />
        </span>
        <input
          ref={addRef}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void add();
            }
          }}
          placeholder={t("addSubtask")}
          aria-label={t("addSubtask")}
          maxLength={TITLE_MAX}
          className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
        />
        {ai && !ideas && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 shrink-0 font-normal text-muted-foreground max-sm:h-9"
            onClick={suggest}
            disabled={thinking}
          >
            {thinking ? <Loader2 className="animate-spin" /> : <Sparkles className="text-primary" />}
            {thinking ? t("suggesting") : t("suggestSteps")}
          </Button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {ideas && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-1 rounded-xl border border-dashed border-primary/30 bg-primary/5 p-1.5">
              <ul>
                {ideas.map((idea, i) => {
                  const id = `step-idea-${i}`;
                  return (
                    <li key={id}>
                      <label htmlFor={id} className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 hover:bg-background/60">
                        <Checkbox
                          id={id}
                          checked={picked.has(i)}
                          onCheckedChange={(checked) =>
                            setPicked((prev) => {
                              const next = new Set(prev);
                              if (checked) next.add(i);
                              else next.delete(i);
                              return next;
                            })
                          }
                        />
                        <span className={cn("text-sm", !picked.has(i) && "text-muted-foreground line-through")}>{idea}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <div className="flex justify-end gap-1.5 pt-1">
                <Button variant="ghost" size="sm" className="h-7" onClick={() => setIdeas(null)}>
                  {t("dismissSteps")}
                </Button>
                <Button size="sm" className="h-7" onClick={addIdeas} disabled={picked.size === 0}>
                  <ListPlus />
                  {t("addSteps", { count: picked.size })}
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
