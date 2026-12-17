"use client";

import { Check, ChevronDown, GanttChart } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useTaskErrorMessage } from "@/features/tasks/use-task-error";
import { setTaskPhase } from "@/server/tasks/actions";
import { ColorDot } from "./components/color-dot";
import { loadTaskPhases } from "./timeline-actions";

type Phase = { id: string; name: string; color: string };
type State = { key: string; phaseId: string | null; phases: Phase[] };

/**
 * Phase picker inside the task detail panel, next to the Project field. Owned by the projects feature;
 * rendered by the tasks feature, which passes the task and its project. Shown only when the project has
 * phases (see its Timeline tab). Persists via `setTaskPhase`.
 */
export function TaskPhaseField({ taskId, projectId }: { taskId: string; projectId: string | null }) {
  const t = useTranslations("projects.phaseField");
  const taskError = useTaskErrorMessage();
  const [state, setState] = useState<State | null>(null);
  const [open, setOpen] = useState(false);
  const key = `${taskId}:${projectId ?? ""}`;
  const draft = taskId.startsWith("temp-");

  useEffect(() => {
    if (draft || !projectId) return;
    let cancelled = false;
    void loadTaskPhases(taskId).then((res) => {
      if (!cancelled && res.ok) setState({ key, ...res.data });
    });
    return () => {
      cancelled = true;
    };
  }, [taskId, projectId, key, draft]);

  const current = state?.key === key ? state : null;
  if (draft || !projectId || !current || current.phases.length === 0) return null;
  const phase = current.phases.find((p) => p.id === current.phaseId) ?? null;

  async function pick(next: Phase | null) {
    setOpen(false);
    if ((next?.id ?? null) === current!.phaseId) return;
    const previous = current!.phaseId;
    setState({ ...current!, phaseId: next?.id ?? null });
    const res = await setTaskPhase(taskId, next?.id ?? null);
    if (!res.ok) {
      setState({ ...current!, phaseId: previous });
      toast.error(taskError(res));
    }
  }

  return (
    <section className="space-y-1.5">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("label")}</h3>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="max-w-full font-normal" aria-label={t("change")}>
            {phase ? <ColorDot color={phase.color} /> : <GanttChart />}
            <span className="truncate">{phase ? phase.name : t("none")}</span>
            <ChevronDown className="text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-1">
          <ul role="listbox" aria-label={t("label")}>
            {[null, ...current.phases].map((p) => (
              <li key={p?.id ?? "none"}>
                <button
                  type="button"
                  role="option"
                  aria-selected={(p?.id ?? null) === current.phaseId}
                  onClick={() => void pick(p)}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent"
                >
                  {p ? <ColorDot color={p.color} /> : <span className="size-2.5" />}
                  <span className="min-w-0 flex-1 truncate">{p ? p.name : t("none")}</span>
                  {(p?.id ?? null) === current.phaseId && <Check className="size-4 text-muted-foreground" />}
                </button>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </section>
  );
}
