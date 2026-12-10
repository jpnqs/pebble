"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { toast } from "sonner";

/**
 * Opens quick add. Placeholder until phase 2 brings the real quick-add dialog,
 * so every entry point (button, `Q`, palette) is already wired to one function.
 */
export function useQuickAdd() {
  const t = useTranslations("common");
  return useCallback(() => toast(t("comingSoon")), [t]);
}
