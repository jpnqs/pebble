import type { ProjectStatus } from "./colors";

/** Minimal project shape for pickers and palette commands. */
export type ProjectOption = { id: string; name: string; color: string; status: ProjectStatus };

/** One row on the projects overview. */
export type ProjectSummary = ProjectOption & {
  rank: string;
  openCount: number;
  doneCount: number;
  nextTask: { id: string; title: string; scheduledDate: string | null } | null;
  /** Days since anything happened on it, only once that's a while (see `quietDays`). */
  quietDays: number | null;
};

/** A decision as the client sees it (dates as ISO strings). */
export type DecisionView = {
  id: string;
  projectId: string;
  title: string;
  context: string;
  decision: string;
  status: "proposed" | "accepted" | "superseded";
  decidedAt: string | null;
  createdAt: string;
  /** The meeting whose notes recorded it (`!decision` lines), if any. */
  meeting: { id: string; title: string } | null;
};
