"use client";

import { ListPlus, Loader2, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { useAiErrorToast } from "@/components/ai/use-ai-error";
import { MicButton } from "@/components/mic-button";
import { Button } from "@/components/ui/button";
import { interpretQuickAdd } from "@/features/quick-add/actions";
import type { AiDraft } from "@/features/quick-add/ai-draft";
import { AiReview } from "@/features/quick-add/ai-review";
import { useQuickAddLabels } from "@/features/quick-add/labels";
import { deleteTask } from "@/server/tasks/actions";
import { useRunner } from "../context";
import { buddy } from "@/features/buddy/store";

/**
 * Evening recap: talk (or type) through your day; Claude turns what's still open into tasks for
 * tomorrow. One request with quick add's interpreter; you review before anything is added.
 */
export function EveningRecap({ onAdded }: { onAdded: (titles: string[]) => void }) {
  const t = useTranslations("routines.steps.brainDump.recap");
  const { actions, ctx } = useRunner();
  const labels = useQuickAddLabels(ctx.today);
  const aiError = useAiErrorToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<AiDraft[] | null>(null);

  async function plan() {
    if (!text.trim()) return;
    setBusy(true);
    const res = await buddy.think(interpretQuickAdd(text, "evening")).catch(() => ({ ok: false as const, error: "failed" as const }));
    setBusy(false);
    if (!res.ok) {
      if (res.error === "empty") return void toast(t("nothing"));
      return aiError(res.error);
    }
    setDrafts(res.data);
  }

  async function add() {
    if (!drafts?.length) return;
    const list = drafts;
    setDrafts(null);
    setText("");
    setOpen(false);
    onAdded(list.map((d) => d.input.title));
    const ids = (await Promise.all(list.map((d) => actions.create(d.input, "routine:brain-dump")))).filter(
      (id): id is string => Boolean(id),
    );
    if (ids.length < list.length) toast.error(t("error"));
    if (ids.length === 0) return;
    toast(t("added", { count: ids.length }), {
      action: { label: t("undo"), onClick: () => void Promise.all(ids.map((id) => deleteTask(id))) },
    });
  }

  if (!open) {
    return (
      <div className="flex justify-center">
        <Button
          variant="outline"
          size="sm"
          className="rounded-full font-normal text-muted-foreground hover:text-foreground max-sm:h-10 max-sm:px-4 max-sm:text-sm"
          onClick={() => setOpen(true)}
        >
          <Sparkles className="text-primary" />
          {t("open")}
        </Button>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-2 rounded-2xl border border-primary/20 bg-primary/5 p-3"
    >
      <p className="flex items-center gap-1.5 px-1 text-sm font-medium">
        <Sparkles className="size-3.5 text-primary" />
        {t("title")}
      </p>
      {drafts ? (
        <AiReview drafts={drafts} labels={labels} onRemove={(i) => setDrafts((d) => d && d.filter((_, j) => j !== i))} />
      ) : (
        <div className="relative">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void plan();
              }
              // Keep Enter for new lines (and away from the runner's "Next").
              if (e.key === "Enter") e.stopPropagation();
              // Esc leaves the field first instead of pausing the routine over what's typed.
              if (e.key === "Escape" && text.trim()) {
                e.stopPropagation();
                e.currentTarget.blur();
              }
            }}
            autoFocus
            rows={4}
            maxLength={4000}
            disabled={busy}
            placeholder={t("placeholder")}
            aria-label={t("title")}
            className="w-full resize-none rounded-xl border bg-background px-3 py-2 pr-12 text-sm leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          <MicButton
            onFinal={(phrase) => setText((v) => (v.trim() ? `${v.trimEnd()} ${phrase}` : phrase))}
            continuous
            size="touch"
            className="absolute right-1.5 bottom-2.5"
          />
        </div>
      )}
      <div className="flex items-center justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setDrafts(null);
            if (!drafts) setOpen(false);
          }}
          disabled={busy}
        >
          {drafts ? t("back") : t("cancel")}
        </Button>
        {drafts ? (
          <Button size="sm" onClick={add} disabled={drafts.length === 0}>
            <ListPlus />
            {t("add", { count: drafts.length })}
          </Button>
        ) : (
          <Button size="sm" onClick={plan} disabled={busy || !text.trim()}>
            {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {busy ? t("thinking") : t("plan")}
          </Button>
        )}
      </div>
    </motion.div>
  );
}
