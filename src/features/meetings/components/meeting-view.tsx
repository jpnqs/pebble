"use client";

import { useCallback, useRef } from "react";
import { useQuickAddDefaults } from "@/features/quick-add/use-quick-add";
import type { TaskListCtx, TaskView } from "@/features/tasks";
import type { MeetingDetail } from "../queries";
import { ActionItems } from "./action-items";
import { MeetingAi } from "./meeting-ai";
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

  const notesRef = useRef(meeting.notes);
  const onNotesChange = useCallback((notes: string) => {
    notesRef.current = notes;
  }, []);

  return (
    <article>
      <MeetingHeader meeting={meeting} autoFocusTitle={isNew} />
      <NotesEditor meetingId={meeting.id} initialNotes={meeting.notes} onNotesChange={onNotesChange} />
      <MeetingAi
        meetingId={meeting.id}
        projectId={meeting.project?.id ?? null}
        initialSummary={meeting.summary}
        getNotes={() => notesRef.current}
        ctx={ctx}
      />
      <ActionItems meetingId={meeting.id} projectId={meeting.project?.id ?? null} tasks={tasks} ctx={ctx} />
    </article>
  );
}
