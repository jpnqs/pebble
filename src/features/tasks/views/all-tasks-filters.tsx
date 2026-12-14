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
  activeFilterKeys,
  clearAllFilters,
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
  "tag",
  "repeat",
  "completed",
] as const satisfies readonly FilterKey[];
type BarKey = (typeof BAR_KEYS)[number];

/** Option lists and single/multi choice of every bar filter. */
function useFilterOptions(options: TaskFilterOptions) {
  const t = useTranslations("tasks.all");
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
    tag: options.tags.map((tag) => ({ value: tag.id, label: tag.name })),
    repeat: enumOptions("repeat", REPEAT_OPTIONS),
    completed: enumOptions("completed", COMPLETED_PRESETS),
  } satisfies Record<BarKey, Option[]>;
}

const SINGLE: ReadonlySet<BarKey> = new Set(["focus", "repeat", "completed"]);
const SEARCHABLE: ReadonlySet<BarKey> = new Set(["project", "person", "tag"]);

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
  const lists = useFilterOptions(options);

  return (
    <div className="flex flex-wrap items-center gap-1.5 focus-mode:hidden" role="toolbar" aria-label={t("title")}>
      {BAR_KEYS.map((key) => (
        <FilterButton
          key={key}
          label={t(`filters.${key}`)}
          count={selectedValues(filters, key).length + (key === "person" && filters.role ? 1 : 0)}
          options={lists[key]}
          selected={selectedValues(filters, key)}
          searchable={SEARCHABLE.has(key)}
          searchPlaceholder={key === "project" ? t("project.search") : key === "person" ? t("person.search") : undefined}
          emptyText={key === "tag" ? t("tag.empty") : t("noMatches")}
          onPick={(value) => onChange(pick(filters, key, value))}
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

function FilterButton({
  label,
  count,
  options,
  selected,
  searchable,
  searchPlaceholder,
  emptyText,
  onPick,
  footer,
}: {
  label: string;
  count: number;
  options: Option[];
  selected: string[];
  searchable: boolean;
  searchPlaceholder?: string;
  emptyText: string;
  onPick: (value: string) => void;
  footer?: React.ReactNode;
}) {
  const active = count > 0;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant={active ? "secondary" : "outline"}
          size="sm"
          className={cn("h-8 gap-1 rounded-lg px-2.5 font-normal", active && "text-foreground")}
          aria-label={active ? `${label} (${count})` : label}
        >
          {label}
          {active && (
            <span className="grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground">
              {count}
            </span>
          )}
          <ChevronDown className="size-3.5 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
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
                    <CommandItem key={o.value} value={`${o.label} ${o.value}`} onSelect={() => onPick(o.value)} data-checked={on}>
                      {o.color !== undefined && (
                        <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: projectColor(o.color) }} />
                      )}
                      <span className="truncate">{o.label}</span>
                      {o.hint && <span className="text-xs text-muted-foreground">{o.hint}</span>}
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
      <SelectTrigger size="sm" className="ml-auto h-8 shrink-0 gap-1.5 rounded-lg" aria-label={t("sortLabel")}>
        <ArrowDownUp className="size-3.5 text-muted-foreground" />
        <SelectValue />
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

/** One removable chip per active filter, plus "Clear all". */
export function AllTasksChips({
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
  const lists = useFilterOptions(options);
  const dayLabel = useDayLabel(today);
  const keys = activeFilterKeys(filters);
  if (keys.length === 0) return null;

  function valuesLabel(key: BarKey) {
    const names = selectedValues(filters, key).map(
      (v) => lists[key].find((o) => o.value === v)?.label ?? "…",
    );
    return names.length > 2 ? t("chip.more", { first: names.slice(0, 2).join(", "), count: names.length - 2 }) : names.join(", ");
  }

  function completedLabel(value: string) {
    if (isCompletedPreset(value)) return t(`completed.${value}`);
    const [from, to] = value.split("..");
    if (from && to) return t("completed.range", { from: dayLabel(from), to: dayLabel(to) });
    return from ? t("completed.since", { from: dayLabel(from) }) : t("completed.until", { to: dayLabel(to!) });
  }

  function label(key: FilterKey) {
    if (key === "q") return t("chip.q", { value: filters.q });
    if (key === "role") return t("chip.values", { label: t("filters.role"), values: t(`role.${filters.role!}`) });
    if (key === "completed") return t("chip.values", { label: t("filters.completed"), values: completedLabel(filters.completed!) });
    return t("chip.values", { label: t(`filters.${key}`), values: valuesLabel(key) });
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 focus-mode:hidden">
      {keys.map((key) => {
        const text = label(key);
        return (
          <span
            key={key}
            className="inline-flex h-7 max-w-full items-center gap-1 rounded-full bg-accent pr-1 pl-2.5 text-xs text-accent-foreground"
          >
            <span className="truncate">{text}</span>
            <button
              type="button"
              aria-label={t("removeFilter", { label: text })}
              onClick={() => onChange(clearFilter(filters, key))}
              className="grid size-5 place-items-center rounded-full hover:bg-background/70"
            >
              <X className="size-3" />
            </button>
          </span>
        );
      })}
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs text-muted-foreground"
        onClick={() => onChange(clearAllFilters(filters))}
      >
        {t("clearAll")}
      </Button>
    </div>
  );
}
