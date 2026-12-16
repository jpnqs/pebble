"use client";

import { formatDistanceToNowStrict } from "date-fns";
import { Check, Loader2, Send, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDayLabel } from "@/features/tasks";
import type { IncomingRequest } from "@/server/connections/queries";
import { respondToHandoff, undoAnswer } from "../actions";
import { REPLY_MAX } from "../lib/rules";
import { useConnectionError, useHydrated } from "./shared";

/** Requests at the top of the Inbox: accept (it becomes your own task here) or decline, with a line back. */
export function RequestCards({ requests, today, className }: { requests: IncomingRequest[]; today: string; className?: string }) {
  const t = useTranslations("connections.incoming");
  const router = useRouter();
  const showError = useConnectionError();
  const dayLabel = useDayLabel(today);
  const hydrated = useHydrated();
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [replies, setReplies] = useState<Record<string, string>>({});
  /** The request being answered, and how. */
  const [busy, setBusy] = useState<{ id: string; choice: "accept" | "decline" } | null>(null);

  async function answer(r: IncomingRequest, choice: "accept" | "decline") {
    setBusy({ id: r.id, choice });
    const res = await respondToHandoff(r.id, choice, replies[r.id] ?? null).catch(() => ({ ok: false as const, error: "failed" }));
    setBusy(null);
    if (!res.ok) return showError(res.error);
    setGone((g) => new Set(g).add(r.id));
    toast.success(choice === "accept" ? t("accepted") : t("declined"), {
      action: { label: t("undo"), onClick: () => void undo(r) },
    });
    router.refresh();
  }

  /** Takes the answer back (allowed for a couple of minutes, while nothing happened since). */
  async function undo(r: IncomingRequest) {
    const res = await undoAnswer(r.id).catch(() => ({ ok: false as const, error: "failed" }));
    if (!res.ok) return showError(res.error);
    setGone((g) => {
      const next = new Set(g);
      next.delete(r.id);
      return next;
    });
    toast(t("undone"));
    router.refresh();
  }

  const shown = requests.filter((r) => !gone.has(r.id));
  if (shown.length === 0) return null;
  return (
    <section aria-label={t("title")} className={className}>
      <h2 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
        <Send className="size-3.5 text-primary" />
        {t("title")}
      </h2>
      <ul className="space-y-2">
        <AnimatePresence initial={false}>
          {shown.map((r) => (
            <motion.li
              key={r.id}
              layout
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3"
            >
              <p className="text-xs text-muted-foreground">
                {t("from", { name: r.from })}
                {hydrated && ` · ${formatDistanceToNowStrict(new Date(r.createdAt), { addSuffix: true })}`}
                {r.dueDate && ` · ${t("due", { day: dayLabel(r.dueDate) })}`}
                {r.source === "ai" && (
                  <span className="ml-1.5 inline-flex items-center gap-0.5">
                    · <Sparkles className="size-3" /> {t("fromAi")}
                  </span>
                )}
              </p>
              <p className="mt-0.5 font-medium break-words">{r.title}</p>
              {r.notes && <p className="mt-1 line-clamp-3 text-sm whitespace-pre-line text-muted-foreground">{r.notes}</p>}
              {r.note && <p className="mt-1 text-sm text-muted-foreground italic">{t("note", { name: r.from, note: r.note })}</p>}
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                  value={replies[r.id] ?? ""}
                  maxLength={REPLY_MAX}
                  onChange={(e) => setReplies((x) => ({ ...x, [r.id]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing && busy === null) {
                      e.preventDefault();
                      void answer(r, "accept");
                    }
                  }}
                  placeholder={t("replyPlaceholder")}
                  aria-label={t("replyPlaceholder")}
                  className="h-8 bg-background text-sm sm:flex-1"
                />
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => void answer(r, "accept")} disabled={busy !== null}>
                    {busy?.id === r.id && busy.choice === "accept" ? <Loader2 className="animate-spin" /> : <Check />} {t("accept")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void answer(r, "decline")} disabled={busy !== null}>
                    {busy?.id === r.id && busy.choice === "decline" ? <Loader2 className="animate-spin" /> : <X />} {t("decline")}
                  </Button>
                </div>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}
