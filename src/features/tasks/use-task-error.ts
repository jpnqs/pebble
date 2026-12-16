"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { asTaskErrorCode, type TaskErrorCode } from "@/lib/tasks/errors";

/**
 * Friendly copy for a failed task action: `message(res)` with an `ActionResult` from
 * `@/server/tasks/actions` (or just its code). Anything unknown reads as "That didn't work".
 */
export function useTaskErrorMessage() {
  const t = useTranslations("tasks.errors");
  return useCallback(
    (failure: { code?: TaskErrorCode; error?: string } | TaskErrorCode | null | undefined) => {
      const code =
        typeof failure === "string" ? asTaskErrorCode(failure) : asTaskErrorCode(failure?.code ?? failure?.error);
      return t(code);
    },
    [t],
  );
}
