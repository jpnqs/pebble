"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { getIncomingCount } from "./actions";
import { setIncomingCount } from "./store";

const EVERY_MS = 60_000;
const SEEN_KEY = "pebble:incoming-seen";

function readSeen() {
  try {
    return Number(sessionStorage.getItem(SEEN_KEY) ?? "0") || 0;
  } catch {
    return 0;
  }
}

/**
 * Mounted once in the app shell. About once a minute (only while the tab is visible) it asks how many
 * sent tasks wait for an answer, and says so once when there are new ones; on the Inbox it just
 * refreshes the list. No push: someone else's task never interrupts beyond a quiet toast.
 */
export function ConnectionsHost() {
  const t = useTranslations("connections.incoming");
  const router = useRouter();
  const pathname = usePathname();
  const where = useRef(pathname);
  useEffect(() => {
    where.current = pathname;
  }, [pathname]);

  useEffect(() => {
    let stopped = false;
    async function check() {
      if (document.visibilityState !== "visible") return;
      const n = await getIncomingCount().catch(() => null);
      if (stopped || n === null) return;
      setIncomingCount(n);
      const seen = readSeen();
      try {
        sessionStorage.setItem(SEEN_KEY, String(n));
      } catch {}
      if (n <= seen) return;
      if (where.current === "/inbox") return router.refresh();
      toast(t("toast", { count: n }), {
        id: "incoming-requests",
        action: { label: t("view"), onClick: () => router.push("/inbox") },
      });
    }
    const first = setTimeout(check, 3000);
    const timer = setInterval(check, EVERY_MS);
    const onVisible = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, t]);

  return null;
}
