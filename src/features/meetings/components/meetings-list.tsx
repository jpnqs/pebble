"use client";

import { NotebookPen, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { EmptyState } from "@/components/page-header";
import { Shortcut } from "@/components/shortcut";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/features/tasks";
import { addDaysISO, formatDay, weekStartOf } from "@/lib/dates";
import { groupMeetings, type MeetingGroup } from "../lib/group";
import type { MeetingSummary } from "../queries";
import { useCreateMeeting } from "../use-create-meeting";
import { MeetingRow } from "./meeting-row";

/** Key that creates a meeting on the list page (shadows the global quick-add `N` there). */
export const NEW_MEETING_KEY = "n";

export function MeetingsList({
  meetings,
  today,
  weekStartsOn,
}: {
  meetings: MeetingSummary[];
  today: string;
  weekStartsOn: number;
}) {
  const t = useTranslations("meetings");
  const create = useCreateMeeting();
  useNewMeetingKey(create);

  const groups = groupMeetings(meetings, today, weekStartsOn);
  const thisWeek = weekStartOf(today, weekStartsOn);

  function heading(group: MeetingGroup<MeetingSummary>) {
    if (group.kind === "today") return t("groups.today");
    if (group.kind === "upcoming") return t("groups.upcoming");
    if (group.weekStart === thisWeek) return t("groups.thisWeek");
    if (group.weekStart === addDaysISO(thisWeek, -7)) return t("groups.lastWeek");
    return t("groups.week", { day: formatDay(group.weekStart, today) });
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-end">
        <Button onClick={create} className="rounded-xl">
          <Plus /> {t("new")}
          <Shortcut keys={NEW_MEETING_KEY} className="ml-1 hidden opacity-70 md:inline-flex" />
        </Button>
      </div>
      {groups.length === 0 ? (
        <EmptyState icon={NotebookPen}>{t("empty")}</EmptyState>
      ) : (
        groups.map((group) => (
          <ListSection
            key={group.kind === "week" ? group.weekStart : group.kind}
            title={heading(group)}
            count={group.items.length}
          >
            <div className="space-y-0.5">
              {group.items.map((m) => (
                <MeetingRow key={m.id} meeting={m} today={today} />
              ))}
            </div>
          </ListSection>
        ))
      )}
    </div>
  );
}

/**
 * `N` creates a meeting while the list is open. Listens in the capture phase and stops the event,
 * so the global `N` (quick add) does not also fire on this page.
 */
function useNewMeetingKey(run: () => void) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== NEW_MEETING_KEY || e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.isComposing) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      e.stopPropagation();
      run();
    }
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [run]);
}
