"use client";

import { Link2, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { createTask } from "@/server/tasks/actions";
import type { HandoffView, PersonConnection } from "@/server/connections/queries";
import { setRule } from "../actions";
import type { HandoffStatus, Rule } from "../lib/rules";
import { DisconnectButton } from "./disconnect-button";
import { InviteButton } from "./invite-button";
import { ActivityLog, RuleSelect, useConnectionError } from "./shared";

const STATUS_TONE: Record<HandoffStatus, string> = {
  pending: "text-amber-700 dark:text-amber-400",
  accepted: "text-foreground/80",
  declined: "text-muted-foreground",
  done: "text-primary",
  withdrawn: "text-muted-foreground",
};

/** A connected person: what happens to their tasks, what went back and forth, and the full log. */
export function ConnectionPanel({ connection: c }: { connection: PersonConnection }) {
  const t = useTranslations("connections");
  const ts = useTranslations("settings");
  const router = useRouter();
  const showError = useConnectionError();
  const [rule, setLocalRule] = useState<Rule>(c.myRule);

  async function change(next: Rule) {
    const previous = rule;
    setLocalRule(next);
    const res = await setRule(c.id, next).catch(() => ({ ok: false as const, error: "failed" }));
    if (!res.ok) {
      setLocalRule(previous);
      return showError(res.error);
    }
    toast.success(ts("saved"), { id: "settings-saved", duration: 1500 });
    router.refresh();
  }

  return (
    <section aria-labelledby="connection-title" className="space-y-5 rounded-2xl border bg-card p-4 md:p-5">
      <header className="flex items-center gap-2">
        <span className="size-2 rounded-full bg-primary" aria-hidden />
        <h2 id="connection-title" className="text-sm font-medium">
          {t("panel.connected")}
        </h2>
      </header>

      <WeekLine week={c.week} name={c.name} />

      <div className="space-y-1.5">
        <label htmlFor="connection-rule" className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {t("ruleLabel", { name: c.name })}
        </label>
        <RuleSelect id="connection-rule" value={rule} onChange={(r) => void change(r)} name={c.name} className="sm:w-full" />
        <p className="text-xs text-muted-foreground">{t(`theirRule.${c.theirRule}`, { name: c.name })}</p>
      </div>

      {c.handoffs.length > 0 && (
        <div className="space-y-1.5">
          <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("panel.handoffs")}</h3>
          <ul className="space-y-2.5">
            {c.handoffs.slice(0, 6).map((h) => (
              <HandoffRow key={h.id} h={h} />
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-2">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("panel.activity")}</h3>
        <ActivityLog events={c.events} name={c.name} />
      </div>

      <div className="border-t border-border/60 pt-3">
        <DisconnectButton connectionId={c.id} name={c.name} onDone={() => router.refresh()} />
      </div>
    </section>
  );
}

/** "This week with Ann: 2 sent · 1 done · 1 waiting", only the parts that aren't zero. */
function WeekLine({ week, name }: { week: PersonConnection["week"]; name: string }) {
  const t = useTranslations("connections.week");
  const parts = (["sent", "done", "waiting"] as const).filter((k) => week[k] > 0).map((k) => t(k, { count: week[k] }));
  if (parts.length === 0) return null;
  return (
    <p className="-mt-2 text-sm text-muted-foreground">
      {t("title", { name })} {parts.join(" · ")}
    </p>
  );
}

function HandoffRow({ h }: { h: HandoffView }) {
  const t = useTranslations("connections");
  return (
    <li className="min-w-0 space-y-0.5">
      <p className="truncate text-sm">{h.title}</p>
      <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <span className="shrink-0">{h.direction === "sent" ? t("panel.sent") : t("panel.received")}</span>
        <span aria-hidden>·</span>
        <span className={cn("shrink-0", STATUS_TONE[h.status])}>{t(`status.${h.status}`)}</span>
        {h.source === "ai" && (
          <span className="inline-flex shrink-0 items-center gap-0.5">
            <span aria-hidden>·</span>
            <Sparkles className="size-3" />
            {t("panel.fromAi")}
          </span>
        )}
        {h.reply && <span className="min-w-0 truncate italic">· “{h.reply}”</span>}
      </p>
    </li>
  );
}

const NO_TASK = "__none";
const NEW_TASK = "__new";

/** Not connected yet: send them an invite link from here, optionally with a first task. */
export function InviteCard({ personId, name, tasks = [] }: { personId: string; name: string; tasks?: { id: string; title: string }[] }) {
  const t = useTranslations("connections.invite");
  const showError = useConnectionError();
  const [choice, setChoice] = useState(NO_TASK);
  const [title, setTitle] = useState("");

  /** The task to carry: the one picked, or a new one typed here (linked to them like the agenda). */
  async function prepare(): Promise<string | null | false> {
    if (choice === NO_TASK) return null;
    if (choice !== NEW_TASK) return choice;
    if (!title.trim()) return null;
    const res = await createTask({ title: title.trim(), placement: { kind: "anytime" }, people: [{ personId, role: "related" }] }).catch(() => null);
    if (!res?.ok) {
      showError("failed");
      return false;
    }
    // Made once: another link from here starts without it again.
    setTitle("");
    setChoice(NO_TASK);
    return res.data.id;
  }

  return (
    <section className="space-y-3 rounded-2xl border border-dashed p-4">
      <div className="space-y-1">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Link2 className="size-4 text-muted-foreground" />
          {t("fromPerson")}
        </p>
        <p className="text-xs text-muted-foreground">{t("fromPersonHint", { name })}</p>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="invite-first-task" className="text-xs font-medium text-muted-foreground">
          {t("firstTask")}
        </label>
        <Select value={choice} onValueChange={setChoice}>
          <SelectTrigger id="invite-first-task" className="h-9! w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_TASK}>{t("firstTaskNone")}</SelectItem>
            {tasks.map((task) => (
              <SelectItem key={task.id} value={task.id}>
                <span className="block max-w-64 truncate">{task.title}</span>
              </SelectItem>
            ))}
            <SelectItem value={NEW_TASK}>{t("firstTaskNew")}</SelectItem>
          </SelectContent>
        </Select>
        {choice === NEW_TASK && (
          <Input
            autoFocus
            value={title}
            maxLength={500}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("firstTaskPlaceholder", { name })}
            aria-label={t("firstTaskPlaceholder", { name })}
            className="h-9 text-sm"
          />
        )}
        {choice !== NO_TASK && <p className="text-xs text-muted-foreground">{t("firstTaskHint")}</p>}
      </div>
      <InviteButton personId={personId} prepare={prepare} />
    </section>
  );
}
