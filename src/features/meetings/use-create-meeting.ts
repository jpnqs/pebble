"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useRef } from "react";
import { toast } from "sonner";
import { createMeeting } from "./actions";
import { refreshRecentMeetings } from "./lib/stores";

/** Returns `() => void` that creates a meeting dated today and opens it (title focused). */
export function useCreateMeeting(defaults: { projectId?: string; personId?: string } = {}) {
  const router = useRouter();
  const t = useTranslations("meetings");
  const busy = useRef(false);
  const { projectId, personId } = defaults;

  return useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const res = await createMeeting({
        title: t("untitled"),
        projectId: projectId ?? null,
        attendees: personId ? [{ personId }] : undefined,
      });
      if (!res.ok) return void toast.error(t("toast.error"));
      void refreshRecentMeetings();
      router.push(`/meetings/${res.data.id}?new=1`);
    } finally {
      busy.current = false;
    }
  }, [router, t, projectId, personId]);
}
