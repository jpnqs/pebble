"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useRef } from "react";
import { toast } from "sonner";
import { createMeeting } from "./actions";
import { refreshRecentMeetings } from "./lib/stores";

type Defaults = { projectId?: string; personId?: string };

/** Returns `() => void` that creates a meeting dated today and opens it (title focused). */
export function useCreateMeeting({ projectId, personId }: Defaults = {}) {
  const create = useCreateMeetingFor();
  return useCallback(() => create({ projectId, personId }), [create, projectId, personId]);
}

/** The same for lists: the project or person is given with each call. */
export function useCreateMeetingFor() {
  const router = useRouter();
  const t = useTranslations("meetings");
  const busy = useRef(false);

  return useCallback(async ({ projectId, personId }: Defaults) => {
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
  }, [router, t]);
}
