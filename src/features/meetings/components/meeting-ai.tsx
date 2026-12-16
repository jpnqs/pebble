"use client";

import { ListPlus, Loader2, RefreshCw, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useDayLabel, type TaskListCtx } from "@/features/tasks";
import { useTaskErrorMessage } from "@/features/tasks/use-task-error";
import type { AiErrorCode } from "@/lib/ai/models";
import { cn } from "@/lib/utils";
import { createTask, deleteTask } from "@/server/tasks/actions";
import { setMeetingSummary, suggestActionItems, summarizeMeeting } from "../actions";
import { notesFingerprint, type ActionItemSuggestion } from "../lib/ai";
import { setMeetingAiActions } from "../lib/ai-store";
import { MARKDOWN } from "./notes-editor";
import { buddy } from "@/features/buddy/store";
import { listConnectedPeople, sendTask } from "@/features/connections/actions";
import type { ConnectedPerson } from "@/server/connections/queries";

type Busy = "summary" | "actions" | null;

/**
 * "Summarize" and "Find action items" for a meeting, using the user's own Anthropic key.
 * The summary is saved on the meeting; action items are suggestions the user picks from.
 */
export function MeetingAi({
  meetingId,
  projectId,
  initialSummary,
  initialNotesHash,
  notes,
  getNotes,
  ctx,
}: {
  meetingId: string;
  projectId: string | null;
  initialSummary: string | null;
  /** Fingerprint of the notes the saved summary was made from (null for older summaries). */
  initialNotesHash: string | null;
  /** The notes, updated after a pause in typing (for the "out of date" hint). */
  notes: string;
  /** The editor's current notes (may not be saved yet). */
  getNotes: () => string;
  ctx: TaskListCtx;
}) {
  const t = useTranslations("meetings.ai");
  const tAi = useTranslations("ai");
  const taskError = useTaskErrorMessage();
  const router = useRouter();
  const dayLabel = useDayLabel(ctx.today);
  const [summary, setSummary] = useState(initialSummary);
  const [summaryHash, setSummaryHash] = useState(initialNotesHash);
  const [busy, setBusy] = useState<Busy>(null);
  const [suggestions, setSuggestions] = useState<ActionItemSuggestion[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  /** Items to also send to the owner's Pebble (connected people only; off until ticked). */
  const [sendTo, setSendTo] = useState<Set<number>>(new Set());
  const [connected, setConnected] = useState<ConnectedPerson[]>([]);
  const [adding, setAdding] = useState(false);

  /** The connection an item's owner matches by name, if they take tasks. */
  const connectionFor = (owner: string | null) =>
    owner ? connected.find((p) => p.delivery !== null && p.name.trim().toLowerCase() === owner.trim().toLowerCase()) : undefined;

  function showError(error: AiErrorCode) {
    const fixInSettings = error === "no_key" || error === "invalid_key" || error === "model_unavailable";
    toast.error(
      tAi(`errors.${error}`),
      fixInSettings ? { action: { label: tAi("openSettings"), onClick: () => router.push("/settings#ai") } } : undefined,
    );
  }

  function hasNotes() {
    if (getNotes().trim()) return true;
    toast(t("needNotes"));
    return false;
  }

  async function summarize() {
    if (busy || !hasNotes()) return;
    setBusy("summary");
    const res = await buddy.think(summarizeMeeting(meetingId, getNotes(), { decisions: t("decisions"), open: t("openQuestions") })).catch(
      () => ({ ok: false as const, error: "failed" as const }),
    );
    setBusy(null);
    if (!res.ok) return showError(res.error);
    setSummary(res.data.summary);
    setSummaryHash(res.data.notesHash);
  }

  async function findActionItems() {
    if (busy || !hasNotes()) return;
    setBusy("actions");
    const res = await buddy.think(suggestActionItems(meetingId, getNotes())).catch(() => ({ ok: false as const, error: "failed" as const }));
    setBusy(null);
    if (!res.ok) return showError(res.error);
    if (res.data.length === 0) {
      setSuggestions(null);
      toast(t("noneFound"));
      return;
    }
    setSuggestions(res.data);
    setPicked(new Set(res.data.map((_, i) => i)));
    setSendTo(new Set());
    if (res.data.some((item) => item.owner)) void listConnectedPeople().then(setConnected, () => setConnected([]));
  }

  function removeSummary() {
    const previous = summary;
    const previousHash = summaryHash;
    setSummary(null);
    void setMeetingSummary(meetingId, null).then((res) => {
      if (!res.ok) {
        setSummary(previous);
        return void toast.error(t("error"));
      }
      toast(t("summaryRemoved"), {
        action: {
          label: t("undo"),
          onClick: () => {
            setSummary(previous);
            setSummaryHash(previousHash);
            void setMeetingSummary(meetingId, previous, previousHash);
          },
        },
      });
    });
  }

  async function addPicked() {
    if (!suggestions || adding) return;
    const chosen = suggestions.map((item, i) => ({ item, i })).filter(({ i }) => picked.has(i));
    if (chosen.length === 0) return;
    setAdding(true);
    const ids: string[] = [];
    let sent = 0;
    for (const { item, i } of chosen) {
      const res = await createTask({
        title: item.title,
        ...(item.notes && { notes: item.notes }),
        placement: { kind: "inbox" },
        meetingId,
        projectId,
        // Someone else's item: you're waiting on them, nudged on their deadline.
        ...(item.owner
          ? { people: [{ name: item.owner, role: "waiting_on" as const, followUpDate: item.dueDate }] }
          : item.dueDate && { dueDate: item.dueDate }),
      });
      if (!res.ok) {
        toast.error(t("error"), { description: taskError(res) });
        break;
      }
      ids.push(res.data.id);
      // An AI suggestion the user ticked: sent to the owner's Pebble, logged as such on both sides.
      const connection = sendTo.has(i) ? connectionFor(item.owner) : undefined;
      if (connection) {
        const out = await sendTask({ taskId: res.data.id, connectionId: connection.connectionId, source: "ai", includeNotes: true }).catch(() => ({ ok: false as const }));
        if (out.ok) sent++;
      }
    }
    setAdding(false);
    if (ids.length === 0) return;
    setSuggestions(null);
    if (sent > 0) toast.success(t("sent", { count: sent }));
    toast(t("added", { count: ids.length }), {
      action: {
        label: t("undo"),
        onClick: () => void Promise.all(ids.map((id) => deleteTask(id))),
      },
    });
  }

  // Offer both actions in the palette while this meeting is open.
  const actionsRef = useRef({ summarize, findActionItems });
  useEffect(() => {
    actionsRef.current = { summarize, findActionItems };
  });
  useEffect(() => {
    setMeetingAiActions({
      summarize: () => void actionsRef.current.summarize(),
      findActionItems: () => void actionsRef.current.findActionItems(),
    });
    return () => setMeetingAiActions(null);
  }, []);

  const pickedCount = picked.size;
  // Saved summaries are reused as they are; this tells you when a refresh would be worth its tokens.
  const stale = Boolean(summary && summaryHash && busy !== "summary" && notesFingerprint(notes) !== summaryHash);

  return (
    <section className="mt-6 space-y-3" aria-label={t("label")}>
      <AnimatePresence initial={false}>
        {summary && (
          <motion.div
            key="summary"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3 md:px-5"
          >
            <div className="mb-1 flex items-center gap-2">
              <Sparkles className="size-3.5 text-primary" />
              <h2 className="text-sm font-medium">{t("summaryTitle")}</h2>
              <AnimatePresence>
                {stale && (
                  <motion.span
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="truncate text-xs text-muted-foreground"
                  >
                    {t("stale")}
                  </motion.span>
                )}
              </AnimatePresence>
              <div className="ml-auto flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn("h-7 transition-colors", stale ? "text-primary" : "text-muted-foreground")}
                  onClick={summarize}
                  disabled={busy !== null}
                  aria-label={t("refresh")}
                >
                  {busy === "summary" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                  <span className="hidden sm:inline">{busy === "summary" ? t("summarizing") : t("refresh")}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-muted-foreground"
                  onClick={removeSummary}
                  disabled={busy !== null}
                  aria-label={t("remove")}
                >
                  <X />
                </Button>
              </div>
            </div>
            <div className={cn(MARKDOWN, "text-sm leading-6", busy === "summary" && "opacity-50")}>
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{summary}</ReactMarkdown>
            </div>
          </motion.div>
        )}

      </AnimatePresence>

      <div className="flex flex-wrap items-center gap-2">
        {!summary && (
          <AiButton busy={busy === "summary"} disabled={busy !== null} onClick={summarize}>
            {busy === "summary" ? t("summarizing") : t("summarize")}
          </AiButton>
        )}
        <AiButton busy={busy === "actions"} disabled={busy !== null} onClick={findActionItems}>
          {busy === "actions" ? t("finding") : t("findActionItems")}
        </AiButton>
      </div>

      <AnimatePresence initial={false}>
        {suggestions && (
          <motion.div
            key="suggestions"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden rounded-2xl border bg-card px-2 py-2"
          >
            <p className="flex items-center gap-1.5 px-2 pt-1 pb-2 text-sm font-medium">
              <Sparkles className="size-3.5 text-primary" />
              {t("found", { count: suggestions.length })}
            </p>
            <ul className="space-y-0.5">
              {suggestions.map((item, i) => {
                const id = `ai-item-${i}`;
                return (
                  <li key={id}>
                    <label
                      htmlFor={id}
                      className="flex cursor-pointer items-start gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-muted/50"
                    >
                      <Checkbox
                        id={id}
                        className="mt-0.5"
                        checked={picked.has(i)}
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
                        <span className={cn("block text-sm", !picked.has(i) && "text-muted-foreground line-through")}>
                          {item.title}
                        </span>
                        <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                          {item.owner ? (
                            <span className="text-chart-2">{t("waitingOn", { name: item.owner })}</span>
                          ) : (
                            <span>{t("mine")}</span>
                          )}
                          {item.dueDate && (
                            <span>
                              {item.owner
                                ? t("nudge", { day: dayLabel(item.dueDate) })
                                : t("due", { day: dayLabel(item.dueDate) })}
                            </span>
                          )}
                          {item.notes && <span className="truncate">{item.notes}</span>}
                        </span>
                      </span>
                    </label>
                    {(() => {
                      const connection = connectionFor(item.owner);
                      if (!connection || !picked.has(i)) return null;
                      const sendId = `ai-send-${i}`;
                      return (
                        <label
                          htmlFor={sendId}
                          title={t("sendToHint", { name: connection.name })}
                          className="ml-9 flex w-fit cursor-pointer items-center gap-2 rounded-lg px-2 pb-2 text-xs text-muted-foreground"
                        >
                          <Checkbox
                            id={sendId}
                            checked={sendTo.has(i)}
                            onCheckedChange={(checked) =>
                              setSendTo((prev) => {
                                const next = new Set(prev);
                                if (checked) next.add(i);
                                else next.delete(i);
                                return next;
                              })
                            }
                          />
                          {t("sendTo", { name: connection.name })}
                        </label>
                      );
                    })()}
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-end gap-2 px-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setSuggestions(null)} disabled={adding}>
                {t("dismiss")}
              </Button>
              <Button size="sm" onClick={addPicked} disabled={adding || pickedCount === 0}>
                {adding ? <Loader2 className="animate-spin" /> : <ListPlus />}
                {t("add", { count: pickedCount })}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function AiButton({
  busy,
  disabled,
  onClick,
  children,
}: {
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      className="rounded-full font-normal text-muted-foreground hover:text-foreground max-sm:h-10 max-sm:px-4 max-sm:text-sm"
      disabled={disabled}
      onClick={onClick}
    >
      {busy ? <Loader2 className="animate-spin" /> : <Sparkles className="text-primary" />}
      {children}
    </Button>
  );
}

