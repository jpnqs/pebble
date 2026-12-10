"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { toast } from "sonner";

/** Opens quick add. Placeholder: the quick-add feature replaces this with the real dialog. */
export function useQuickAdd() {
  const t = useTranslations("common");
  return useCallback(() => {
    toast(t("comingSoon"));
  }, [t]);
}
