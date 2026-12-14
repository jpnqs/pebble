"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { toast } from "sonner";
import type { LinkSync } from "@/server/connections/send";
import { useConnectionError } from "./components/shared";

/** Says what linking people to a task did on the other side: sent, not sent, or taken back. */
export function useLinkSyncToast() {
  const t = useTranslations("connections.send");
  const showError = useConnectionError();
  return useCallback(
    (sync: LinkSync | null | undefined) => {
      if (!sync) return;
      if (sync.sentTo) toast.success(t("sentRequest", { name: sync.sentTo }));
      if (sync.notSent) showError(sync.notSent.error);
      if (sync.withdrawn?.length) toast(t("withdrawnFrom", { names: sync.withdrawn.join(", ") }));
    },
    [t, showError],
  );
}
