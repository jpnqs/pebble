"use client";

import { formatDistanceToNowStrict } from "date-fns";
import { Hourglass, Loader2, MessageSquarePlus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { StaleRequest } from "@/server/connections/queries";
import { addRequestNote } from "../actions";
import { REPLY_MAX } from "../lib/rules";
import { withdrawWithToast } from "../send";
import { useConnectionError, useHydrated } from "./shared";

/** Hidden "still waiting" cards, per device: a dismissed one stays away, no reminders. */
const KEY = "pebble.connections.staleDismissed";
const listeners = new Set<() => void>();
const readDismissed = () => {
  try {
    return localStorage.getItem(KEY) ?? "[]";
  } catch {
    return "[]";
  }
};
function dismiss(id: string, keep: string[]) {
  const list = (JSON.parse(readDismissed()) as string[]).filter((x) => keep.includes(x));
  try {
    localStorage.setItem(KEY, JSON.stringify([...list, id]));
  } catch {
    // Private mode: it just comes back next time.
  }
  listeners.forEach((l) => l());
}
function useDismissed(): string[] {
  const raw = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    readDismissed,
    () => "[]",
  );
  try {
    return JSON.parse(raw) as string[];
  } catch {
    return [];
  }
}

/** Requests that have waited a few days for an answer: a quiet mention, not a nag. */
export function StaleRequestCards({ requests }: { requests: StaleRequest[] }) {
  const t = useTranslations("connections.stale");
  const hydrated = useHydrated();
  const dismissed = useDismissed();
  const [gone, setGone] = useState<Set<string>>(new Set());
  const shown = requests.filter((r) => !dismissed.includes(r.id) && !gone.has(r.id));
  // Dismissals are per device: render nothing until the browser can say which.
  if (!hydrated || shown.length === 0) return null;
  const ids = requests.map((r) => r.id);
  return (
    <section aria-label={t("title")} className="mb-6 space-y-2">
      {shown.map((r) => (
        <StaleCard key={r.id} r={r} onGone={() => setGone((g) => new Set(g).add(r.id))} onDismiss={() => dismiss(r.id, ids)} />
      ))}
    </section>
  );
}

function StaleCard({ r, onGone, onDismiss }: { r: StaleRequest; onGone: () => void; onDismiss: () => void }) {
  const t = useTranslations("connections");
  const router = useRouter();
  const showError = useConnectionError();
  const [note, setNote] = useState(r.note);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  async function withdraw() {
    setBusy(true);
    const ok = await withdrawWithToast(r.id, { withdrawn: t("send.withdrawn"), error: showError });
    setBusy(false);
    if (ok) {
      onGone();
      router.refresh();
    }
  }

  async function sendNote() {
    if (!draft.trim()) return setWriting(false);
    setBusy(true);
    const res = await addRequestNote(r.id, draft).catch(() => ({ ok: false as const, error: "failed" }));
    setBusy(false);
    if (!res.ok) return showError(res.error);
    setNote(res.data.note);
    setWriting(false);
    toast.success(t("stale.noteSent", { name: r.name }));
  }

  const person = (chunks: ReactNode) =>
    r.personId ? (
      <Link href={`/people/${r.personId}`} className="font-medium hover:underline">
        {chunks}
      </Link>
    ) : (
      <span className="font-medium">{chunks}</span>
    );
  return (
    <div className="rounded-2xl border border-dashed px-4 py-3">
      <div className="flex items-start gap-2">
        <Hourglass className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm">
            {t.rich("stale.heading", { name: r.name, person })}
            <span className="text-muted-foreground"> · {t("stale.sent", { when: formatDistanceToNowStrict(new Date(r.createdAt), { addSuffix: true }) })}</span>
          </p>
          <p className="mt-0.5 truncate font-medium">{r.title}</p>
          {note && <p className="mt-1 text-sm text-muted-foreground italic">“{note}”</p>}
        </div>
        <Button variant="ghost" size="icon" className="-mt-1 -mr-2 size-8 shrink-0" onClick={onDismiss} aria-label={t("stale.dismiss")} title={t("stale.dismiss")}>
          <X />
        </Button>
      </div>
      {writing ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void sendNote();
          }}
        >
          <Input
            autoFocus
            value={draft}
            maxLength={REPLY_MAX}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setWriting(false)}
            placeholder={t("stale.notePlaceholder")}
            aria-label={t("stale.notePlaceholder")}
            className="h-8 text-sm"
          />
          <Button type="submit" size="sm" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}
            {t("stale.noteSend")}
          </Button>
        </form>
      ) : (
        <div className="mt-2 flex gap-1 pl-6">
          <Button size="sm" variant="outline" onClick={() => void withdraw()} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}
            {t("send.withdraw")}
          </Button>
          {!note && (
            <Button size="sm" variant="ghost" onClick={() => setWriting(true)} disabled={busy}>
              <MessageSquarePlus /> {t("stale.note")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
