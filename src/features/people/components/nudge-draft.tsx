"use client";

import { Copy, Loader2, MessageSquareText, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { useAiAvailable } from "@/components/ai/use-ai-available";
import { useAiErrorToast } from "@/components/ai/use-ai-error";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { draftNudge } from "@/features/tasks/ai-actions";
import { buddy } from "@/features/buddy/store";

// Drafts stay for the session, so reopening the popover costs nothing.
const drafts = new Map<string, string>();

/** "Draft a nudge": Claude writes a short follow-up you can edit and copy. Sends nothing. */
export function NudgeDraft({
  taskId,
  personId,
  personName,
  daysWaiting,
}: {
  taskId: string;
  personId: string;
  personName: string;
  daysWaiting: number | null;
}) {
  const t = useTranslations("people.nudge");
  const ai = useAiAvailable();
  const aiError = useAiErrorToast();
  const key = `${taskId}:${personId}`;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => drafts.get(key) ?? "");
  const [busy, setBusy] = useState(false);

  async function write() {
    setBusy(true);
    const res = await buddy.think(draftNudge(taskId, personId, daysWaiting)).catch(() => ({ ok: false as const, error: "failed" as const }));
    setBusy(false);
    if (!res.ok) {
      if (!drafts.has(key)) setOpen(false);
      return aiError(res.error);
    }
    drafts.set(key, res.data);
    setText(res.data);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("copied"));
      setOpen(false);
    } catch {
      toast.error(t("copyFailed"));
    }
  }

  if (!ai) return null;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && !text && !busy) void write();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="font-normal text-muted-foreground max-sm:px-1.5"
          aria-label={t("open", { name: personName })}
          title={t("open", { name: personName })}
        >
          <MessageSquareText />
          <span className="hidden lg:inline">{t("short")}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] space-y-2 p-3" onCloseAutoFocus={(e) => e.preventDefault()}>
        <p className="text-xs font-medium text-muted-foreground">{t("title", { name: personName })}</p>
        {busy && !text ? (
          <div className="space-y-1.5 py-1" role="status" aria-label={t("writing")}>
            <div className="h-3 w-11/12 animate-pulse rounded-full bg-muted" />
            <div className="h-3 w-4/5 animate-pulse rounded-full bg-muted [animation-delay:150ms]" />
            <div className="h-3 w-3/5 animate-pulse rounded-full bg-muted [animation-delay:300ms]" />
          </div>
        ) : (
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              drafts.set(key, e.target.value);
            }}
            rows={5}
            aria-label={t("title", { name: personName })}
            className="w-full resize-none rounded-lg border bg-background px-3 py-2 text-sm leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          />
        )}
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" className="font-normal text-muted-foreground" onClick={write} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            {t("again")}
          </Button>
          <Button size="sm" onClick={copy} disabled={busy || !text.trim()}>
            <Copy />
            {t("copy")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
