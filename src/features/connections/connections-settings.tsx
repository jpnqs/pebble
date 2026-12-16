"use client";

import { format } from "date-fns";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Section } from "@/features/settings/section";
import type { ConnectionSummary } from "@/server/connections/queries";
import { listConnections, listOpenInvites, revokeInvite, setRule } from "./actions";
import { DisconnectButton } from "./components/disconnect-button";
import { InviteButton } from "./components/invite-button";
import { RuleSelect, useConnectionError } from "./components/shared";
import type { Rule } from "./lib/rules";

type Invite = { id: string; expiresAt: string; createdAt: string };

/**
 * Settings card (`/settings#connections`): who you're connected with, what happens to tasks each of
 * them sends you, and invite links. Loads its own data.
 */
export function ConnectionsSettingsCard() {
  const t = useTranslations("connections");
  const ts = useTranslations("settings");
  const showError = useConnectionError();
  const [list, setList] = useState<ConnectionSummary[] | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);

  const load = useCallback(() => {
    void Promise.all([listConnections(), listOpenInvites()]).then(
      ([c, i]) => {
        setList(c);
        setInvites(i);
      },
      () => setList((l) => l ?? []),
    );
  }, []);
  useEffect(load, [load]);

  async function changeRule(c: ConnectionSummary, rule: Rule) {
    setList((l) => l?.map((x) => (x.id === c.id ? { ...x, myRule: rule } : x)) ?? null);
    const res = await setRule(c.id, rule).catch(() => ({ ok: false as const, error: "failed" }));
    if (res.ok) return void toast.success(ts("saved"), { id: "settings-saved", duration: 1500 });
    setList((l) => l?.map((x) => (x.id === c.id ? { ...x, myRule: c.myRule } : x)) ?? null);
    showError(res.error);
  }

  async function revokeAll() {
    const ids = invites.map((i) => i.id);
    setInvites([]);
    const results = await Promise.all(ids.map((id) => revokeInvite(id).catch(() => ({ ok: false as const, error: "failed" }))));
    const failed = results.find((r) => !r.ok);
    if (!failed) toast(t("settings.revoked", { count: ids.length }));
    else {
      if (!failed.ok) showError(failed.error);
      load();
    }
  }

  return (
    <Section id="connections" title={t("settings.title")} description={t("settings.description")}>
      {list === null ? (
        <div className="space-y-2 pb-4">
          <Skeleton className="h-10 rounded-lg" />
        </div>
      ) : list.length === 0 ? (
        <p className="pb-4 text-sm text-muted-foreground">{t("settings.empty")}</p>
      ) : (
        list.map((c) => (
          <div key={c.id} className="flex flex-col gap-2 py-4 first:pt-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <div className="min-w-0 space-y-0.5">
              <p className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
                {c.personId ? (
                  <Link href={`/people/${c.personId}`} className="inline-flex min-w-0 items-center gap-1 hover:underline">
                    <span className="truncate">{c.name}</span>
                    <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
                  </Link>
                ) : (
                  <span className="truncate">{c.name}</span>
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {t(`theirRule.${c.theirRule}`, { name: c.name })} · {t("settings.since", { date: format(new Date(c.since), "d MMM yyyy") })}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <RuleSelect value={c.myRule} onChange={(r) => void changeRule(c, r)} name={c.name} />
              <DisconnectButton connectionId={c.id} name={c.name} onDone={load} />
            </div>
          </div>
        ))
      )}
      <div className="flex flex-wrap items-center gap-3 pt-4">
        <InviteButton onCreated={load} />
        {invites.length > 0 && (
          <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span title={t("invite.expires", { date: format(new Date(Math.max(...invites.map((i) => +new Date(i.expiresAt)))), "d MMM, HH:mm") })}>
              {t("settings.invites", { count: invites.length })}
            </span>
            <span aria-hidden>·</span>
            <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => void revokeAll()}>
              {t("settings.revoke")}
            </Button>
          </span>
        )}
      </div>
    </Section>
  );
}
