"use client";

import { ArrowDown, ArrowUp, Diamond, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { projectColor } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { ColorSwatches } from "../../components/color-swatches";
import { cleanName, spanDays, type ISODate, type TimelineMilestone, type TimelinePhase } from "../../lib/timeline";

const FIELD =
  "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";

function Label({ children }: { children: React.ReactNode }) {
  return <span className="text-xs font-medium text-muted-foreground">{children}</span>;
}

/** The name field: saves on Enter or blur (and when the popover closes), never an empty name. */
function NameField({
  value,
  onSave,
  autoFocus,
  label,
}: {
  value: string;
  onSave: (name: string) => void;
  autoFocus: boolean;
  label: string;
}) {
  const [draft, setDraft] = useState(value);
  const latest = useRef({ draft, value, onSave });
  useEffect(() => {
    latest.current = { draft, value, onSave };
  });
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) {
      input.current?.focus();
      input.current?.select();
    }
  }, [autoFocus]);

  // Closing the popover (Esc, click outside) still keeps what was typed.
  useEffect(
    () => () => {
      const { draft: d, value: v, onSave: save } = latest.current;
      const clean = cleanName(d);
      if (clean && clean !== v) save(clean);
    },
    [],
  );

  function commit() {
    const clean = cleanName(draft);
    if (!clean) return setDraft(value);
    if (clean !== value) onSave(clean);
  }

  return (
    <Input
      ref={input}
      value={draft}
      maxLength={80}
      aria-label={label}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
          input.current?.blur();
        }
      }}
    />
  );
}

export function PhaseEditor({
  phase,
  phases,
  dependsOn,
  progress,
  fresh,
  onMove,
  onRename,
  onColor,
  onStart,
  onEnd,
  onAddDependency,
  onRemoveDependency,
  onAddMilestone,
  onDelete,
}: {
  phase: TimelinePhase;
  phases: TimelinePhase[];
  /** Ids of the phases this one starts after. */
  dependsOn: string[];
  progress: { done: number; total: number };
  fresh: boolean;
  /** Moves the phase one row up (-1) or down (1). */
  onMove: (dir: -1 | 1) => void;
  onRename: (name: string) => void;
  onColor: (color: string) => void;
  onStart: (day: ISODate) => void;
  onEnd: (day: ISODate) => void;
  onAddDependency: (id: string) => void;
  onRemoveDependency: (id: string) => void;
  onAddMilestone: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("projects.timeline.editor");
  const row = phases.findIndex((p) => p.id === phase.id);
  const tl = useTranslations("projects.timeline");
  const others = phases.filter((p) => p.id !== phase.id);
  const free = others.filter((p) => !dependsOn.includes(p.id));

  return (
    <div className="space-y-3 p-3">
      <div className="space-y-1.5">
        <Label>{t("name")}</Label>
        <NameField key={phase.id} value={phase.name} onSave={onRename} autoFocus={fresh} label={t("name")} />
      </div>
      <ColorSwatches value={phase.color} onChange={onColor} />
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1.5">
          <Label>{t("start")}</Label>
          <input
            type="date"
            className={FIELD}
            value={phase.startDate}
            min="2000-01-01"
            max="2100-12-31"
            onChange={(e) => e.target.value && onStart(e.target.value)}
          />
        </label>
        <label className="space-y-1.5">
          <Label>{t("end")}</Label>
          <input
            type="date"
            className={FIELD}
            value={phase.endDate}
            min="2000-01-01"
            max="2100-12-31"
            onChange={(e) => e.target.value && onEnd(e.target.value)}
          />
        </label>
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground tabular-nums">
          {t("length", { count: spanDays(phase.startDate, phase.endDate) })}
          {progress.total > 0 && <> · {t("progress", { done: progress.done, total: progress.total })}</>}
        </p>
        {others.length > 0 && (
          <div className="flex shrink-0">
            {([-1, 1] as const).map((dir) => {
              const label = tl(dir === -1 ? "moveUp" : "moveDown", { name: phase.name });
              return (
                <Button
                  key={dir}
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={row === (dir === -1 ? 0 : phases.length - 1)}
                  onClick={() => onMove(dir)}
                  aria-label={label}
                  title={label}
                >
                  {dir === -1 ? <ArrowUp /> : <ArrowDown />}
                </Button>
              );
            })}
          </div>
        )}
      </div>

      {others.length > 0 && (
        <div className="space-y-1.5">
          <Label>{t("startsAfter")}</Label>
          {dependsOn.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {dependsOn.map((id) => {
                const other = phases.find((p) => p.id === id);
                if (!other) return null;
                return (
                  <li key={id} className="inline-flex max-w-full items-center gap-1 rounded-full border py-0.5 pr-0.5 pl-2 text-xs">
                    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: projectColor(other.color) }} />
                    <span className="truncate">{other.name}</span>
                    <button
                      type="button"
                      aria-label={t("removeDependency", { name: other.name })}
                      onClick={() => onRemoveDependency(id)}
                      className="grid size-5 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      <X className="size-3" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {free.length > 0 && (
            <select
              className={cn(FIELD, "text-muted-foreground")}
              value=""
              aria-label={t("addDependency")}
              onChange={(e) => e.target.value && onAddDependency(e.target.value)}
            >
              <option value="">{t("addDependency")}</option>
              {free.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t pt-2.5">
        <Button type="button" variant="ghost" size="sm" onClick={onAddMilestone}>
          <Diamond />
          {t("addMilestone")}
        </Button>
        <Button type="button" variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={onDelete}>
          <Trash2 />
          {t("delete")}
        </Button>
      </div>
    </div>
  );
}

export function MilestoneEditor({
  milestone,
  phases,
  fresh,
  onRename,
  onDate,
  onPhase,
  onDelete,
}: {
  milestone: TimelineMilestone;
  phases: TimelinePhase[];
  fresh: boolean;
  onRename: (name: string) => void;
  onDate: (day: ISODate) => void;
  onPhase: (phaseId: string | null) => void;
  onDelete: () => void;
}) {
  const t = useTranslations("projects.timeline.editor");
  return (
    <div className="space-y-3 p-3">
      <div className="space-y-1.5">
        <Label>{t("milestoneName")}</Label>
        <NameField key={milestone.id} value={milestone.name} onSave={onRename} autoFocus={fresh} label={t("milestoneName")} />
      </div>
      <label className="block space-y-1.5">
        <Label>{t("date")}</Label>
        <input
          type="date"
          className={FIELD}
          value={milestone.date}
          min="2000-01-01"
          max="2100-12-31"
          onChange={(e) => e.target.value && onDate(e.target.value)}
        />
      </label>
      {phases.length > 0 && (
        <label className="block space-y-1.5">
          <Label>{t("belongsTo")}</Label>
          <select className={FIELD} value={milestone.phaseId ?? ""} onChange={(e) => onPhase(e.target.value || null)}>
            <option value="">{t("noPhase")}</option>
            {phases.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex justify-end border-t pt-2.5">
        <Button type="button" variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={onDelete}>
          <Trash2 />
          {t("deleteMilestone")}
        </Button>
      </div>
    </div>
  );
}
