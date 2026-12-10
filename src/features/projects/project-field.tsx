"use client";

import { ChevronDown, FolderOpen } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useOptimisticTask, useTaskActions } from "@/features/tasks";
import type { TaskView } from "@/server/tasks/queries";
import { updateTask, type UpdateTaskInput } from "@/server/tasks/actions";
import { createProject } from "./actions";
import { ColorDot } from "./components/color-dot";
import { ProjectPicker } from "./components/project-picker";
import { nextColor } from "./lib/colors";
import { projectOptions, useProjectOptions } from "./lib/options-store";
import type { ProjectOption } from "./lib/types";

/** `update` never looks at the day context; this only satisfies the hook's signature. */
const NO_CTX = { today: "1970-01-01", weekStartsOn: 1 };

/**
 * Project picker inside the task detail panel. Owned by the projects feature;
 * rendered by the tasks feature. Persists via `updateTask(taskId, { projectId })`.
 */
export function ProjectField({ taskId, project }: { taskId: string; project: TaskView["project"] }) {
  const t = useTranslations("projects");
  const [open, setOpen] = useState(false);
  const { options } = useProjectOptions();
  const live = useOptimisticTask(taskId);
  const actions = useTaskActions(NO_CTX);
  // The value picked here wins: the task may leave the page's lists afterwards (e.g. removed from
  // the project it was shown in), and the panel's fetched copy would then be stale.
  const [local, setLocal] = useState<{ taskId: string; project: TaskView["project"] } | null>(null);

  const current = local?.taskId === taskId ? local.project : live ? live.project : project;

  async function assign(next: TaskView["project"]) {
    setOpen(false);
    if ((next?.id ?? null) === (current?.id ?? null)) return;
    const prev = current;
    setLocal({ taskId, project: next });
    if (live) {
      // `project` only feeds the optimistic row; the server schema strips it.
      const ok = await actions.update(live, { projectId: next?.id ?? null, project: next } as UpdateTaskInput);
      if (!ok) setLocal({ taskId, project: prev });
      return;
    }
    const res = await updateTask(taskId, { projectId: next?.id ?? null });
    if (!res.ok) {
      setLocal({ taskId, project: prev });
      toast.error(t("toast.error"));
    }
  }

  const toRef = (o: ProjectOption) => ({ id: o.id, name: o.name, color: o.color });

  async function create(name: string) {
    setOpen(false);
    const res = await createProject({ name, color: nextColor(projectOptions.get().options.map((o) => o.color)) });
    if (!res.ok) return void toast.error(t("toast.error"));
    projectOptions.upsert(res.data);
    await assign(toRef(res.data));
  }

  return (
    <section className="space-y-1.5">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("field.label")}</h3>
      <div className="flex items-center gap-1">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="max-w-full font-normal" aria-label={t("field.change")}>
              {current ? <ColorDot color={current.color} /> : <FolderOpen />}
              <span className="truncate">{current ? current.name : t("field.none")}</span>
              <ChevronDown className="text-muted-foreground" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 p-0">
            <ProjectPicker
              options={options}
              currentId={current?.id ?? null}
              onPick={(o) => void assign(toRef(o))}
              onClear={() => void assign(null)}
              onCreate={(name) => void create(name)}
            />
          </PopoverContent>
        </Popover>
        {current && (
          <Button variant="ghost" size="sm" asChild className="text-muted-foreground">
            <Link href={`/projects/${current.id}`}>{t("field.open")}</Link>
          </Button>
        )}
      </div>
    </section>
  );
}
