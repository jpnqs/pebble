"use client";

import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { BuiltTask } from "./build-input";
import type { useQuickAddLabels } from "./labels";
import type { ParsedQuickAdd, TokenKind } from "./parse";
import type { Recipient } from "./recipient";
import type { QuickAddDefaults } from "./store";
import { TOKEN_BG } from "./token-styles";

type Chip = { key: string; kind: TokenKind; label: string; fromDefault?: boolean };

/** Row of chips previewing what the task will get ("Today", "14:00", "#platform", …). */
export function PreviewChips({
  parsed,
  built,
  defaults,
  labels,
  recipient,
}: {
  parsed: ParsedQuickAdd;
  built: BuiltTask;
  defaults: QuickAddDefaults;
  labels: ReturnType<typeof useQuickAddLabels>;
  /** Who `@` sends the task to; shown on their chip before it happens. */
  recipient?: Recipient;
}) {
  const t = useTranslations("quickAdd");
  const chips: Chip[] = [];

  if (parsed.placement) chips.push({ key: "place", kind: "date", label: labels.place(parsed.placement) });
  else if (defaults.placement) chips.push({ key: "place", kind: "date", label: labels.place(defaults.placement), fromDefault: true });
  if (parsed.scheduledTime) chips.push({ key: "time", kind: "time", label: parsed.scheduledTime });
  if (parsed.dueDate) chips.push({ key: "due", kind: "due", label: t("chips.due", { date: labels.dayInline(parsed.dueDate) }) });
  if (parsed.recurrence) chips.push({ key: "rec", kind: "recurrence", label: labels.recurrence(parsed.recurrence) });
  if (built.projectName) {
    chips.push({
      key: "project",
      kind: "project",
      label: built.newProject
        ? t("chips.newProject", { name: built.projectName })
        : built.phaseName
          ? t("chips.phase", { project: built.projectName, phase: built.phaseName })
          : `#${built.projectName}`,
      fromDefault: !parsed.projectName,
    });
  }
  for (const name of parsed.waitingOn ?? []) chips.push({ key: `w-${name}`, kind: "waiting", label: t("chips.waiting", { name }) });
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  for (const name of parsed.people) {
    const key = `p-${name}`;
    if (parsed.privatePeople?.some((p) => same(p, name))) chips.push({ key, kind: "privatePerson", label: t("chips.private", { name }) });
    else if (recipient?.sendTo && same(recipient.sendTo.name, name)) chips.push({ key, kind: "person", label: t("chips.sendTo", { name: recipient.sendTo.name }) });
    else if (recipient?.blocked.some((b) => same(b, name))) chips.push({ key, kind: "person", label: t("chips.notTaking", { name }) });
    else chips.push({ key, kind: "person", label: `@${name}` });
  }
  for (const name of defaults.people ?? []) {
    if (!parsed.people.some((p) => p.toLowerCase() === name.toLowerCase())) {
      chips.push({ key: `pd-${name}`, kind: "person", label: `@${name}`, fromDefault: true });
    }
  }
  if (parsed.priority) chips.push({ key: "prio", kind: "priority", label: `!${t(`chips.priority${parsed.priority as 1 | 2 | 3}`).toLowerCase()}` });
  if (parsed.estimateMin) chips.push({ key: "est", kind: "estimate", label: labels.estimate(parsed.estimateMin) });
  if (parsed.focus) chips.push({ key: "focus", kind: "focus", label: t("chips.focus") });

  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5 px-4 pb-3" aria-live="polite">
      <AnimatePresence initial={false} mode="popLayout">
        {chips.map((c) => (
          <motion.span
            key={c.key}
            layout
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.85 }}
            transition={{ duration: 0.15 }}
            title={c.fromDefault ? t("defaultChip") : undefined}
            className={cn(
              "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium text-foreground/80",
              c.fromDefault ? "border border-dashed border-border bg-transparent text-muted-foreground" : TOKEN_BG[c.kind],
            )}
          >
            {c.label}
          </motion.span>
        ))}
      </AnimatePresence>
    </div>
  );
}
