"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQuickAddDefaults } from "@/features/quick-add/use-quick-add";
import type { TaskListCtx, TaskView } from "@/features/tasks";
import type { OneOnOne } from "../lib/one-on-one";
import type { MeetingDetail } from "../queries";
import { ActionItems } from "./action-items";
import { AttachedTasks } from "./attached-tasks";
import { MeetingAi } from "./meeting-ai";
import { MeetingHeader } from "./meeting-header";
import { NotesEditor } from "./notes-editor";
import { OneOnOnePanel } from "./one-on-one-panel";

export function MeetingView({
  meeting,
  tasks,
  attached,
  oneOnOnes,
  ctx,
  isNew,
}: {
  meeting: MeetingDetail;
  tasks: TaskView[];
  /** Tasks attached to this meeting (not made from its notes). */
  attached: TaskView[];
  /** Per attendee: waiting-ons and 1:1 agenda (only attendees with something to show). */
  oneOnOnes: OneOnOne<TaskView>[];
  ctx: TaskListCtx;
  isNew: boolean;
}) {
  // Quick add on this page files tasks under the meeting's project (and its people as related).
  useQuickAddDefaults(
    meeting.project ? { projectId: meeting.project.id, projectName: meeting.project.name } : {},
  );

  // Latest notes for the AI buttons right away; a calmer copy (after a pause in typing) for the
  // "notes changed since this summary" hint, so typing doesn't re-render the whole page.
  const notesRef = useRef(meeting.notes);
  const [settledNotes, setSettledNotes] = useState(meeting.notes);
  const settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onNotesChange = useCallback((notes: string) => {
    notesRef.current = notes;
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => setSettledNotes(notes), 500);
  }, []);
  useEffect(() => () => clearTimeout(settleTimer.current), []);

  return (
    <article>
      <MeetingHeader meeting={meeting} ctx={ctx} autoFocusTitle={isNew} />
      <NotesEditor meetingId={meeting.id} initialNotes={meeting.notes} onNotesChange={onNotesChange} />
      <OneOnOnePanel meetingId={meeting.id} groups={oneOnOnes} ctx={ctx} />
      <MeetingAi
        meetingId={meeting.id}
        projectId={meeting.project?.id ?? null}
        initialSummary={meeting.summary}
        initialNotesHash={meeting.summaryNotesHash}
        notes={settledNotes}
        getNotes={() => notesRef.current}
        ctx={ctx}
      />
      <ActionItems meetingId={meeting.id} meetingTitle={meeting.title} projectId={meeting.project?.id ?? null} tasks={tasks} ctx={ctx} />
      <AttachedTasks meetingId={meeting.id} tasks={attached} ctx={ctx} />
    </article>
  );
}
