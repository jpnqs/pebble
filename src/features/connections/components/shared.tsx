"use client";

import { format, formatDistanceToNowStrict } from "date-fns";
import { useTranslations } from "next-intl";
import { useCallback, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { RULES, type Rule, type StoredRule } from "../lib/rules";
import type { EventView } from "@/server/connections/queries";

const noopSubscribe = () => () => {};
/** True once hydrated: relative times and local clock times depend on the browser. */
export const useHydrated = () => useSyncExternalStore(noopSubscribe, () => true, () => false);

const ERRORS = new Set([
  "not_found",
  "not_allowed",
  "ended",
  "blocked",
  "limit",
  "already_sent",
  "already_connected",
  "invite_not_found",
  "invite_expired",
  "invite_used",
  "invite_own",
  "invalid",
]);

/** Shows an action's error code as a friendly toast. */
export function useConnectionError() {
  const t = useTranslations("connections.errors");
  return useCallback((code: string) => toast.error(t(ERRORS.has(code) ? (code as "failed") : "failed")), [t]);
}

/** "Ask me / Off", with what each means. */
export function RuleSelect({
  value,
  onChange,
  name,
  id,
  className,
}: {
  value: Rule;
  onChange: (rule: Rule) => void;
  name: string;
  id?: string;
  className?: string;
}) {
  const t = useTranslations("connections");
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Rule)}>
      <SelectTrigger id={id} className={cn("h-10! w-full sm:w-48", className)} aria-label={t("ruleLabel", { name })}>
        {/* Only the name in the closed field; the hints are for choosing. */}
        <SelectValue>{t(`rules.${value}`)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {RULES.map((rule) => (
          <SelectItem key={rule} value={rule}>
            <span className="flex flex-col">
              <span>{t(`rules.${rule}`)}</span>
              <span className="text-xs text-muted-foreground">{t(`ruleHints.${rule}`)}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** One line of the activity log, from the viewer's side. */
export function useEventLine() {
  const t = useTranslations("connections");
  return useCallback(
    (e: EventView, name: string) => {
      const who = e.actor;
      const title = String(e.data.title ?? "");
      const extras: string[] = [];
      if (e.data.via === "ai") extras.push(t("events.viaAi"));
      if (e.type === "task_sent" && e.data.notes === true) extras.push(t("events.withNotes"));
      let text: string;
      switch (e.type) {
        case "rule_changed":
          text = t("events.rule_changed", { who, name, rule: t(`rules.${(e.data.rule as StoredRule) ?? "ask"}`) });
          break;
        case "task_accepted":
          text = t("events.task_accepted", { who, name, title, toYou: String(e.toYou) });
          break;
        case "task_declined":
          text = t(e.data.via === "task" ? "events.task_dropped" : "events.task_declined", { who, name, title });
          break;
        default:
          text = t(`events.${e.type}`, { who, name, title });
      }
      const quote = e.data.reply ?? e.data.note;
      return { text, extras, reply: typeof quote === "string" ? quote : null };
    },
    [t],
  );
}

export function ActivityLog({ events, name, limit = 5 }: { events: EventView[]; name: string; limit?: number }) {
  const t = useTranslations("connections.panel");
  const line = useEventLine();
  const [all, setAll] = useState(false);
  const mounted = useHydrated();
  if (events.length === 0) return <p className="text-sm text-muted-foreground">{t("activityEmpty")}</p>;
  const shown = all ? events : events.slice(0, limit);
  return (
    <div>
      <ol className="space-y-2.5 border-l border-border/80 pl-4">
        {shown.map((e) => {
          const { text, extras, reply } = line(e, name);
          const at = new Date(e.at);
          return (
            <li key={e.id} className="relative text-sm">
              <span className="absolute top-1.5 -left-[1.3rem] size-2 rounded-full bg-muted-foreground/40" aria-hidden />
              <p className="leading-snug">{text}</p>
              {reply && <p className="mt-0.5 text-sm text-muted-foreground italic">“{reply}”</p>}
              <p className="text-xs text-muted-foreground">
                <time dateTime={e.at} title={mounted ? format(at, "d MMM yyyy, HH:mm") : undefined}>
                  {mounted ? formatDistanceToNowStrict(at, { addSuffix: true }) : " "}
                </time>
                {extras.length > 0 && ` · ${extras.join(" · ")}`}
              </p>
            </li>
          );
        })}
      </ol>
      {events.length > limit && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-xs text-primary hover:underline">
          {all ? t("showLess") : t("showAll", { count: events.length })}
        </button>
      )}
    </div>
  );
}

/**
 * Copies an invite link (or shares it on phones that can). False when the browser refused, e.g.
 * because the click that asked for it was too long ago (Safari, after a server round trip).
 */
export async function shareInvite(url: string, messages: { copied: string; title: string }): Promise<boolean> {
  if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
    try {
      await navigator.share({ title: messages.title, url });
      return true;
    } catch {
      // Cancelled: fall back to copying.
    }
  }
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    return false;
  }
  toast.success(messages.copied);
  return true;
}

export const inviteUrl = (token: string) => `${window.location.origin}/connect/${token}`;
