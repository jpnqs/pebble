"use client";

import { ArrowLeft, ChevronDown, MoreHorizontal, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { projectColor } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { deleteProject, restoreProject, updateProject, type ProjectPatch } from "../actions";
import { ColorSwatches } from "../components/color-swatches";
import { PROJECT_STATUSES, type ProjectStatus } from "../lib/colors";
import { projectOptions } from "../lib/options-store";
import type { ProjectOption } from "../lib/types";

const STATUS_STYLE: Record<ProjectStatus, string> = {
  active: "bg-accent text-accent-foreground",
  paused: "bg-muted text-muted-foreground",
  done: "bg-muted text-muted-foreground",
};

/** Project title row: editable name, color and status, plus a small actions menu. */
export function ProjectHeader({ project }: { project: ProjectOption }) {
  const t = useTranslations("projects");
  const router = useRouter();
  // Local optimistic copy; adopts fresh server values when they change.
  const [value, setValue] = useState(project);
  const [synced, setSynced] = useState(project);
  if (project !== synced && JSON.stringify(project) !== JSON.stringify(synced)) {
    setSynced(project);
    setValue(project);
  }
  const [name, setName] = useState(project.name);
  const [nameSynced, setNameSynced] = useState(project.name);
  if (value.name !== nameSynced) {
    setNameSynced(value.name);
    setName(value.name);
  }
  const [colorOpen, setColorOpen] = useState(false);

  async function save(patch: ProjectPatch) {
    const prev = value;
    const next = { ...value, ...patch } as ProjectOption;
    setValue(next);
    projectOptions.upsert(next);
    const res = await updateProject(project.id, patch);
    if (!res.ok) {
      setValue(prev);
      projectOptions.upsert(prev);
      toast.error(t("toast.error"));
      return false;
    }
    return true;
  }

  /** Status changes move the project between overview groups, so they get an undo toast. */
  async function changeStatus(status: ProjectStatus) {
    const previous = value.status;
    if (status === previous) return;
    if (!(await save({ status }))) return;
    toast(t("toast.statusChanged", { status }), {
      action: {
        label: t("toast.undo"),
        onClick: async () => {
          setValue((v) => {
            const next = { ...v, status: previous };
            projectOptions.upsert(next);
            return next;
          });
          const res = await updateProject(project.id, { status: previous });
          if (!res.ok) toast.error(t("toast.error"));
        },
      },
    });
  }

  function saveName() {
    const trimmed = name.trim();
    if (!trimmed) return setName(value.name);
    if (trimmed !== value.name) void save({ name: trimmed });
  }

  async function remove() {
    const res = await deleteProject(project.id);
    if (!res.ok) return void toast.error(t("toast.error"));
    projectOptions.remove(project.id);
    const snapshot = res.data;
    router.push("/projects");
    toast(t("toast.deleted"), {
      duration: 10_000,
      action: {
        label: t("toast.undo"),
        onClick: async () => {
          const restored = await restoreProject(snapshot);
          if (!restored.ok) return void toast.error(t("toast.error"));
          projectOptions.upsert(restored.data);
          router.push(`/projects/${restored.data.id}`);
        },
      },
    });
  }

  return (
    <header className="mb-6 space-y-3">
      <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground">
        <Link href="/projects">
          <ArrowLeft /> {t("page.back")}
        </Link>
      </Button>
      <div className="flex items-start gap-1.5">
        <Popover open={colorOpen} onOpenChange={setColorOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={t("color.label")}
              title={t("color.label")}
              className="-ml-1.5 mt-0.5 grid size-7 shrink-0 place-items-center rounded-full outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 md:mt-1.5"
            >
              <span className="size-3.5 rounded-full" style={{ backgroundColor: projectColor(value.color) }} />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-auto p-3">
            <ColorSwatches
              value={value.color}
              onChange={(color) => {
                void save({ color });
              }}
              className="max-w-[12rem]"
            />
          </PopoverContent>
        </Popover>

        <textarea
          value={name}
          rows={1}
          maxLength={120}
          onChange={(e) => setName(e.target.value.replace(/\n/g, " "))}
          onBlur={saveName}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
            if (e.key === "Escape") {
              // React clears currentTarget after the handler, so keep the element for the next frame.
              const el = e.currentTarget;
              e.stopPropagation();
              setName(value.name);
              requestAnimationFrame(() => el.blur());
            }
          }}
          aria-label={t("page.rename")}
          className="field-sizing-content min-w-0 flex-1 resize-none rounded-lg bg-transparent text-2xl leading-snug font-semibold tracking-tight outline-none focus-visible:bg-muted/40 md:text-3xl"
        />

        <div className="mt-1.5 flex shrink-0 items-center gap-1 md:mt-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className={cn("rounded-full px-2.5", STATUS_STYLE[value.status])}>
                {t(`status.${value.status}`)}
                <ChevronDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup
                value={value.status}
                onValueChange={(s) => void changeStatus(s as ProjectStatus)}
              >
                {PROJECT_STATUSES.map((s) => (
                  <DropdownMenuRadioItem key={s} value={s}>
                    {t(`status.${s}`)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t("page.menu")} className="text-muted-foreground">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem variant="destructive" onSelect={() => void remove()}>
                <Trash2 /> {t("page.delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
