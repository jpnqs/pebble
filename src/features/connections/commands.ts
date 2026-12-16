"use client";

import { Link2, Send, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { PaletteCommand } from "@/components/shell/commands";
import { optimistic } from "@/features/tasks/lib/optimistic-store";
import { taskDetail, useTaskDetail } from "@/features/tasks/use-task-detail";
import type { ConnectedPerson } from "@/server/connections/queries";
import { createInvite, listConnectedPeople } from "./actions";
import { inviteUrl, shareInvite, useConnectionError } from "./components/shared";
import { sendTaskWithToast } from "./send";
import { useIncomingCount } from "./store";

const STALE_MS = 2 * 60_000;
let cache: { at: number; people: ConnectedPerson[] } | null = null;

/** Connected people, fetched at most every couple of minutes for the palette. */
function useConnectedPeople() {
  const [people, setPeople] = useState<ConnectedPerson[]>(() => cache?.people ?? []);
  useEffect(() => {
    if (cache && Date.now() - cache.at < STALE_MS) return;
    let live = true;
    void listConnectedPeople().then(
      (list) => {
        cache = { at: Date.now(), people: list };
        if (live) setPeople(list);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);
  return people;
}

/** Palette commands contributed by connections. */
export function useConnectionsCommands(): PaletteCommand[] {
  const t = useTranslations("connections");
  const router = useRouter();
  const showError = useConnectionError();
  const incoming = useIncomingCount();
  const people = useConnectedPeople();
  const { id: openId } = useTaskDetail();
  const task = openId ? optimistic.all().find((x) => x.id === openId && x.status === "open" && !x.parentId) : undefined;

  const commands: PaletteCommand[] = [
    {
      id: "connections-settings",
      group: "navigation",
      label: t("commands.settings"),
      icon: Users,
      keywords: ["connect", "share", "invite", "pebble users", "team", "delegate"],
      run: () => router.push("/settings#connections"),
    },
    {
      id: "connections-invite",
      group: "actions",
      label: t("commands.invite"),
      icon: Link2,
      keywords: ["connect", "invite", "share", "link"],
      run: async () => {
        const res = await createInvite().catch(() => ({ ok: false as const, error: "failed" }));
        if (!res.ok) return showError(res.error);
        const url = inviteUrl(res.data.token);
        const messages = { copied: t("invite.copied"), title: t("invite.share") };
        // Only the hash is kept, so the link must not get lost if the browser refuses to copy
        // after the round trip: a tap on the toast is a fresh gesture that may.
        if (!(await shareInvite(url, messages))) {
          toast(t("invite.ready"), {
            duration: Infinity,
            closeButton: true,
            action: { label: t("invite.copy"), onClick: () => void shareInvite(url, messages) },
          });
        }
      },
    },
  ];
  if (incoming > 0) {
    commands.unshift({
      id: "connections-requests",
      group: "actions",
      label: `${t("commands.requests")} (${incoming})`,
      icon: Send,
      keywords: ["requests", "sent", "accept", "decline", "inbox"],
      run: () => router.push("/inbox"),
    });
  }
  if (task) {
    for (const p of people.filter((x) => x.delivery !== null)) {
      commands.push({
        id: `connections-send-${p.connectionId}`,
        group: "actions",
        label: t("commands.sendTo", { title: task.title, name: p.name }),
        icon: Send,
        keywords: ["send", "delegate", "hand off", "share", p.name],
        run: async () => {
          const ok = await sendTaskWithToast(
            { taskId: task.id, connectionId: p.connectionId },
            {
              sentRequest: t("send.sentRequest", { name: p.name }),
              withdraw: t("send.withdraw"),
              withdrawn: t("send.withdrawn"),
              error: showError,
              onWithdrawn: () => router.refresh(),
            },
          );
          if (ok) {
            taskDetail.close();
            router.refresh();
          }
        },
      });
    }
  }
  return commands;
}
