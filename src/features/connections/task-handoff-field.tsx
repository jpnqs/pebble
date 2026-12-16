"use client";

import { Loader2, MessageSquare, Send, UserRoundCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { ConnectedPerson, TaskHandoff } from "@/server/connections/queries";
import { getTaskHandoff, listConnectedPeople, replyToHandoff } from "./actions";
import { useConnectionError } from "./components/shared";
import { REPLY_MAX } from "./lib/rules";
import { sendTaskWithToast, withdrawWithToast } from "./send";

/**
 * Integration slot for the task detail panel: "Send to…" a connection, or where a sent or received
 * task stands (with Withdraw / a reply line). Renders nothing without connections. Keep the export
 * name and props stable.
 */
export function TaskHandoffField({ task }: { task: { id: string; title: string; notes: string; status: string; parentId: string | null } }) {
  const t = useTranslations("connections");
  const router = useRouter();
  const showError = useConnectionError();
  const [handoff, setHandoff] = useState<TaskHandoff | null | undefined>(undefined);
  const [people, setPeople] = useState<ConnectedPerson[]>([]);

  const load = useCallback(() => {
    void Promise.all([getTaskHandoff(task.id), listConnectedPeople()]).then(
      ([h, p]) => {
        setHandoff(h);
        setPeople(p);
      },
      () => setHandoff(null),
    );
  }, [task.id]);
  useEffect(load, [load]);

  const messages = (name: string) => ({
    sentRequest: t("send.sentRequest", { name }),
    withdraw: t("send.withdraw"),
    withdrawn: t("send.withdrawn"),
    error: showError,
    onWithdrawn: () => {
      load();
      router.refresh();
    },
  });
  const [withdrawing, setWithdrawing] = useState(false);

  async function withdraw(h: TaskHandoff) {
    setWithdrawing(true);
    const ok = await withdrawWithToast(h.id, messages(h.name));
    setWithdrawing(false);
    if (ok) messages(h.name).onWithdrawn();
  }

  if (handoff === undefined) return null;
  const live = handoff && handoff.status !== "withdrawn" && handoff.status !== "declined";
  if (!live && (people.length === 0 || task.status !== "open" || task.parentId)) {
    // A finished one-off still says how it went.
    return handoff ? <Status handoff={handoff} /> : null;
  }

  return (
    <section className="space-y-1.5">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("task.label")}</h3>
      {live ? (
        <div className="space-y-2">
          <Status
            handoff={handoff!}
            bare
            action={
              handoff!.role === "sender" &&
              handoff!.status === "pending" && (
                <button
                  type="button"
                  disabled={withdrawing}
                  className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
                  onClick={() => void withdraw(handoff!)}
                >
                  {t("send.withdraw")}
                </button>
              )
            }
          />
          {handoff!.role === "receiver" && (handoff!.status === "accepted" || handoff!.status === "done") && (
            <ReplyBox handoff={handoff!} onSent={load} />
          )}
        </div>
      ) : (
        <>
          {handoff && <Status handoff={handoff} bare />}
          <SendPicker
            task={task}
            people={people}
            onSent={() => {
              load();
              router.refresh();
            }}
            messages={messages}
          />
        </>
      )}
    </section>
  );
}

function Status({ handoff: h, bare = false, action }: { handoff: TaskHandoff; bare?: boolean; action?: React.ReactNode }) {
  const t = useTranslations("connections");
  const body = (
    <div className="space-y-0.5 text-sm">
      <p className="flex items-center gap-1.5">
        {h.role === "sender" ? <Send className="size-3.5 text-muted-foreground" /> : <UserRoundCheck className="size-3.5 text-muted-foreground" />}
        {h.role === "sender" ? t("task.sentTo", { name: h.name }) : t("task.from", { name: h.name })}
        <span className="text-muted-foreground">· {t(`status.${h.status}`)}</span>
        {action && <span className="ml-auto pl-2">{action}</span>}
      </p>
      {h.reply && (
        <p className="flex items-start gap-1.5 text-muted-foreground">
          <MessageSquare className="mt-0.5 size-3.5 shrink-0" />
          <span className="italic">{t("task.theirReply", { reply: h.reply })}</span>
        </p>
      )}
    </div>
  );
  if (bare) return body;
  return (
    <section className="space-y-1.5">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("task.label")}</h3>
      {body}
    </section>
  );
}

function SendPicker({
  task,
  people,
  onSent,
  messages,
}: {
  task: { id: string; notes: string };
  people: ConnectedPerson[];
  onSent: () => void;
  messages: (name: string) => Parameters<typeof sendTaskWithToast>[1];
}) {
  const t = useTranslations("connections.send");
  const [open, setOpen] = useState(false);
  const [withNotes, setWithNotes] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  async function send(p: ConnectedPerson) {
    setBusy(p.connectionId);
    const ok = await sendTaskWithToast({ taskId: task.id, connectionId: p.connectionId, includeNotes: withNotes }, messages(p.name));
    setBusy(null);
    if (ok) {
      setOpen(false);
      onSent();
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="font-normal">
          <Send /> {t("label")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-1.5">
        <p className="px-2 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">{t("title")}</p>
        <ul>
          {people.map((p) => (
            <li key={p.connectionId}>
              <button
                type="button"
                disabled={p.delivery === null || busy !== null}
                onClick={() => void send(p)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-muted disabled:opacity-50 disabled:hover:bg-transparent",
                )}
              >
                {busy === p.connectionId ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4 text-muted-foreground" />}
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className="text-xs text-muted-foreground">{p.delivery === null ? t("off") : t("asks")}</span>
              </button>
            </li>
          ))}
        </ul>
        {task.notes.trim() !== "" && (
          <label className="mt-1 flex items-center gap-2 border-t px-2 pt-2 pb-1 text-xs text-muted-foreground">
            <Checkbox checked={withNotes} onCheckedChange={(v) => setWithNotes(v === true)} />
            {t("includeNotes")}
          </label>
        )}
      </PopoverContent>
    </Popover>
  );
}

function ReplyBox({ handoff, onSent }: { handoff: TaskHandoff; onSent: () => void }) {
  const t = useTranslations("connections.task");
  const showError = useConnectionError();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    if (!text.trim() || busy) return;
    setBusy(true);
    const res = await replyToHandoff(handoff.id, text).catch(() => ({ ok: false as const, error: "failed" }));
    setBusy(false);
    if (!res.ok) return showError(res.error);
    setText("");
    toast.success(t("replied"));
    onSent();
  }

  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <Input
        value={text}
        maxLength={REPLY_MAX}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("replyPlaceholder")}
        aria-label={t("reply", { name: handoff.name })}
        className="h-8 text-sm"
      />
      <Button type="submit" size="sm" variant="outline" disabled={busy || !text.trim()}>
        {t("replySend")}
      </Button>
    </form>
  );
}
