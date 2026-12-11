"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { toast } from "sonner";
import type { AiErrorCode } from "@/lib/ai/models";

/** Toast for a failed Claude request; key/model problems get a button to Settings → AI assistant. */
export function useAiErrorToast() {
  const t = useTranslations("ai");
  const router = useRouter();
  return useCallback(
    (error: AiErrorCode) => {
      const fixInSettings = error === "no_key" || error === "invalid_key" || error === "model_unavailable";
      toast.error(
        t(`errors.${error}`),
        fixInSettings ? { action: { label: t("openSettings"), onClick: () => router.push("/settings#ai") } } : undefined,
      );
    },
    [t, router],
  );
}
