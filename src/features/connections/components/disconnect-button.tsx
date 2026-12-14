"use client";

import { Unlink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { disconnect } from "../actions";
import { useConnectionError } from "./shared";

/** Disconnecting affects the other person too and can't be undone from here, so it asks first. */
export function DisconnectButton({ connectionId, name, onDone }: { connectionId: string; name: string; onDone?: () => void }) {
  const t = useTranslations("connections.panel");
  const showError = useConnectionError();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    const res = await disconnect(connectionId).catch(() => ({ ok: false as const, error: "failed" }));
    setBusy(false);
    if (!res.ok) return showError(res.error);
    setOpen(false);
    toast(t("disconnected", { name }));
    onDone?.();
  }

  return (
    <>
      <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={() => setOpen(true)}>
        <Unlink /> {t("disconnect")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("disconnect")}</DialogTitle>
            <DialogDescription>{t("disconnectConfirm", { name })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button variant="destructive" onClick={confirm} disabled={busy}>
              {t("disconnect")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
