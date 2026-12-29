"use client";

import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS as DndCSS } from "@dnd-kit/utilities";
import { generateKeyBetween } from "fractional-indexing";
import { ChevronRight, FolderKanban, GripVertical, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import type { MenuContent } from "@/components/item-menu/menu";
import { useItemMenu } from "@/components/item-menu/use-item-menu";
import { EmptyState } from "@/components/page-header";
import { Shortcut } from "@/components/shortcut";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useHotkeys, type Hotkey } from "@/lib/keyboard/use-hotkeys";
import { cn } from "@/lib/utils";
import { createProject, deleteProject, reorderProject, restoreProject, updateProject } from "../actions";
import { ColorDot } from "../components/color-dot";
import { ColorSwatches } from "../components/color-swatches";
import { nextColor, type ProjectColorName, type ProjectStatus } from "../lib/colors";
import { useNewProjectRequests } from "../lib/new-project";
import { projectOptions } from "../lib/options-store";
import type { ProjectSummary } from "../lib/types";
import { useProjectMenu } from "../lib/use-project-menu";

type Change =
  | { type: "add"; project: ProjectSummary }
  | { type: "patch"; id: string; patch: Partial<ProjectSummary> }
  | { type: "remove"; id: string };

function applyChange(list: ProjectSummary[], change: Change): ProjectSummary[] {
  if (change.type === "add") return [...list, change.project];
  if (change.type === "remove") return list.filter((p) => p.id !== change.id);
  return list.map((p) => (p.id === change.id ? { ...p, ...change.patch } : p));
}

const byRank = (a: ProjectSummary, b: ProjectSummary) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0);

function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

/** Crisp list of projects: active ones sortable on top, paused and done collapsed below. */
export function ProjectsOverview({ projects }: { projects: ProjectSummary[] }) {
  const t = useTranslations("projects");
  const router = useRouter();
  const [list, apply] = useOptimistic(projects, applyChange);
  const [, startTransition] = useTransition();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<"paused" | "done", boolean>>({ paused: false, done: false });
  const [creating, setCreating] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const groups = useMemo(() => {
    const sorted = [...list].sort(byRank);
    return {
      active: sorted.filter((p) => p.status === "active"),
      paused: sorted.filter((p) => p.status === "paused"),
      done: sorted.filter((p) => p.status === "done"),
    };
  }, [list]);

  /** Rows reachable with J/K, in screen order. */
  const navigable = useMemo(
    () => [
      ...groups.active,
      ...(expanded.paused ? groups.paused : []),
      ...(expanded.done ? groups.done : []),
    ],
    [groups, expanded],
  );
  const selectedIndex = navigable.findIndex((p) => p.id === selectedId);
  const selected = selectedIndex >= 0 ? navigable[selectedIndex]! : null;

  // Palette "New project": open the create row (also when the request came from another page).
  const requests = useNewProjectRequests();
  const handled = useRef(0);
  useEffect(() => {
    if (requests > handled.current) {
      handled.current = requests;
      setCreating(true);
    }
  }, [requests]);

  // N starts a new project here (instead of the global quick add, which also listens to N).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== "n" || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (document.querySelector('[role="dialog"][data-state="open"], [role="menu"][data-state="open"]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setCreating(true);
    }
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    rootRef.current
      ?.querySelector(`[data-project-row="${CSS.escape(selectedId)}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId]);

  function step(dir: 1 | -1) {
    if (navigable.length === 0) return;
    const index = selectedIndex < 0 ? (dir === 1 ? 0 : navigable.length - 1) : selectedIndex + dir;
    const next = navigable[Math.min(Math.max(index, 0), navigable.length - 1)]!;
    setSelectedId(next.id);
  }

  function groupOf(p: ProjectSummary) {
    return groups[p.status];
  }

  /** Move `project` to position `to` inside its status group. */
  function moveTo(project: ProjectSummary, to: number) {
    const group = groupOf(project);
    const from = group.findIndex((p) => p.id === project.id);
    if (from < 0 || to < 0 || to >= group.length || to === from) return;
    const moved = arrayMove(group, from, to);
    const before = moved[to - 1] ?? null;
    const after = moved[to + 1] ?? null;
    let rank: string;
    try {
      rank = generateKeyBetween(before?.rank ?? null, after?.rank ?? null);
    } catch {
      rank = project.rank;
    }
    startTransition(async () => {
      apply({ type: "patch", id: project.id, patch: { rank } });
      const res = await reorderProject(project.id, before?.id ?? null, after?.id ?? null);
      if (!res.ok) toast.error(t("toast.error"));
    });
  }

  function save(project: ProjectSummary, patch: { color?: ProjectColorName; status?: ProjectStatus }, saved?: () => void) {
    startTransition(async () => {
      apply({ type: "patch", id: project.id, patch });
      const res = await updateProject(project.id, patch);
      if (!res.ok) return void toast.error(t("toast.error"));
      projectOptions.upsert(res.data);
      saved?.();
    });
  }

  const projectMenu = useProjectMenu({
    color: (p, color) => p.color !== color && save(p, { color }),
    status(p, status) {
      const previous = p.status;
      if (status === previous) return;
      save(p, { status }, () =>
        toast(t("toast.statusChanged", { status }), {
          action: { label: t("toast.undo"), onClick: () => save({ ...p, status }, { status: previous }) },
        }),
      );
    },
    moveTo,
    remove(p) {
      startTransition(async () => {
        apply({ type: "remove", id: p.id });
        const res = await deleteProject(p.id);
        if (!res.ok) return void toast.error(t("toast.error"));
        projectOptions.remove(p.id);
        const snapshot = res.data;
        toast(t("toast.deleted"), {
          duration: 10_000,
          action: {
            label: t("toast.undo"),
            onClick: async () => {
              const restored = await restoreProject(snapshot);
              if (!restored.ok) return void toast.error(t("toast.error"));
              projectOptions.upsert(restored.data);
            },
          },
        });
      });
    },
  });

  function reorder(dir: 1 | -1) {
    if (!selected) return;
    const group = groupOf(selected);
    moveTo(selected, group.findIndex((p) => p.id === selected.id) + dir);
  }

  const base: Hotkey[] = [
    { keys: "j", handler: () => step(1) },
    { keys: "k", handler: () => step(-1) },
  ];
  const whenSelected: Hotkey[] = [
    { keys: "arrowdown", handler: () => step(1) },
    { keys: "arrowup", handler: () => step(-1) },
    { keys: "enter", handler: () => selected && router.push(`/projects/${selected.id}`) },
    { keys: "alt+arrowup", handler: () => reorder(-1) },
    { keys: "alt+arrowdown", handler: () => reorder(1) },
    { keys: "escape", handler: () => setSelectedId(null) },
  ];
  useHotkeys(selected && !creating ? [...base, ...whenSelected] : creating ? [] : base);

  function create(name: string, color: ProjectColorName) {
    const temp: ProjectSummary = {
      id: `temp-${Date.now()}`,
      name,
      color,
      status: "active",
      rank: "~",
      openCount: 0,
      doneCount: 0,
      nextTask: null,
      quietDays: null,
    };
    startTransition(async () => {
      apply({ type: "add", project: temp });
      const res = await createProject({ name, color });
      if (!res.ok) return void toast.error(t("toast.error"));
      projectOptions.upsert(res.data);
      setSelectedId(res.data.id);
    });
  }

  // Stable id, so dnd-kit's generated aria ids match between server and client.
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
  );

  function onDragEnd(e: DragEndEvent) {
    const project = groups.active.find((p) => p.id === e.active.id);
    if (!project || !e.over) return;
    const to = groups.active.findIndex((p) => p.id === e.over!.id);
    moveTo(project, to);
  }

  const rowProps = (p: ProjectSummary) => ({
    project: p,
    selected: p.id === selectedId,
    onSelect: () => setSelectedId(p.id),
    menu: () => {
      const group = groupOf(p);
      return projectMenu(p, { index: group.findIndex((x) => x.id === p.id), count: group.length });
    },
  });

  return (
    <div ref={rootRef} className="space-y-8">
      <div className="space-y-2">
        {groups.active.length === 0 && !creating && <EmptyState icon={FolderKanban}>{t("overview.empty")}</EmptyState>}
        <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={groups.active.map((p) => p.id)} strategy={verticalListSortingStrategy}>
            <ul aria-label={t("overview.listLabel")} className="space-y-2">
              {groups.active.map((p) => (
                <SortableProjectRow key={p.id} {...rowProps(p)} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>

        {creating ? (
          <NewProjectRow
            defaultColor={nextColor(list.map((p) => p.color))}
            onCreate={(name, color) => {
              create(name, color);
              setCreating(false);
            }}
            onCancel={() => setCreating(false)}
          />
        ) : (
          <Button
            variant="ghost"
            onClick={() => setCreating(true)}
            className="h-11 w-full justify-start gap-2 rounded-xl px-4 text-muted-foreground md:h-10"
          >
            <Plus />
            {t("overview.new")}
            <Shortcut keys="n" className="ml-auto hidden md:inline-flex" />
          </Button>
        )}
        {groups.active.length > 1 && (
          <p className="hidden items-center gap-1.5 px-1 pt-1 text-xs text-muted-foreground/80 md:flex">
            {t.rich("overview.keysHint", {
              move: () => (
                <span className="inline-flex items-center gap-0.5">
                  <Shortcut keys="j" />/<Shortcut keys="k" />
                </span>
              ),
              open: () => <Shortcut keys="enter" />,
              create: () => <Shortcut keys="n" />,
              reorder: () => (
                <span className="inline-flex items-center gap-0.5">
                  <Shortcut keys="alt+↑" />/<Shortcut keys="↓" />
                </span>
              ),
            })}
          </p>
        )}
      </div>

      {(["paused", "done"] as const).map((status) =>
        groups[status].length === 0 ? null : (
          <section key={status} className="space-y-2">
            <button
              type="button"
              aria-expanded={expanded[status]}
              onClick={() => setExpanded((s) => ({ ...s, [status]: !s[status] }))}
              className="flex min-h-8 items-center gap-1.5 rounded-lg px-1 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
            >
              <ChevronRight className={cn("size-4 transition-transform", expanded[status] && "rotate-90")} />
              {t(`overview.${status}`)}
              <span className="text-xs font-normal tabular-nums">{groups[status].length}</span>
            </button>
            {expanded[status] && (
              <ul className="space-y-2">
                {groups[status].map((p) => (
                  <ProjectRow key={p.id} {...rowProps(p)} muted />
                ))}
              </ul>
            )}
          </section>
        ),
      )}
    </div>
  );
}

// ── Rows ─────────────────────────────────────────────────────────────────────

type RowProps = {
  project: ProjectSummary;
  selected: boolean;
  onSelect: () => void;
  menu: () => MenuContent;
  muted?: boolean;
  handle?: React.ReactNode;
  style?: React.CSSProperties;
  dragging?: boolean;
  ref?: React.Ref<HTMLLIElement>;
};

function SortableProjectRow(props: Omit<RowProps, "handle" | "style" | "dragging" | "ref">) {
  const t = useTranslations("projects.overview");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: props.project.id,
    disabled: props.project.id.startsWith("temp-"),
  });
  return (
    <ProjectRow
      {...props}
      ref={setNodeRef}
      dragging={isDragging}
      style={{ transform: DndCSS.Transform.toString(transform), transition }}
      handle={
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          tabIndex={-1}
          aria-label={t("dragHandle")}
          className="hidden cursor-grab touch-none self-stretch px-1 text-muted-foreground/50 opacity-0 transition-opacity group-hover:opacity-100 hover:text-muted-foreground active:cursor-grabbing md:flex md:items-center"
        >
          <GripVertical className="size-4" />
        </button>
      }
    />
  );
}

function ProjectRow({ project: p, selected, onSelect, menu, muted, handle, style, dragging, ref }: RowProps) {
  const t = useTranslations("projects.overview");
  const total = p.openCount + p.doneCount;
  const pct = total === 0 ? 0 : Math.round((p.doneCount / total) * 100);
  const temp = p.id.startsWith("temp-");
  const itemMenu = useItemMenu(temp ? undefined : menu, { selected, onOpen: onSelect });
  return (
    <li
      ref={ref}
      {...itemMenu.props}
      style={style}
      data-project-row={p.id}
      data-selected={selected || undefined}
      className={cn(
        "group relative flex items-stretch rounded-xl border border-border/70 bg-card transition-colors",
        "hover:border-border hover:bg-accent/40",
        selected && "border-primary/40 bg-accent/60 ring-2 ring-primary/20",
        dragging && "z-10 shadow-lg",
        temp && "opacity-60",
      )}
    >
      {handle}
      <Link
        href={temp ? "/projects" : `/projects/${p.id}`}
        onFocus={onSelect}
        onMouseDown={onSelect}
        aria-disabled={temp}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3 rounded-xl px-4 py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/30",
          handle && "md:pl-1",
        )}
      >
        <ColorDot color={p.color} className={cn("size-3", muted && "opacity-60")} />
        <div className="min-w-0 flex-1">
          <div className={cn("truncate font-medium", muted && "text-muted-foreground")}>{p.name}</div>
          <div className="truncate text-sm text-muted-foreground">
            {p.nextTask ? t("next", { title: p.nextTask.title }) : p.status === "active" ? t("noNext") : null}
          </div>
          {p.quietDays !== null && (
            <div className="truncate text-xs text-muted-foreground/70">{t("lastTouched", { count: p.quietDays })}</div>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className="text-xs text-muted-foreground tabular-nums">{t("openCount", { count: p.openCount })}</span>
          {total > 0 && (
            <div
              className="h-1 w-16 overflow-hidden rounded-full bg-muted"
              role="img"
              aria-label={t("progress", { done: p.doneCount, total })}
              title={t("progress", { done: p.doneCount, total })}
            >
              <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: "var(--primary)" }} />
            </div>
          )}
        </div>
      </Link>
    </li>
  );
}

// ── Create row ───────────────────────────────────────────────────────────────

function NewProjectRow({
  defaultColor,
  onCreate,
  onCancel,
}: {
  defaultColor: ProjectColorName;
  onCreate: (name: string, color: ProjectColorName) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("projects.overview");
  const [name, setName] = useState("");
  const [color, setColor] = useState<ProjectColorName>(defaultColor);
  const inputRef = useRef<HTMLInputElement>(null);

  function submit() {
    const trimmed = name.trim();
    if (!trimmed) return onCancel();
    onCreate(trimmed, color);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        }
      }}
      className="space-y-3 rounded-xl border border-border bg-card p-3"
    >
      <div className="flex items-center gap-2">
        <ColorDot color={color} className="ml-1 size-3" />
        <Input
          ref={inputRef}
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("namePlaceholder")}
          aria-label={t("namePlaceholder")}
          maxLength={120}
          className="h-9 border-0 bg-transparent px-1 text-base shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ColorSwatches
          value={color}
          onChange={(c) => {
            setColor(c);
          }}
        />
        <div className="flex items-center gap-2">
          <span className="hidden text-xs text-muted-foreground lg:inline">{t("createHint")}</span>
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {t("cancel")}
          </Button>
          <Button type="submit" size="sm" disabled={!name.trim()}>
            {t("create")}
          </Button>
        </div>
      </div>
    </form>
  );
}

