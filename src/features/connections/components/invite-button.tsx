"use client";

import { format } from "date-fns";
import { Copy, Link2, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createInvite } from "../actions";
import { inviteUrl, shareInvite, useConnectionError } from "./shared";

/**
 * Makes a single-use invite link and shows it to copy or share. The link is only shown now:
 * the server keeps a hash, not the link.
 */
export function InviteButton({
  personId = null,
  label,
  variant = "outline",
  onCreated,
  prepare,
}: {
  personId?: string | null;
  label?: string;
  variant?: "outline" | "default" | "secondary";
  onCreated?: () => void;
  /** Runs first: the task the invite carries (null for none), or false to stop. */
  prepare?: () => Promise<string | null | false>;
}) {
  const t = useTranslations("connections.invite");
  const ts = useTranslations("connections.settings");
  const showError = useConnectionError();
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ url: string; expiresAt: string; task: string | null } | null>(null);

  async function create() {
    setBusy(true);
    const taskId = prepare ? await prepare() : null;
    if (taskId === false) return setBusy(false);
    const res = await createInvite(personId, taskId).catch(() => ({ ok: false as const, error: "failed" }));
    setBusy(false);
    if (!res.ok) return showError(res.error);
    setLink({ url: inviteUrl(res.data.token), expiresAt: res.data.expiresAt, task: res.data.task });
    onCreated?.();
  }

  const share = async () => {
    if (!link) return;
    // The link stays selectable in the field, so it can still be copied by hand.
    if (!(await shareInvite(link.url, { copied: t("copied"), title: t("share") }))) toast.error(t("copyFailed"));
  };

  return (
    <>
      <Button variant={variant} size="sm" onClick={create} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <Link2 />}
        {label ?? ts("invite")}
      </Button>
      <Dialog open={link !== null} onOpenChange={(open) => !open && setLink(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("created")}</DialogDescription>
          </DialogHeader>
          {link && (
            <div className="space-y-2">
              <div className="flex gap-2">
                <Input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} aria-label={t("title")} className="font-mono text-xs" />
                <Button onClick={() => void share()} autoFocus>
                  <Copy /> {t("copy")}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t("expires", { date: format(new Date(link.expiresAt), "d MMM, HH:mm") })}</p>
              {link.task && <p className="text-xs text-muted-foreground">{t("withTask", { title: link.task })}</p>}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
