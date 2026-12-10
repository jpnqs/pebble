import { NotebookPen } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ListSection } from "@/features/tasks";
import type { MeetingSummary } from "../queries";
import { MeetingRow } from "./meeting-row";

/** Compact "Meetings" block for person/project pages. Renders nothing when there are none. */
export async function MeetingsSlot({
  upcoming,
  recent,
  today,
  showProject = true,
}: {
  upcoming: MeetingSummary[];
  recent: MeetingSummary[];
  today: string;
  showProject?: boolean;
}) {
  if (upcoming.length === 0 && recent.length === 0) return null;
  const t = await getTranslations("meetings.slot");
  return (
    <ListSection title={t("title")} icon={<NotebookPen className="size-4" />}>
      {upcoming.length > 0 && (
        <div className="space-y-0.5">
          <h3 className="px-2 pt-1 text-xs text-muted-foreground/80">{t("upcoming")}</h3>
          {upcoming.map((m) => (
            <MeetingRow key={m.id} meeting={m} today={today} compact showProject={showProject} />
          ))}
        </div>
      )}
      {recent.length > 0 && (
        <div className="space-y-0.5">
          {upcoming.length > 0 && <h3 className="px-2 pt-2 text-xs text-muted-foreground/80">{t("recent")}</h3>}
          {recent.map((m) => (
            <MeetingRow key={m.id} meeting={m} today={today} compact showProject={showProject} />
          ))}
        </div>
      )}
    </ListSection>
  );
}
