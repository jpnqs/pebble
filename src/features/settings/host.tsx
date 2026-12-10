"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { getSavedTimezone, updateSettings } from "./actions";

const DISMISS_KEY = "taskify:timezone-dismissed";

/**
 * Mounted once in the app shell. On load, offers to switch the saved timezone
 * when the browser reports a different one (unless dismissed for that timezone).
 */
export function SettingsHost() {
  const t = useTranslations("settings.timezonePrompt");
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;

    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!browserTz) return;
    try {
      if (localStorage.getItem(DISMISS_KEY) === browserTz) return;
    } catch {
      // Storage unavailable (private mode): still offer the switch.
    }

    void getSavedTimezone()
      .then((saved) => {
        if (saved === browserTz || sameZone(saved, browserTz)) return;
        toast(t("message", { timezone: browserTz }), {
          id: "timezone-prompt",
          duration: Infinity,
          action: {
            label: t("use"),
            onClick: async () => {
              const res = await updateSettings({ timezone: browserTz });
              if (res.ok) toast.success(t("updated", { timezone: browserTz }), { duration: 2000 });
            },
          },
          cancel: {
            label: t("dismiss"),
            onClick: () => {
              try {
                localStorage.setItem(DISMISS_KEY, browserTz);
              } catch {}
            },
          },
        });
      })
      .catch(() => {});
  }, [t]);

  return null;
}

/** Aliases like Europe/Kiev vs Europe/Kyiv resolve to the same canonical zone. */
function sameZone(a: string, b: string) {
  try {
    const canon = (tz: string) => new Intl.DateTimeFormat("en", { timeZone: tz }).resolvedOptions().timeZone;
    return canon(a) === canon(b);
  } catch {
    return false;
  }
}
