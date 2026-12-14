"use client";

import { Timer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { getTaskFocusStats } from "./actions";
import { focusScreen } from "./store";

/**
 * Integration slot for the task detail panel: "Focus on this" and how much it was focused on.
 * Keep the export name and props stable.
 */
export function TaskFocusField({ task }: { task: { id: string; title: string; status: string } }) {
  const t = useTranslations("focus.task");
  const [stats, setStats] = useState<{ sessions: number; minutes: number } | null>(null);

  useEffect(() => {
    let live = true;
    void getTaskFocusStats(task.id).then(
      (s) => live && setStats(s),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [task.id]);

  if (task.status !== "open" && !stats?.sessions) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {task.status === "open" && (
        <Button variant="outline" size="sm" className="font-normal" onClick={() => focusScreen.open({ id: task.id, title: task.title })}>
          <Timer /> {t("start")}
        </Button>
      )}
      {stats && stats.sessions > 0 && <span className="text-xs text-muted-foreground">{t("stats", { count: stats.sessions, minutes: stats.minutes })}</span>}
    </div>
  );
}
