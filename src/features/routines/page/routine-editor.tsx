"use client";

import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { RoutineStep } from "@/db/schema";
import { cn } from "@/lib/utils";
import { createRoutine, updateRoutine } from "../actions";
import { weekdayName } from "../lib/weekday";

export type EditableRoutine = {
  id?: string;
  name: string;
  steps: RoutineStep[];
  weekdays: number[];
  time: string | null;
  active: boolean;
};

/** Monday first, the way most weeks are planned. */
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2));

export function RoutineEditor({ routine, onClose }: { routine: EditableRoutine | null; onClose: () => void }) {
  return (
    <Dialog open={Boolean(routine)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl sm:max-w-lg">
        {routine && <EditorForm key={routine.id ?? "new"} initial={routine} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function EditorForm({ initial, onDone }: { initial: EditableRoutine; onDone: () => void }) {
  const t = useTranslations("routines.editor");
  const [name, setName] = useState(initial.name);
  const [steps, setSteps] = useState<RoutineStep[]>(initial.steps);
  const [draft, setDraft] = useState("");
  const [weekdays, setWeekdays] = useState<number[]>(initial.weekdays);
  const [time, setTime] = useState(initial.time ?? "");
  const [active, setActive] = useState(initial.active);
  const [saving, setSaving] = useState(false);

  const addStep = () => {
    const title = draft.trim();
    if (!title) return;
    setSteps((s) => [...s, { id: newId(), title }]);
    setDraft("");
  };
  const moveStep = (i: number, dir: -1 | 1) =>
    setSteps((s) => {
      const j = i + dir;
      if (j < 0 || j >= s.length) return s;
      const next = [...s];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast(t("needsName"));
      return;
    }
    setSaving(true);
    // A step still in the input counts; a step whose title was cleared is dropped.
    const typed = draft.trim() ? [...steps, { id: newId(), title: draft }] : steps;
    const allSteps = typed.map((s) => ({ ...s, title: s.title.trim() })).filter((s) => s.title);
    const input = { name, steps: allSteps, weekdays, time: time || null, active };
    const res = await (initial.id ? updateRoutine(initial.id, input) : createRoutine(input)).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      toast.error(t("error"));
      return;
    }
    toast(t("saved"));
    onDone();
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <DialogHeader>
        <DialogTitle>{initial.id ? t("titleEdit") : t("titleNew")}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>

      <div className="space-y-2">
        <Label htmlFor="routine-name">{t("name")}</Label>
        <Input
          id="routine-name"
          autoFocus
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("namePlaceholder")}
          className="h-11 rounded-xl md:h-9"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="routine-step">{t("steps")}</Label>
        {steps.length > 0 && (
          <ol className="space-y-1">
            {steps.map((step, i) => (
              <li key={step.id} className="group flex items-center gap-1 rounded-xl bg-muted/50 py-1 pr-1 pl-3">
                <span className="w-5 text-xs text-muted-foreground tabular-nums">{i + 1}</span>
                <Input
                  value={step.title}
                  maxLength={200}
                  aria-label={t("steps")}
                  onChange={(e) => setSteps((s) => s.map((x) => (x.id === step.id ? { ...x, title: e.target.value } : x)))}
                  className="h-9 flex-1 border-transparent bg-transparent px-1 shadow-none focus-visible:bg-background dark:bg-transparent"
                />
                <Button type="button" variant="ghost" size="icon-sm" aria-label={t("moveStepUp")} disabled={i === 0} onClick={() => moveStep(i, -1)}>
                  <ArrowUp />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={t("moveStepDown")} disabled={i === steps.length - 1} onClick={() => moveStep(i, 1)}>
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("removeStep")}
                  onClick={() => setSteps((s) => s.filter((x) => x.id !== step.id))}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ol>
        )}
        <Input
          id="routine-step"
          value={draft}
          maxLength={200}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addStep();
            }
          }}
          placeholder={t("stepPlaceholder")}
          className="h-11 rounded-xl md:h-9"
        />
      </div>

      <div className="space-y-2">
        <Label>{t("weekdays")}</Label>
        <div className="flex flex-wrap gap-1.5">
          {DAY_ORDER.map((d) => {
            const on = weekdays.includes(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                onClick={() => setWeekdays((w) => (on ? w.filter((x) => x !== d) : [...w, d]))}
                className={cn(
                  "h-10 min-w-12 rounded-xl border px-3 text-sm transition-colors md:h-8",
                  on ? "border-primary/50 bg-accent text-accent-foreground" : "border-border hover:bg-muted",
                )}
              >
                {weekdayName(d, "EEE")}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">{t("weekdaysHint")}</p>
      </div>

      <div className="flex flex-wrap items-end gap-6">
        <div className="space-y-2">
          <Label htmlFor="routine-time">{t("time")}</Label>
          <Input id="routine-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-11 w-36 rounded-xl md:h-9" />
        </div>
        <label className="flex h-11 items-center gap-3 text-sm md:h-9">
          <Switch checked={active} onCheckedChange={setActive} />
          {t("active")}
        </label>
      </div>
      <p className="-mt-4 text-xs text-muted-foreground">{t("timeHint")}</p>

      <DialogFooter className="gap-2">
        <Button type="button" variant="ghost" onClick={onDone} className="h-11 md:h-9">
          {t("cancel")}
        </Button>
        <Button type="submit" disabled={saving} className="h-11 rounded-xl px-5 md:h-9">
          {t("save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
