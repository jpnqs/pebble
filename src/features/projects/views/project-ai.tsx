"use client";

import { Loader2, ListPlus, RefreshCw, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { useAiAvailable } from "@/components/ai/use-ai-available";
import { useAiErrorToast } from "@/components/ai/use-ai-error";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { notesFingerprint } from "@/lib/ai/fingerprint";
import { cn } from "@/lib/utils";
import { createDecision, deleteDecision, setProjectSummary, summarizeProject } from "../actions";
import { Markdown } from "../components/markdown";
import type { DecisionSuggestion } from "../lib/ai";
import { buddy } from "@/features/buddy/store";

/**
 * "Summarize" for project notes: one request gives a saved summary plus decisions you can log.
 * The saved summary is reused until the notes change (then the card says so).
 */
export function ProjectAi({
  projectId,
  notes,
  initialSummary,
  initialNotesHash,
  today,
}: {
  projectId: string;
  /** The editor's current text (may not be saved yet). */
  notes: string;
  initialSummary: string | null;
  initialNotesHash: string | null;
  today: string;
}) {
  const t = useTranslations("projects.ai");
  const ai = useAiAvailable();
  const aiError = useAiErrorToast();
  const [summary, setSummary] = useState(initialSummary);
  const [hash, setHash] = useState(initialNotesHash);
  const [busy, setBusy] = useState(false);
  const [ideas, setIdeas] = useState<DecisionSuggestion[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [adding, setAdding] = useState(false);

  if (!ai) return null;

  async function summarize() {
    if (!notes.trim()) return void toast(t("needNotes"));
    setBusy(true);
    const res = await buddy.think(summarizeProject(projectId, notes)).catch(() => ({ ok: false as const, error: "failed" as const }));
    setBusy(false);
    if (!res.ok) return aiError(res.error);
    setSummary(res.data.summary);
    setHash(res.data.notesHash);
    setIdeas(res.data.decisions.length ? res.data.decisions : null);
    setPicked(new Set(res.data.decisions.map((_, i) => i)));
  }

  function remove() {
    const previous = { summary, hash };
    setSummary(null);
    void setProjectSummary(projectId, null).then((res) => {
      if (!res.ok) {
        setSummary(previous.summary);
        return void toast.error(t("error"));
      }
      toast(t("removed"), {
        action: {
          label: t("undo"),
          onClick: () => {
            setSummary(previous.summary);
            setHash(previous.hash);
            void setProjectSummary(projectId, previous.summary, previous.hash);
          },
        },
      });
    });
  }

  async function addDecisions() {
    if (!ideas) return;
    const chosen = ideas.filter((_, i) => picked.has(i));
    setAdding(true);
    const ids: string[] = [];
    for (const d of chosen) {
      const res = await createDecision(projectId, {
        title: d.title,
        context: d.context,
        decision: d.decision,
        status: d.status,
        decidedAt: d.status === "accepted" ? today : null,
      });
      if (!res.ok) {
        toast.error(t("error"));
        break;
      }
      ids.push(res.data.id);
    }
    setAdding(false);
    if (ids.length === 0) return;
    setIdeas(null);
    toast(t("added", { count: ids.length }), {
      action: { label: t("undo"), onClick: () => void Promise.all(ids.map((id) => deleteDecision(id))) },
    });
  }

  const stale = Boolean(summary && hash && !busy && notesFingerprint(notes) !== hash);

  return (
    <section className="space-y-3" aria-label={t("label")}>
      <AnimatePresence initial={false}>
        {summary && (
          <motion.div
            key="summary"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3"
          >
            <div className="mb-1 flex items-center gap-2">
              <Sparkles className="size-3.5 text-primary" />
              <h2 className="text-sm font-medium">{t("summaryTitle")}</h2>
              {stale && <span className="truncate text-xs text-muted-foreground">{t("stale")}</span>}
              <div className="ml-auto flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn("h-7", stale ? "text-primary" : "text-muted-foreground")}
                  onClick={summarize}
                  disabled={busy}
                  aria-label={t("refresh")}
                >
                  {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                  <span className="hidden sm:inline">{busy ? t("summarizing") : t("refresh")}</span>
                </Button>
                <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={remove} disabled={busy} aria-label={t("remove")}>
                  <X />
                </Button>
              </div>
            </div>
            <div className={cn("text-sm leading-6", busy && "opacity-50")}>
              <Markdown>{summary}</Markdown>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!summary && (
        <Button
          variant="outline"
          size="sm"
          className="rounded-full font-normal text-muted-foreground hover:text-foreground max-sm:h-10 max-sm:px-4 max-sm:text-sm"
          disabled={busy}
          onClick={summarize}
        >
          {busy ? <Loader2 className="animate-spin" /> : <Sparkles className="text-primary" />}
          {busy ? t("summarizing") : t("summarize")}
        </Button>
      )}

      <AnimatePresence initial={false}>
        {ideas && (
          <motion.div
            key="ideas"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden rounded-2xl border bg-card px-2 py-2"
          >
            <p className="flex items-center gap-1.5 px-2 pt-1 pb-2 text-sm font-medium">
              <Sparkles className="size-3.5 text-primary" />
              {t("found", { count: ideas.length })}
            </p>
            <ul className="space-y-0.5">
              {ideas.map((d, i) => {
                const id = `decision-idea-${i}`;
                const on = picked.has(i);
                return (
                  <li key={id}>
                    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 rounded-xl px-2 py-2 hover:bg-muted/50">
                      <Checkbox
                        id={id}
                        className="mt-0.5"
                        checked={on}
                        onCheckedChange={(checked) =>
                          setPicked((prev) => {
                            const next = new Set(prev);
                            if (checked) next.add(i);
                            else next.delete(i);
                            return next;
                          })
                        }
                      />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-sm", !on && "text-muted-foreground line-through")}>{d.title}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          <span className={cn(d.status === "accepted" && "text-primary")}>{t(`status.${d.status}`)}</span>
                          {d.decision && ` · ${d.decision}`}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-end gap-2 px-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setIdeas(null)} disabled={adding}>
                {t("dismiss")}
              </Button>
              <Button size="sm" onClick={addDecisions} disabled={adding || picked.size === 0}>
                {adding ? <Loader2 className="animate-spin" /> : <ListPlus />}
                {t("add", { count: picked.size })}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
