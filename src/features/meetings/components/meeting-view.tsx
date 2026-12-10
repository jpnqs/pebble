"use client";

import { useQuickAddDefaults } from "@/features/quick-add/use-quick-add";
import type { TaskListCtx, TaskView } from "@/features/tasks";
import type { MeetingDetail } from "../queries";
import { ActionItems } from "./action-items";
import { MeetingHeader } from "./meeting-header";
import { NotesEditor } from "./notes-editor";

export function MeetingView({
  meeting,
  tasks,
  ctx,
  isNew,
}: {
  meeting: MeetingDetail;
  tasks: TaskView[];
  ctx: TaskListCtx;
  isNew: boolean;
}) {
  // Quick add on this page files tasks under the meeting's project (and its people as related).
  useQuickAddDefaults(
    meeting.project ? { projectId: meeting.project.id, projectName: meeting.project.name } : {},
  );

  return (
    <article>
      <MeetingHeader meeting={meeting} autoFocusTitle={isNew} />
      <NotesEditor meetingId={meeting.id} initialNotes={meeting.notes} />
      <ActionItems meetingId={meeting.id} projectId={meeting.project?.id ?? null} tasks={tasks} ctx={ctx} />
    </article>
  );
}
