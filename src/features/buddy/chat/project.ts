/**
 * Buddy chat × projects: the compact text for timelines, decisions and notes, and the mapping of
 * Claude's timeline/decision suggestions to changes the card shows. Pure, no server imports; tested.
 * Notes are read-only for Claude: there is no op that writes them.
 */
import { PROJECT_COLORS } from "@/features/projects/lib/colors";
import {
  addDays,
  applyChange,
  cleanName,
  diffDays,
  isISODate,
  MAX_DAY,
  MAX_MILESTONES,
  MAX_PHASES,
  MIN_DAY,
  planPhaseChange,
  type TimelineModel,
} from "@/features/projects/lib/timeline";
import type { ChangeInput, ChangeTask } from "./lib";

/** Short ids are the first 8 characters of a UUID (same rule as lib.ts, kept here to stay import-light). */
const sid = (id: string) => id.slice(0, 8);
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

// ── Read: compact lines ──────────────────────────────────────────────────────

export const DETAIL_PHASES = 12;
export const DETAIL_MILESTONES = 8;
export const DETAIL_DECISIONS = 5;
export const DETAIL_NOTES = 600;
export const READ_NOTES = 4000;
export const READ_DECISIONS = 40;

export type TimelineLines = TimelineModel & { tasks: { phaseId: string; status: "open" | "done" | "cancelled" }[] };

/** `8charid · Build · 2026-01-05–2026-02-14 · 3/8 done · after 1a2b3c4d, 9f8e7d6c` (phases are named, not `[[linked]]`). */
export function phaseLine(model: TimelineLines, phaseId: string): string {
  const p = model.phases.find((x) => x.id === phaseId)!;
  const own = model.tasks.filter((t) => t.phaseId === p.id && t.status !== "cancelled");
  const done = own.filter((t) => t.status === "done").length;
  const after = model.dependencies.filter((d) => d.phaseId === p.id).map((d) => sid(d.dependsOnId));
  return [
    sid(p.id),
    clip(p.name, 60),
    `${p.startDate}–${p.endDate}`,
    own.length > 0 && `${done}/${own.length} done`,
    after.length > 0 && `after ${after.join(", ")}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The `phases:` and `milestones:` lines of a project's details (nothing for a project without a timeline). */
export function timelineText(model: TimelineLines): string[] {
  const phases = [...model.phases].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.position - b.position);
  const milestones = [...model.milestones].sort((a, b) => a.date.localeCompare(b.date));
  const out: string[] = [];
  if (phases.length > 0) {
    const rows = phases.slice(0, DETAIL_PHASES).map((p) => `- ${phaseLine(model, p.id)}`);
    if (phases.length > rows.length) rows.push(`(${phases.length - rows.length} more)`);
    out.push(`phases:\n${rows.join("\n")}`);
  }
  if (milestones.length > 0) {
    const shown = milestones.slice(0, DETAIL_MILESTONES).map((m) => `${clip(m.name, 50)} ${m.date}`);
    const more = milestones.length - shown.length;
    out.push(`milestones: ${shown.join("; ")}${more > 0 ? ` (${more} more)` : ""}`);
  }
  return out;
}

export type DecisionRow = { title: string; status: "proposed" | "accepted" | "superseded"; decidedAt: string | null };

/** `2026-03-02 · Go with Postgres`; proposed and superseded ones say so, undated ones read `open`. */
export function decisionLine(d: DecisionRow, max = 120): string {
  return [d.decidedAt ?? "open", clip(d.title.replace(/\s+/g, " ").trim(), max), d.status !== "accepted" && `(${d.status})`]
    .filter(Boolean)
    .join(" · ");
}

/** The latest few decisions of a project or meeting, rows already newest first. */
export function decisionsText(rows: DecisionRow[], max = DETAIL_DECISIONS): string | null {
  if (rows.length === 0) return null;
  const shown = rows.slice(0, max).map((d) => `- ${decisionLine(d)}`);
  const more = rows.length - shown.length;
  return `decisions:\n${shown.join("\n")}${more > 0 ? `\n(${more} more, read part decisions)` : ""}`;
}

/** First part of notes for `details`, with the total length when clipped so Claude knows to `read` more. */
export function notesText(notes: string, max = DETAIL_NOTES): string | null {
  const text = notes.trim();
  if (!text) return null;
  return text.length > max ? `notes: ${text.slice(0, max)}… (${text.length} chars, read part notes)` : `notes: ${text}`;
}

/** A window of notes for the `read` tool. `offset` continues where the last answer stopped. */
export function notesSlice(notes: string, offset = 0, max = READ_NOTES): string {
  const text = notes.trim();
  if (!text) return "No notes.";
  if (offset >= text.length) return "End of notes.";
  const end = Math.min(text.length, offset + max);
  const body = text.slice(offset, end);
  if (offset === 0 && end === text.length) return body;
  return `[chars ${offset}–${end} of ${text.length}${end < text.length ? `; read again with offset ${end}` : ""}]\n${body}`;
}

/** A window of decisions for the `read` tool (rows newest first); `offset` skips rows already read. */
export function decisionsSlice(rows: DecisionRow[], offset = 0, max = READ_DECISIONS): string {
  if (rows.length === 0) return "No decisions.";
  if (offset >= rows.length) return "End of decisions.";
  const part = rows.slice(offset, offset + max);
  const end = offset + part.length;
  const note = end < rows.length ? `\n(${rows.length - end} more; read again with offset ${end})` : "";
  return `${part.map((d) => decisionLine(d, 200)).join("\n")}${note}`;
}

// ── Propose: the new ops ─────────────────────────────────────────────────────

export const PROJECT_OPS = ["add_phase", "move_phase", "add_milestone", "set_task_phase", "add_decision"] as const;
export type ProjectOp = (typeof PROJECT_OPS)[number];
export const isProjectOp = (op: string): op is ProjectOp => (PROJECT_OPS as readonly string[]).includes(op);

export type ProjectChange =
  | { kind: "phase_add"; projectId: string; projectName: string; name: string; startDate: string; endDate: string; color: string }
  | {
      kind: "phase_move";
      projectId: string;
      phaseId: string;
      name: string;
      startDate: string;
      endDate: string;
      /** Later phases that move along (dependents), for the card. The action works it out again. */
      pushed: number;
    }
  | { kind: "milestone_add"; projectId: string; projectName: string; name: string; date: string; phaseId: string | null; phaseName?: string }
  | { kind: "task_phase"; taskId: string; title: string; phaseId: string | null; phaseName: string | null; was: string | null }
  /** On a project, or (meetingId) on a meeting's project, linked to that meeting. */
  | { kind: "decision_add"; projectId: string; projectName: string; meetingId: string | null; meetingTitle?: string; text: string };

export type ProjectCtx = {
  today: string;
  projects: { id: string; name: string }[];
  /** Timelines of the projects the changes touch, by project id. */
  models: Map<string, TimelineModel>;
  /** Phases anywhere (by short id) for ids whose project isn't among `models`. */
  phaseProjects: Map<string, string>;
  meetings: Map<string, { id: string; title: string; projectId: string | null }>;
};

/** A project by 8-character id or (case-insensitive) name. */
export function findProject(projects: { id: string; name: string }[], ref: string | undefined) {
  if (!ref) return undefined;
  const r = ref.trim().toLowerCase();
  return projects.find((p) => sid(p.id) === r) ?? projects.find((p) => p.name.toLowerCase() === r);
}

function findPhase(model: TimelineModel, ref: string | undefined) {
  if (!ref) return undefined;
  const r = ref.trim().toLowerCase();
  return model.phases.find((p) => sid(p.id) === r) ?? model.phases.find((p) => p.name.toLowerCase() === r);
}

const validDay = (d: string | undefined): d is string => !!d && isISODate(d) && d >= MIN_DAY && d <= MAX_DAY;
const TEXT_MAX = 300;

/** Per-batch state so later changes see earlier ones (a second move of the same phase, the colour of the next one). */
export type ProjectState = { models: Map<string, TimelineModel>; added: Map<string, number> };
export const projectState = (ctx: Pick<ProjectCtx, "models">): ProjectState => ({ models: new Map(ctx.models), added: new Map() });

/** One timeline/decision suggestion → a change, or the reason it can't be shown. */
export function toProjectChange(
  c: ChangeInput,
  n: string,
  ctx: ProjectCtx,
  tasks: Map<string, ChangeTask>,
  state: ProjectState,
): { change: ProjectChange } | { problem: string } {
  const bad = (msg: string) => ({ problem: `${n}: ${msg}` });
  switch (c.op as ProjectOp) {
    case "add_phase": {
      const project = findProject(ctx.projects, c.project ?? c.id);
      if (!project) return bad(`unknown project ${c.project ?? c.id ?? "(missing)"}`);
      const name = c.title ? cleanName(c.title) : null;
      if (!name) return bad("add_phase needs title");
      if (!validDay(c.start) || !validDay(c.end)) return bad("add_phase needs start and end as YYYY-MM-DD");
      if (c.end < c.start) return bad("end is before start");
      const model = state.models.get(project.id) ?? { phases: [], milestones: [], dependencies: [] };
      const count = model.phases.length + (state.added.get(project.id) ?? 0);
      if (count >= MAX_PHASES) return bad("too many phases");
      state.added.set(project.id, (state.added.get(project.id) ?? 0) + 1);
      return {
        change: {
          kind: "phase_add",
          projectId: project.id,
          projectName: project.name,
          name,
          startDate: c.start,
          endDate: c.end,
          color: PROJECT_COLORS[count % PROJECT_COLORS.length]!,
        },
      };
    }
    case "move_phase": {
      const projectId = findPhaseProject(state.models, c.id);
      const model = projectId ? state.models.get(projectId) : undefined;
      const phase = model && c.id ? model.phases.find((p) => sid(p.id) === c.id) : undefined;
      if (!model || !projectId || !phase) return bad(`unknown phase id ${c.id ?? "(missing)"}`);
      if (c.start === undefined && c.end === undefined) return bad("move_phase needs start and/or end");
      if ((c.start !== undefined && !validDay(c.start)) || (c.end !== undefined && !validDay(c.end))) return bad("invalid date");
      // Only start: the phase keeps its length and moves. Only end: it is resized.
      const startDate = c.start ?? phase.startDate;
      const endDate = c.end ?? (c.start ? addDays(c.start, diffDays(phase.startDate, phase.endDate)) : phase.endDate);
      if (endDate < startDate) return bad("end is before start");
      const plan = planPhaseChange(model, phase.id, { startDate, endDate });
      if (!plan || plan.phases.length === 0) return bad(`phase ${phase.name} already has those dates`);
      state.models.set(projectId, applyChange(model, plan));
      return {
        change: {
          kind: "phase_move",
          projectId,
          phaseId: phase.id,
          name: phase.name,
          startDate,
          endDate,
          pushed: plan.phases.filter((p) => p.id !== phase.id).length,
        },
      };
    }
    case "add_milestone": {
      const project = findProject(ctx.projects, c.project ?? c.id);
      if (!project) return bad(`unknown project ${c.project ?? c.id ?? "(missing)"}`);
      const name = c.title ? cleanName(c.title) : null;
      if (!name) return bad("add_milestone needs title");
      if (!validDay(c.date)) return bad("add_milestone needs date as YYYY-MM-DD");
      const model = state.models.get(project.id);
      if ((model?.milestones.length ?? 0) >= MAX_MILESTONES) return bad("too many milestones");
      let phase: { id: string; name: string } | undefined;
      if (c.phase) {
        phase = model ? findPhase(model, c.phase) : undefined;
        if (!phase) return bad(`unknown phase ${c.phase} in ${project.name}`);
      }
      return {
        change: {
          kind: "milestone_add",
          projectId: project.id,
          projectName: project.name,
          name,
          date: c.date,
          phaseId: phase?.id ?? null,
          ...(phase && { phaseName: phase.name }),
        },
      };
    }
    case "set_task_phase": {
      const task = c.id ? tasks.get(c.id) : undefined;
      if (!task) return bad(`unknown task id ${c.id ?? "(missing)"}`);
      if (!c.phase) return bad("set_task_phase needs phase (an id, or none)");
      const was = task.phaseId ?? null;
      if (c.phase.toLowerCase() === "none") {
        if (!was) return bad("task has no phase");
        return { change: { kind: "task_phase", taskId: task.id, title: task.title, phaseId: null, phaseName: null, was } };
      }
      if (!task.projectId) return bad("task has no project, so no phases");
      const model = state.models.get(task.projectId);
      const phase = model ? findPhase(model, c.phase) : undefined;
      if (!phase) {
        const elsewhere = ctx.phaseProjects.get(c.phase.toLowerCase());
        return bad(elsewhere && elsewhere !== task.projectId ? `phase ${c.phase} belongs to another project` : `unknown phase ${c.phase}`);
      }
      if (phase.id === was) return bad("task is already in that phase");
      return { change: { kind: "task_phase", taskId: task.id, title: task.title, phaseId: phase.id, phaseName: phase.name, was } };
    }
    case "add_decision": {
      const text = (c.text ?? c.title)?.replace(/\s+/g, " ").trim();
      if (!text) return bad("add_decision needs text");
      const clipped = text.slice(0, TEXT_MAX);
      const meeting = c.id ? ctx.meetings.get(c.id) : undefined;
      if (meeting) {
        const project = meeting.projectId ? ctx.projects.find((p) => p.id === meeting.projectId) : undefined;
        if (!project) return bad(`meeting ${meeting.title} has no open project to record it in`);
        return {
          change: { kind: "decision_add", projectId: project.id, projectName: project.name, meetingId: meeting.id, meetingTitle: meeting.title, text: clipped },
        };
      }
      const project = findProject(ctx.projects, c.project ?? c.id);
      if (!project) return bad(`unknown project or meeting ${c.project ?? c.id ?? "(missing)"}`);
      return { change: { kind: "decision_add", projectId: project.id, projectName: project.name, meetingId: null, text: clipped } };
    }
  }
}

/** The project a phase (by short id) belongs to, among the timelines we know. */
function findPhaseProject(models: Map<string, TimelineModel>, shortPhaseId: string | undefined) {
  if (!shortPhaseId) return undefined;
  for (const [projectId, model] of models) if (model.phases.some((p) => sid(p.id) === shortPhaseId)) return projectId;
  return undefined;
}
