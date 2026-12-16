"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { refreshPeople } from "@/features/people/store";
import { acceptInvite } from "../actions";
import type { Rule } from "../lib/rules";
import { RuleSelect, useConnectionError } from "./shared";

const NEW = "__new";

/** Pick which of your people this is (or a new one), what happens to their tasks, and connect. */
export function AcceptForm({
  token,
  inviter,
  people,
  suggested,
}: {
  token: string;
  inviter: string;
  people: { id: string; name: string }[];
  suggested: string | null;
}) {
  const t = useTranslations("connections.accept");
  const router = useRouter();
  const showError = useConnectionError();
  const [person, setPerson] = useState(suggested ?? NEW);
  const [rule, setRule] = useState<Rule>("ask");
  const [busy, setBusy] = useState(false);

  async function accept() {
    setBusy(true);
    const res = await acceptInvite({
      token,
      rule,
      ...(person === NEW ? { personName: inviter } : { personId: person }),
    }).catch(() => ({ ok: false as const, error: "failed" }));
    if (!res.ok) {
      setBusy(false);
      showError(res.error);
      // Nothing left to accept here: show where things stand instead of a button that keeps failing.
      if (res.error === "already_connected") router.replace("/settings#connections");
      else if (res.error.startsWith("invite_")) router.refresh();
      return;
    }
    toast.success(t(res.data.firstTask ? "doneWithTask" : "done", { name: inviter }));
    void refreshPeople();
    router.replace(`/people/${res.data.personId}`);
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <label htmlFor="connect-person" className="text-sm font-medium">
          {t("person")}
        </label>
        <Select value={person} onValueChange={setPerson}>
          <SelectTrigger id="connect-person" className="h-10! w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NEW}>{t("newPerson", { name: inviter })}</SelectItem>
            {people.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">{t("personHint")}</p>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="connect-rule" className="text-sm font-medium">
          {t("rule", { name: inviter })}
        </label>
        <RuleSelect id="connect-rule" value={rule} onChange={setRule} name={inviter} className="sm:w-full" />
      </div>
      <div className="flex gap-2">
        <Button onClick={accept} disabled={busy}>
          {busy && <Loader2 className="animate-spin" />}
          {t("accept")}
        </Button>
        <Button variant="ghost" onClick={() => router.push("/today")} disabled={busy}>
          {t("decline")}
        </Button>
      </div>
    </div>
  );
}
