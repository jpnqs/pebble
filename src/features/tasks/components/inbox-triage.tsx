"use client";

import { Check, Loader2, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { useAiErrorToast } from "@/components/ai/use-ai-error";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useLinkSyncToast } from "@/features/connections/use-link-sync-toast";
import { draftChips } from "@/features/quick-add/ai-review";
import { useQuickAddLabels } from "@/features/quick-add/labels";
import { TOKEN_BG } from "@/features/quick-add/token-styles";
import { placementPatch } from "@/lib/tasks/placement";
import { cn } from "@/lib/utils";
import { moveTask, setTaskPeople, updateTask } from "@/server/tasks/actions";
import { triageInbox } from "../ai-actions";
import type { TriageSuggestion } from "../lib/ai";
import type { TaskListCtx, TaskView } from "../lib/model";
import { optimistic } from "../lib/optimistic-store";
import { useTaskErrorMessage } from "../use-task-error";
import { buddy } from "@/features/buddy/store";

type State = { status: "idle" } | { status: "thinking" } | { status: "review"; items: TriageSuggestion[] };

/**
 * "Sort with Claude": one request suggests where every inbox item goes; you pick which to apply.
 * Used on the Inbox page and in the Inbox zero routine.
 */
export function InboxTriage({ tasks, ctx, className }: { tasks: TaskView[]; ctx: TaskListCtx; className?: string }) {
  const t = useTranslations("tasks.triage");
  const errorMessage = useTaskErrorMessage();
  const linkSyncToast = useLinkSyncToast();
  const tq = useTranslations("quickAdd");
  const labels = useQuickAddLabels(ctx.today);
  const aiError = useAiErrorToast();
  const [state, setState] = useState<State>({ status: "idle" });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState(false);

  async function sort() {
    setState({ status: "thinking" });
    const res = await buddy.think(triageInbox()).catch(() => ({ ok: false as const, error: "failed" as const }));
    if (!res.ok) {
      setState({ status: "idle" });
      return aiError(res.error);
    }
    // Only items still in the inbox here (one may have moved while Claude was thinking).
    const open = new Set(tasks.map((task) => task.id));
    const items = res.data.filter((s) => open.has(s.id));
    if (items.length === 0) {
      setState({ status: "idle" });
      return toast(t("nothing"));
    }
    setState({ status: "review", items });
    setPicked(new Set(items.map((s) => s.id)));
  }

  async function apply() {
    if (state.status !== "review") return;
    const chosen = state.items.filter((s) => picked.has(s.id));
    const byId = new Map(tasks.map((task) => [task.id, task]));
    setApplying(true);
    const done: { task: TaskView; s: TriageSuggestion }[] = [];
    for (const s of chosen) {
      const task = byId.get(s.id);
      if (!task) continue;
      const settle = optimistic.patch(task.id, placementPatch(s.placement, ctx, task));
      const fields = {
        ...(s.projectId && { projectId: s.projectId }),
        ...(s.dueDate && { dueDate: s.dueDate }),
        ...(s.estimateMin && { estimateMin: s.estimateMin }),
        ...(s.priority && { priority: s.priority }),
      };
      const results = await Promise.all([
        s.placement.kind !== "inbox" ? moveTask(task.id, s.placement) : null,
        Object.keys(fields).length ? updateTask(task.id, fields) : null,
        s.people.length
          ? setTaskPeople(task.id, [
              ...task.people.map((p) => ({ personId: p.id, role: p.role, followUpDate: p.followUpDate, linkedAt: p.linkedAt })),
              ...s.people,
            ])
          : null,
      ]);
      settle();
      const failure = results.find((r) => r && !r.ok);
      if (failure && !failure.ok) {
        // A specific reason (gone, too long, …) goes under the general line; "unknown" would only repeat it.
        toast.error(t("error"), failure.code === "unknown" ? undefined : { description: errorMessage(failure) });
        break;
      }
      const linked = results[2];
      if (linked?.ok) linkSyncToast(linked.data);
      done.push({ task, s });
    }
    setApplying(false);
    setState({ status: "idle" });
    if (done.length === 0) return;
    // Everything sorted: inbox zero deserves a bigger cheer.
    buddy.celebrate(done.length === tasks.length);
    toast(t("applied", { count: done.length }), {
      duration: 6000,
      action: { label: t("undo"), onClick: () => void undo(done) },
    });
  }

  /** Puts every applied task back as it was (inbox, fields, people). */
  async function undo(done: { task: TaskView; s: TriageSuggestion }[]) {
    await Promise.all(
      done.map(async ({ task, s }) => {
        const settle = optimistic.patch(task.id, placementPatch({ kind: "inbox" }, ctx, task));
        await Promise.all([
          s.placement.kind !== "inbox" ? moveTask(task.id, { kind: "inbox" }) : null,
          s.projectId || s.dueDate || s.estimateMin || s.priority
            ? updateTask(task.id, {
                projectId: task.projectId,
                dueDate: task.dueDate,
                estimateMin: task.estimateMin,
                priority: task.priority,
              })
            : null,
          s.people.length
            ? setTaskPeople(
                task.id,
                task.people.map((p) => ({ personId: p.id, role: p.role, followUpDate: p.followUpDate, linkedAt: p.linkedAt })),
              )
            : null,
        ]);
        settle();
      }),
    );
    toast(t("undone"));
  }

  if (tasks.length === 0 && state.status === "idle") return null;

  return (
    <div className={cn("space-y-3", className)}>
      {state.status !== "review" && (
        <Button
          variant="outline"
          size="sm"
          className="rounded-full font-normal text-muted-foreground hover:text-foreground max-sm:h-10 max-sm:px-4 max-sm:text-sm"
          disabled={state.status === "thinking"}
          onClick={sort}
        >
          {state.status === "thinking" ? <Loader2 className="animate-spin" /> : <Sparkles className="text-primary" />}
          {state.status === "thinking" ? t("thinking", { count: tasks.length }) : t("sort")}
        </Button>
      )}

      <AnimatePresence initial={false}>
        {state.status === "review" && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden rounded-2xl border bg-card px-2 py-2"
          >
            <p className="flex items-center gap-1.5 px-2 pt-1 pb-2 text-sm font-medium">
              <Sparkles className="size-3.5 text-primary" />
              {t("suggests", { count: state.items.length })}
            </p>
            <ul className="space-y-0.5">
              {state.items.map((s) => {
                const id = `triage-${s.id}`;
                const on = picked.has(s.id);
                const chips = draftChips(
                  {
                    input: {
                      title: s.title,
                      placement: s.placement,
                      ...(s.dueDate && { dueDate: s.dueDate }),
                      ...(s.estimateMin && { estimateMin: s.estimateMin }),
                      ...(s.priority && { priority: s.priority }),
                      people: s.people,
                    },
                    projectName: s.projectName,
                    newProject: false,
                  },
                  labels,
                  tq,
                );
                return (
                  <li key={s.id}>
                    <label
                      htmlFor={id}
                      className="flex cursor-pointer items-start gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-muted/50"
                    >
                      <Checkbox
                        id={id}
                        className="mt-0.5"
                        checked={on}
                        onCheckedChange={(checked) =>
                          setPicked((prev) => {
                            const next = new Set(prev);
                            if (checked) next.add(s.id);
                            else next.delete(s.id);
                            return next;
                          })
                        }
                      />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-sm", !on && "text-muted-foreground line-through")}>{s.title}</span>
                        <span className={cn("mt-1.5 flex flex-wrap gap-1.5", !on && "opacity-50")}>
                          {chips.map((c) => (
                            <span
                              key={c.key}
                              className={cn(
                                "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium text-foreground/80",
                                TOKEN_BG[c.kind],
                              )}
                            >
                              {c.label}
                            </span>
                          ))}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-end gap-2 px-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setState({ status: "idle" })} disabled={applying}>
                {t("dismiss")}
              </Button>
              <Button size="sm" onClick={apply} disabled={applying || picked.size === 0}>
                {applying ? <Loader2 className="animate-spin" /> : <Check />}
                {t("apply", { count: picked.size })}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
