"use client";

import { CircleCheck, Circle, ListTodo, Loader2, User, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CommandEmpty, CommandGroup, CommandItem } from "@/components/ui/command";
import { taskDetail } from "@/features/tasks/use-task-detail";
import { projectColor } from "@/features/tasks/lib/project-color";
import { EMPTY_FILTERS, filtersToQuery } from "@/lib/tasks/filters";
import type { PaletteResults } from "./actions";
import { searchPatterns } from "./lib/query";
import { usePaletteQuery } from "./query-store";
import { usePaletteSearch } from "./use-palette-search";

/**
 * Everything in the palette that depends on what's typed: the search results, a quiet "Searching…"
 * line while they load, and the empty state. Only this re-renders per keystroke.
 */
export function PaletteSearch({ commandIds, onPick }: { commandIds: ReadonlySet<string>; onPick: () => void }) {
  const t = useTranslations("palette");
  const router = useRouter();
  const query = usePaletteQuery();
  const search = usePaletteSearch(query);
  const q = query.trim().replace(/\s+/g, " ");
  return (
    <>
      {search.loading && (
        // Not an item: it never takes the selection, and cmdk always shows it.
        <div role="status" className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          {t("searching")}
        </div>
      )}
      <CommandEmpty>{search.loading ? null : t("empty")}</CommandEmpty>
      <PaletteResultGroups results={search.results} commandIds={commandIds} onPick={onPick} />
      {/* The palette shows a few title matches; All tasks has every one, notes included. */}
      {!search.loading && searchPatterns(q).length > 0 && (
        <CommandGroup>
          <CommandItem
            value="search-all-tasks"
            keywords={[t("searchAllTasks", { q }), q]}
            onSelect={() => {
              onPick();
              router.push(`/tasks${filtersToQuery({ ...EMPTY_FILTERS, q })}`);
            }}
          >
            <ListTodo />
            <span className="truncate">{t("searchAllTasks", { q })}</span>
          </CommandItem>
        </CommandGroup>
      )}
    </>
  );
}

/**
 * Search results in the Ctrl/⌘ K palette. A task opens in the detail panel right where you are;
 * projects and people open their pages. Projects and people that already have an "Open …" command
 * (`projects-open-<id>`, `people-open-<id>` in `commandIds`) aren't listed twice.
 */
export function PaletteResultGroups({
  results: all,
  commandIds,
  onPick,
}: {
  results: PaletteResults;
  commandIds: ReadonlySet<string>;
  onPick: () => void;
}) {
  const t = useTranslations("palette");
  const router = useRouter();
  const results = {
    tasks: all.tasks,
    projects: all.projects.filter((p) => !commandIds.has(`projects-open-${p.id}`)),
    people: all.people.filter((p) => !commandIds.has(`people-open-${p.id}`)),
  };

  return (
    <>
      {results.tasks.length > 0 && (
        <CommandGroup heading={t("groupTasks")}>
          {results.tasks.map((task) => (
            <CommandItem
              key={task.id}
              value={`task:${task.id}`}
              keywords={[task.title, task.project?.name ?? ""]}
              onSelect={() => {
                onPick();
                taskDetail.open(task.id);
              }}
            >
              {task.done ? <CircleCheck className="text-primary" /> : <Circle />}
              <span className={task.done ? "truncate text-muted-foreground line-through" : "truncate"}>{task.title}</span>
              {task.project && (
                <span className="ml-auto flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="size-2 rounded-full" style={{ backgroundColor: projectColor(task.project.color) }} />
                  {task.project.name}
                </span>
              )}
            </CommandItem>
          ))}
        </CommandGroup>
      )}
      {results.projects.length > 0 && (
        <CommandGroup heading={t("groupProjects")}>
          {results.projects.map((project) => (
            <CommandItem
              key={project.id}
              value={`project:${project.id}`}
              keywords={[project.name]}
              onSelect={() => {
                onPick();
                router.push(`/projects/${project.id}`);
              }}
            >
              <span className="grid size-4 place-items-center">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: projectColor(project.color) }} />
              </span>
              <span className="truncate">{project.name}</span>
              {project.status !== "active" && (
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{t(`projectStatus.${project.status as "paused" | "done"}`)}</span>
              )}
            </CommandItem>
          ))}
        </CommandGroup>
      )}
      {results.people.length > 0 && (
        <CommandGroup heading={t("groupPeople")}>
          {results.people.map((person) => (
            <CommandItem
              key={person.id}
              value={`person:${person.id}`}
              keywords={[person.name, person.team ?? ""]}
              onSelect={() => {
                onPick();
                router.push(`/people/${person.id}`);
              }}
            >
              {person.isTeam ? <Users /> : <User />}
              <span className="truncate">{person.name}</span>
              {person.team && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{person.team}</span>}
            </CommandItem>
          ))}
        </CommandGroup>
      )}
    </>
  );
}
