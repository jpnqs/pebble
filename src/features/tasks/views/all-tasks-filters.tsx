"use client";

import { ArrowDownUp, Check, ChevronDown, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  clearFilter,
  COMPLETED_PRESETS,
  DUE_RANGES,
  ESTIMATES,
  FOCUS_OPTIONS,
  isCompletedPreset,
  LISTS,
  NO_PROJECT,
  PRIORITIES,
  REPEAT_OPTIONS,
  ROLES,
  SORTS,
  STATUSES,
  toggleValue,
  WHEN_RANGES,
  type FilterKey,
  type TaskFilters,
  type TaskSort,
} from "@/lib/tasks/filters";
import { cn } from "@/lib/utils";
import type { TaskFilterOptions } from "@/server/tasks/browse";
import { useDayLabel } from "../components/task-meta";
import { projectColor } from "../lib/project-color";

type Option = { value: string; label: string; hint?: string; color?: string };

/** Keys that get a button in the bar (`q` has the search field, `role` lives in the People menu). */
const BAR_KEYS = [
  "status",
  "list",
  "when",
  "due",
  "focus",
  "priority",
  "estimate",
  "project",
  "person",
  "meeting",
  "tag",
  "repeat",
  "completed",
] as const satisfies readonly FilterKey[];
type BarKey = (typeof BAR_KEYS)[number];

/** Option lists and single/multi choice of every bar filter. */
function useFilterOptions(options: TaskFilterOptions, today: string) {
  const t = useTranslations("tasks.all");
  const dayLabel = useDayLabel(today);
  const enumOptions = <V extends string | number>(key: string, values: readonly V[]): Option[] =>
    values.map((v) => ({ value: String(v), label: t(`${key}.${v}` as never) }));

  return {
    status: enumOptions("status", STATUSES),
    list: enumOptions("list", LISTS),
    when: enumOptions("when", WHEN_RANGES),
    due: enumOptions("when", DUE_RANGES),
    focus: enumOptions("focus", FOCUS_OPTIONS),
    priority: enumOptions("priority", PRIORITIES),
    estimate: enumOptions("estimate", ESTIMATES),
    project: [
      { value: NO_PROJECT, label: t("project.none") },
      ...options.projects.map((p) => ({
        value: p.id,
        label: p.name,
        color: p.color,
        hint: p.status === "done" ? t("project.done") : undefined,
      })),
    ],
    person: options.people.map((p) => ({ value: p.id, label: p.name, hint: p.isTeam ? t("person.team") : undefined })),
    meeting: options.meetings.map((m) => ({ value: m.id, label: m.title, hint: dayLabel(m.date) })),
    tag: options.tags.map((tag) => ({ value: tag.id, label: tag.name })),
    repeat: enumOptions("repeat", REPEAT_OPTIONS),
    completed: enumOptions("completed", COMPLETED_PRESETS),
  } satisfies Record<BarKey, Option[]>;
}

const SINGLE: ReadonlySet<BarKey> = new Set(["focus", "repeat", "completed"]);
const SEARCHABLE: ReadonlySet<BarKey> = new Set(["project", "person", "meeting", "tag"]);

/** Selected values of a bar filter as strings (for the option lists). */
function selectedValues(filters: TaskFilters, key: BarKey): string[] {
  const value = filters[key];
  if (Array.isArray(value)) return value.map(String);
  return value === null ? [] : [value];
}

/** The filters with one option of `key` picked or unpicked. */
function pick(filters: TaskFilters, key: BarKey, value: string): TaskFilters {
  if (SINGLE.has(key)) {
    const current = filters[key] as string | null;
    return { ...filters, [key]: current === value ? null : value };
  }
  if (key === "priority") return toggleValue(filters, "priority", Number(value) as TaskFilters["priority"][number]);
  return toggleValue(filters, key as "status", value as TaskFilters["status"][number]);
}

export function AllTasksFilterBar({
  filters,
  options,
  today,
  onChange,
}: {
  filters: TaskFilters;
  options: TaskFilterOptions;
  today: string;
  onChange: (next: TaskFilters) => void;
}) {
  const t = useTranslations("tasks.all");
  const lists = useFilterOptions(options, today);
  const dayLabel = useDayLabel(today);
  const inlineDay = useDayLabel(today, { inline: true });
  const searchPlaceholders: Partial<Record<BarKey, string>> = {
    project: t("project.search"),
    person: t("person.search"),
    meeting: t("meeting.search"),
  };

  /** What an active filter is set to, in words ("Open, Done"); null when it isn't set. */
  function summary(key: BarKey): string | null {
    if (key === "completed") return filters.completed ? completedLabel(filters.completed) : null;
    const names = selectedValues(filters, key).map((v) => lists[key].find((o) => o.value === v)?.label ?? "…");
    if (key === "person" && filters.role) {
      const role = t(`role.${filters.role}`);
      return names.length ? t("chip.withRole", { values: joinNames(names), role }) : role;
    }
    return names.length ? joinNames(names) : null;
  }

  function joinNames(names: string[]) {
    return names.length > 2 ? t("chip.more", { first: names.slice(0, 2).join(", "), count: names.length - 2 }) : names.join(", ");
  }

  function completedLabel(value: string) {
    if (isCompletedPreset(value)) return t(`completed.${value}`);
    const [from, to] = value.split("..");
    if (from && to) return t("completed.range", { from: dayLabel(from), to: dayLabel(to) });
    return from ? t("completed.since", { from: inlineDay(from) }) : t("completed.until", { to: inlineDay(to!) });
  }

  return (
    <div
      role="toolbar"
      aria-label={t("filtersLabel")}
      // Phones: one row that scrolls sideways instead of four rows above the list.
      className="flex items-center gap-1 focus-mode:hidden max-md:-mx-4 max-md:overflow-x-auto max-md:px-4 max-md:[scrollbar-width:none] md:flex-wrap"
    >
      {BAR_KEYS.map((key) => (
        <FilterButton
          key={key}
          label={t(`filters.${key}`)}
          summary={summary(key)}
          options={lists[key]}
          selected={selectedValues(filters, key)}
          searchable={SEARCHABLE.has(key)}
          searchPlaceholder={searchPlaceholders[key]}
          emptyText={key === "tag" ? t("tag.empty") : key === "meeting" && options.meetings.length === 0 ? t("meeting.empty") : t("noMatches")}
          onPick={(value) => onChange(pick(filters, key, value))}
          onClear={() => onChange(key === "person" ? { ...filters, person: [], role: null } : clearFilter(filters, key))}
          footer={
            key === "person" ? (
              <RolePicker value={filters.role} onChange={(role) => onChange({ ...filters, role })} />
            ) : key === "completed" ? (
              <CompletedRange value={filters.completed} today={today} onChange={(completed) => onChange({ ...filters, completed })} />
            ) : null
          }
        />
      ))}
      <SortPicker value={filters.sort} onChange={(sort) => onChange({ ...filters, sort })} />
    </div>
  );
}

/**
 * One filter. Unset it is a quiet button; set it becomes a pill that says what it's set to
 * ("Status: Open, Done") with its own × to clear it, so the bar doubles as the row of chips.
 */
function FilterButton({
  label,
  summary,
  options,
  selected,
  searchable,
  searchPlaceholder,
  emptyText,
  onPick,
  onClear,
  footer,
}: {
  label: string;
  summary: string | null;
  options: Option[];
  selected: string[];
  searchable: boolean;
  searchPlaceholder?: string;
  emptyText: string;
  onPick: (value: string) => void;
  onClear: () => void;
  footer?: React.ReactNode;
}) {
  const t = useTranslations("tasks.all");
  const active = summary !== null;
  const text = active ? t("chip.values", { label, values: summary }) : label;
  return (
    <Popover>
      <span
        className={cn(
          "inline-flex h-8 max-w-full shrink-0 items-center rounded-full transition-colors pointer-coarse:h-10",
          active ? "bg-accent text-accent-foreground" : "text-muted-foreground",
        )}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            title={active ? text : undefined}
            className={cn(
              "inline-flex h-full min-w-0 items-center gap-1 rounded-full text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              active ? "pr-1 pl-3 hover:bg-background/40" : "px-3 hover:bg-muted hover:text-foreground data-[state=open]:bg-muted data-[state=open]:text-foreground",
            )}
          >
            <span className="max-w-56 truncate">{text}</span>
            {!active && <ChevronDown className="size-3.5 shrink-0 opacity-60" />}
          </button>
        </PopoverTrigger>
        {active && (
          <button
            type="button"
            aria-label={t("removeFilter", { label: text })}
            onClick={onClear}
            className="mr-1 grid size-6 shrink-0 place-items-center rounded-full outline-none pointer-coarse:size-8 hover:bg-background/60 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <X className="size-3.5" />
          </button>
        )}
      </span>
      <PopoverContent
        align="start"
        className="w-64 p-0"
        onOpenAutoFocus={(e) => {
          // Start on the options (or their search), not on a field in the footer.
          e.preventDefault();
          const root = e.currentTarget as HTMLElement;
          (root.querySelector<HTMLElement>("[cmdk-input]") ?? root.querySelector<HTMLElement>("[cmdk-root]"))?.focus();
        }}
      >
        <Command>
          {searchable && <CommandInput placeholder={searchPlaceholder} />}
          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>
            {options.length > 0 && (
              <CommandGroup>
                {options.map((o) => {
                  const on = selected.includes(o.value);
                  return (
                    <CommandItem key={o.value} value={`${o.label} ${o.value}`} onSelect={() => onPick(o.value)} aria-checked={on}>
                      {o.color !== undefined && (
                        <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: projectColor(o.color) }} />
                      )}
                      <span className="truncate">{o.label}</span>
                      {o.hint && <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">{o.hint}</span>}
                      <Check className={cn("ml-auto", !on && "invisible")} />
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
        {/* Outside the Command, so its key handling (Enter, arrows) leaves the footer's fields alone. */}
        {footer && <div className="border-t">{footer}</div>}
      </PopoverContent>
    </Popover>
  );
}

function RolePicker({
  value,
  onChange,
}: {
  value: TaskFilters["role"];
  onChange: (role: TaskFilters["role"]) => void;
}) {
  const t = useTranslations("tasks.all");
  const choices = [null, ...ROLES] as const;
  return (
    <div className="flex gap-1 p-1.5" role="radiogroup" aria-label={t("filters.role")}>
      {choices.map((role) => (
        <Button
          key={role ?? "any"}
          size="sm"
          variant={value === role ? "secondary" : "ghost"}
          role="radio"
          aria-checked={value === role}
          className="h-7 flex-1 px-2 text-xs font-normal"
          onClick={() => onChange(role)}
        >
          {t(`role.${role ?? "any"}`)}
        </Button>
      ))}
    </div>
  );
}

function CompletedRange({
  value,
  today,
  onChange,
}: {
  value: string | null;
  today: string;
  onChange: (completed: string | null) => void;
}) {
  const t = useTranslations("tasks.all.completed");
  const [initialFrom = "", initialTo = ""] = value && !isCompletedPreset(value) ? value.split("..") : [];
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  return (
    <form
      className="space-y-2 p-2"
      onSubmit={(e) => {
        e.preventDefault();
        onChange(from || to ? `${from}..${to}` : null);
      }}
    >
      <div className="text-xs font-medium text-muted-foreground">{t("custom")}</div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label htmlFor="completed-from" className="text-xs font-normal">
            {t("from")}
          </Label>
          <Input id="completed-from" type="date" max={to || today} value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="completed-to" className="text-xs font-normal">
            {t("to")}
          </Label>
          <Input id="completed-to" type="date" min={from || undefined} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>
      <Button type="submit" size="sm" variant="secondary" className="h-7 w-full">
        {t("apply")}
      </Button>
    </form>
  );
}

function SortPicker({ value, onChange }: { value: TaskSort; onChange: (sort: TaskSort) => void }) {
  const t = useTranslations("tasks.all");
  return (
    <Select value={value} onValueChange={(v) => onChange(v as TaskSort)}>
      <SelectTrigger size="sm" className="ml-auto h-8 shrink-0 gap-1.5 rounded-full border-0 bg-transparent text-muted-foreground shadow-none hover:bg-muted hover:text-foreground dark:bg-transparent dark:hover:bg-muted" aria-label={t("sortLabel")}>
        <ArrowDownUp className="size-3.5 text-muted-foreground" />
        {/* Explicit text, so the label is there before the menu has mounted (no empty flash). */}
        <SelectValue>{t(`sort.${value}`)}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        {SORTS.map((s) => (
          <SelectItem key={s} value={s}>
            {t(`sort.${s}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
