"use client";

import { Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { AiDraft } from "./ai-draft";
import type { useQuickAddLabels } from "./labels";
import type { QuickAddDefaults } from "./store";
import type { TokenKind } from "./parse";
import { TOKEN_BG } from "./token-styles";

/** Fills what Claude left open from the current view's defaults (placement, project, people). */
export function withViewDefaults(draft: AiDraft, defaults: QuickAddDefaults): AiDraft {
  const input = { ...draft.input };
  let { projectName } = draft;
  if (input.placement.kind === "inbox" && defaults.placement) input.placement = defaults.placement;
  if (!input.projectId && !input.projectName && defaults.projectId) {
    input.projectId = defaults.projectId;
    projectName = defaults.projectName;
  }
  const people = [...(input.people ?? [])];
  for (const name of defaults.people ?? []) {
    if (!people.some((p) => p.name?.toLowerCase() === name.toLowerCase())) people.push({ name, role: "related" });
  }
  if (people.length) input.people = people;
  return { ...draft, input, projectName };
}

export type Chip = { key: string; kind: TokenKind; label: string };

/** The chips shown for a suggested task (also used by inbox triage). */
export function draftChips(draft: AiDraft, labels: ReturnType<typeof useQuickAddLabels>, t: ReturnType<typeof useTranslations<"quickAdd">>) {
  const { input } = draft;
  const chips: Chip[] = [{ key: "place", kind: "date", label: labels.place(input.placement) }];
  if (input.scheduledTime) chips.push({ key: "time", kind: "time", label: input.scheduledTime });
  if (input.dueDate) chips.push({ key: "due", kind: "due", label: t("chips.due", { date: labels.dayInline(input.dueDate) }) });
  if (draft.projectName) {
    chips.push({
      key: "project",
      kind: "project",
      label: draft.newProject ? t("chips.newProject", { name: draft.projectName }) : `#${draft.projectName}`,
    });
  }
  for (const p of input.people ?? []) {
    if (!p.name) continue;
    chips.push(
      p.role === "waiting_on"
        ? {
            key: `w-${p.name}`,
            kind: "waiting",
            label: p.followUpDate
              ? t("ai.waitingUntil", { name: p.name, date: labels.dayInline(p.followUpDate) })
              : t("chips.waiting", { name: p.name }),
          }
        : { key: `p-${p.name}`, kind: "person", label: `@${p.name}` },
    );
  }
  if (input.priority) {
    chips.push({ key: "prio", kind: "priority", label: `!${t(`chips.priority${input.priority as 1 | 2 | 3}`).toLowerCase()}` });
  }
  if (input.estimateMin) chips.push({ key: "est", kind: "estimate", label: labels.estimate(input.estimateMin) });
  return chips;
}

/** Claude's suggested tasks, shown before anything is created. */
export function AiReview({
  drafts,
  labels,
  onRemove,
}: {
  drafts: AiDraft[];
  labels: ReturnType<typeof useQuickAddLabels>;
  onRemove: (index: number) => void;
}) {
  const t = useTranslations("quickAdd");
  return (
    <div className="px-2 pb-2" aria-live="polite">
      <p className="flex items-center gap-1.5 px-2 pb-1.5 text-xs text-muted-foreground">
        <Sparkles className="size-3 text-primary" />
        {t("ai.suggests", { count: drafts.length })}
      </p>
      <ul className="space-y-1">
        <AnimatePresence initial={false}>
          {drafts.map((draft, i) => (
            <motion.li
              key={`${i}-${draft.input.title}`}
              layout
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0, transition: { delay: i * 0.04 } }}
              exit={{ opacity: 0, height: 0 }}
              className="group relative rounded-xl border bg-card px-3 py-2"
            >
              <p className="pr-7 text-sm font-medium max-sm:pr-10">{draft.input.title}</p>
              {draft.input.notes && (
                <p className="mt-0.5 line-clamp-2 pr-7 text-xs whitespace-pre-line text-muted-foreground">{draft.input.notes}</p>
              )}
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {draftChips(draft, labels, t).map((c) => (
                  <span
                    key={c.key}
                    className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium text-foreground/80", TOKEN_BG[c.kind])}
                  >
                    {c.label}
                  </span>
                ))}
              </div>
              {drafts.length > 1 && (
                <button
                  type="button"
                  onClick={() => onRemove(i)}
                  aria-label={t("ai.remove", { title: draft.input.title })}
                  className="absolute top-2 right-2 rounded-md p-1 text-muted-foreground opacity-60 hover:bg-muted hover:text-foreground hover:opacity-100 focus-visible:opacity-100 max-sm:top-1 max-sm:right-1 max-sm:p-2.5 max-sm:opacity-80"
                >
                  <X className="size-3.5 max-sm:size-4" />
                </button>
              )}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

/** Shimmering placeholder while Claude reads the note. */
export function AiThinking() {
  const t = useTranslations("quickAdd");
  return (
    <div className="px-4 pb-3" role="status">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Sparkles className="size-3 animate-pulse text-primary" />
        {t("ai.thinking")}
      </p>
      <div className="mt-2 space-y-1.5">
        <div className="h-3 w-3/5 animate-pulse rounded-full bg-muted" />
        <div className="h-3 w-2/5 animate-pulse rounded-full bg-muted [animation-delay:150ms]" />
      </div>
    </div>
  );
}
