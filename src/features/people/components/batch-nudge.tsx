"use client";

import { BellRing, Copy, Loader2, MessagesSquare, RefreshCw, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAiAvailable } from "@/components/ai/use-ai-available";
import { useAiErrorToast } from "@/components/ai/use-ai-error";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { buddy } from "@/features/buddy/store";
import type { TaskView } from "@/features/tasks";
import type { ISODate } from "@/lib/dates";
import { draftBatchNudge } from "../actions";
import { BATCH_NUDGE_MAX, type BatchCandidate } from "../lib/batch-nudge";
import { daysWaiting } from "../lib/waiting";
import { useBatchNudgeRequest } from "../store";

/** Palette requests already handled (survives remounts, so going back doesn't reopen it). */
let consumedRequest = 0;

/**
 * "Nudge together": for someone with several follow-ups due, pick the items, let Pebble draft one
 * message about all of them (one request, on click), copy it, and mark them all followed up.
 */
export function BatchNudge({
  candidates,
  since,
  today,
  onFollowedUp,
}: {
  candidates: BatchCandidate<TaskView>[];
  since: Record<string, ISODate>;
  today: ISODate;
  /** Marks the picked items followed up for this person (one undo for all). */
  onFollowedUp: (tasks: TaskView[], personId: string) => void;
}) {
  const t = useTranslations("people.batchNudge");
  const [open, setOpen] = useState(false);

  // "Nudge together" from the palette opens the dialog once the board shows.
  const request = useBatchNudgeRequest();
  const [seenRequest, setSeenRequest] = useState(consumedRequest);
  if (request !== seenRequest) {
    setSeenRequest(request);
    if (request > consumedRequest && candidates.length > 0) setOpen(true);
  }
  useEffect(() => {
    consumedRequest = Math.max(consumedRequest, request);
  }, [request]);

  if (candidates.length === 0) return null;

  return (
    <>
      <Button variant="ghost" size="sm" className="font-normal text-muted-foreground" onClick={() => setOpen(true)}>
        <MessagesSquare />
        {t("open")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          {open && (
            <BatchNudgeForm
              candidates={candidates}
              since={since}
              today={today}
              onFollowedUp={(tasks, personId) => {
                setOpen(false);
                onFollowedUp(tasks, personId);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function BatchNudgeForm({
  candidates,
  since,
  today,
  onFollowedUp,
}: {
  candidates: BatchCandidate<TaskView>[];
  since: Record<string, ISODate>;
  today: ISODate;
  onFollowedUp: (tasks: TaskView[], personId: string) => void;
}) {
  const t = useTranslations("people.batchNudge");
  const ai = useAiAvailable();
  const aiError = useAiErrorToast();
  const [personId, setPersonId] = useState(candidates[0]!.person.id);
  const current = candidates.find((c) => c.person.id === personId) ?? candidates[0]!;
  const [picked, setPicked] = useState<Set<string>>(() => initialPick(current));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen = current.tasks.filter((task) => picked.has(task.id));

  function switchPerson(id: string) {
    const next = candidates.find((c) => c.person.id === id);
    if (!next) return;
    setPersonId(id);
    setPicked(initialPick(next));
    setText("");
  }

  function toggle(id: string, on: boolean) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (on && next.size < BATCH_NUDGE_MAX) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function draft() {
    const days = chosen.map((task) => (since[task.id] ? daysWaiting(since[task.id]!, today) : null));
    const known = days.filter((d): d is number => d !== null);
    setBusy(true);
    const res = await buddy
      .think(draftBatchNudge(current.person.id, chosen.map((task) => task.id), known.length ? Math.max(...known) : null))
      .catch(() => ({ ok: false as const, error: "failed" as const }));
    setBusy(false);
    if (!res.ok) return aiError(res.error);
    setText(res.data);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  }

  return (
    <div className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{t("title", { name: current.person.name })}</DialogTitle>
        <DialogDescription>{ai ? t("description") : t("descriptionNoAi")}</DialogDescription>
      </DialogHeader>

      {candidates.length > 1 && (
        <ToggleGroup
          type="single"
          size="sm"
          value={personId}
          onValueChange={(v) => v && switchPerson(v)}
          className="flex-wrap justify-start"
          aria-label={t("person")}
        >
          {candidates.map((c) => (
            <ToggleGroupItem key={c.person.id} value={c.person.id} className="rounded-lg px-2.5 text-xs">
              {c.person.name} <span className="tabular-nums opacity-70">{c.tasks.length}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}

      <ul className="max-h-56 space-y-1 overflow-y-auto" aria-label={t("items")}>
        {current.tasks.map((task) => {
          const id = `batch-nudge-${task.id}`;
          return (
            <li key={task.id} className="flex items-center gap-2.5 rounded-lg px-1 py-1">
              <Checkbox
                id={id}
                checked={picked.has(task.id)}
                disabled={!picked.has(task.id) && picked.size >= BATCH_NUDGE_MAX}
                onCheckedChange={(v) => toggle(task.id, v === true)}
              />
              <label htmlFor={id} className="min-w-0 flex-1 truncate text-sm">
                {task.title}
              </label>
            </li>
          );
        })}
      </ul>

      {ai &&
        (text || busy ? (
          busy && !text ? (
            <div className="space-y-1.5 py-1" role="status" aria-label={t("writing")}>
              <div className="h-3 w-11/12 animate-pulse rounded-full bg-muted" />
              <div className="h-3 w-4/5 animate-pulse rounded-full bg-muted [animation-delay:150ms]" />
              <div className="h-3 w-3/5 animate-pulse rounded-full bg-muted [animation-delay:300ms]" />
            </div>
          ) : (
            <div className="space-y-2">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={7}
                aria-label={t("message", { name: current.person.name })}
                className="w-full resize-none rounded-lg border bg-background px-3 py-2 text-sm leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              />
              <div className="flex items-center justify-between gap-2">
                <Button variant="ghost" size="sm" className="font-normal text-muted-foreground" onClick={draft} disabled={busy || chosen.length === 0}>
                  {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                  {t("again")}
                </Button>
                <Button size="sm" variant="secondary" onClick={copy} disabled={busy || !text.trim()}>
                  <Copy />
                  {t("copy")}
                </Button>
              </div>
            </div>
          )
        ) : (
          <Button variant="secondary" onClick={draft} disabled={chosen.length === 0} className="justify-self-start">
            <Sparkles />
            {t("draft", { count: chosen.length })}
          </Button>
        ))}

      <DialogFooter>
        <Button onClick={() => onFollowedUp(chosen, current.person.id)} disabled={chosen.length === 0}>
          <BellRing />
          {t("followedUp", { count: chosen.length })}
        </Button>
      </DialogFooter>
    </div>
  );
}

function initialPick(candidate: BatchCandidate<TaskView>) {
  return new Set(candidate.tasks.slice(0, BATCH_NUDGE_MAX).map((task) => task.id));
}
